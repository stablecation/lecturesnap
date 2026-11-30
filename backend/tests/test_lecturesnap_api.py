# LectureSnap backend regression: auth, extension contract, snapshots, isolation, notes, AI, deletes
import requests
import pytest

from conftest import API, make_jpeg

VID = "TEST_vid_ls01"


def X(key):
    return {"X-Extension-Token": key}


# ---- auth gating ----
@pytest.mark.parametrize("method,path", [
    ("get", "/lectures"), ("get", "/lectures/abc"), ("post", "/lectures/upsert"), ("delete", "/lectures/abc"),
    ("put", "/lectures/abc/notes"), ("post", "/lectures/abc/notes/generate"), ("post", "/lectures/abc/snapshots"),
    ("get", "/snapshots/abc/image"), ("post", "/snapshots/abc/clean"), ("delete", "/snapshots/abc"),
    ("get", "/extension/key"), ("post", "/extension/key/rotate"), ("get", "/extension/ping"),
])
def test_unauth_401(method, path):
    r = getattr(requests, method)(f"{API}{path}", timeout=30)
    assert r.status_code == 401, f"{method} {path} -> {r.status_code} {r.text[:100]}"


def test_bad_bearer_and_bad_ext_key():
    assert requests.get(f"{API}/lectures", headers={"Authorization": "Bearer junk"}, timeout=30).status_code == 401
    assert requests.get(f"{API}/lectures", headers=X("ls_bogus"), timeout=30).status_code == 401


def test_ext_key_stable(user_a, ext_key):
    r = requests.get(f"{API}/extension/key", headers=user_a.headers(), timeout=30)
    assert r.json()["token"] == ext_key and ext_key.startswith("ls_")
    p = requests.get(f"{API}/extension/ping", headers=X(ext_key), timeout=30)
    assert p.status_code == 200 and p.json()["ok"] is True


class TestFlow:
    state = {}

    def test_upsert_idempotent(self, ext_key, user_a):
        r1 = requests.post(f"{API}/lectures/upsert", headers=X(ext_key),
                           json={"video_id": VID, "title": "TEST_Lecture", "channel": "TEST_ch"}, timeout=30)
        assert r1.status_code == 200
        r2 = requests.post(f"{API}/lectures/upsert", headers=X(ext_key),
                           json={"video_id": VID, "title": "TEST_Lecture v2", "channel": ""}, timeout=30)
        assert r2.json()["id"] == r1.json()["id"]
        self.state["lid"] = r1.json()["id"]
        g = requests.get(f"{API}/lectures/{self.state['lid']}", headers=user_a.headers(), timeout=30).json()
        assert g["title"] == "TEST_Lecture v2" and g["channel"] == "TEST_ch" and g["snapshots"] == []
        lst = requests.get(f"{API}/lectures", headers=X(ext_key), timeout=30).json()
        assert sum(1 for l in lst if l["video_id"] == VID) == 1

    def test_upload_snapshots(self, ext_key):
        lid = self.state["lid"]
        r = requests.post(f"{API}/lectures/{lid}/snapshots", headers=X(ext_key), timeout=60,
                          files={"frame": ("f.jpg", make_jpeg(), "image/jpeg"),
                                 "composite": ("c.jpg", make_jpeg((20, 40, 20)), "image/jpeg")},
                          data={"timestamp": "125.5", "occlusion": "0.23", "trigger": "page", "method": "person"})
        assert r.status_code == 200, r.text
        s = r.json()
        assert s["variants"] == ["frame", "composite"] and s["timestamp"] == 125.5 and s["occlusion"] == 0.23
        assert "frame_path" not in s and "user_id" not in s
        self.state["sid"] = s["id"]
        r2 = requests.post(f"{API}/lectures/{lid}/snapshots", headers=X(ext_key), timeout=60,
                           files={"frame": ("f.jpg", make_jpeg((60, 60, 60)), "image/jpeg")},
                           data={"timestamp": "10", "occlusion": "5", "trigger": "scene"})
        assert r2.status_code == 200 and r2.json()["variants"] == ["frame"] and r2.json()["occlusion"] == 1.0
        self.state["sid2"] = r2.json()["id"]

    def test_upload_rejects_non_image(self, ext_key):
        r = requests.post(f"{API}/lectures/{self.state['lid']}/snapshots", headers=X(ext_key), timeout=30,
                          files={"frame": ("f.txt", b"hello", "text/plain")})
        assert r.status_code == 400
        r = requests.post(f"{API}/lectures/{self.state['lid']}/snapshots", headers=X(ext_key), timeout=30)
        assert r.status_code == 422

    def test_lecture_sorted_and_counts(self, user_a):
        g = requests.get(f"{API}/lectures/{self.state['lid']}", headers=user_a.headers(), timeout=30).json()
        assert [s["timestamp"] for s in g["snapshots"]] == [10, 125.5]
        lec = [l for l in requests.get(f"{API}/lectures", headers=user_a.headers(), timeout=30).json()
               if l["id"] == self.state["lid"]][0]
        assert lec["snapshot_count"] == 2 and lec["ai_count"] == 0 and lec["has_notes"] is False

    def test_images(self, ext_key, user_a):
        sid = self.state["sid"]
        for v in ("frame", "composite"):
            r = requests.get(f"{API}/snapshots/{sid}/image", params={"variant": v}, headers=user_a.headers(), timeout=60)
            assert r.status_code == 200 and r.headers["content-type"].startswith("image/") and r.content[:2] == b"\xff\xd8"
        assert requests.get(f"{API}/snapshots/{sid}/image", params={"variant": "ai"}, headers=X(ext_key), timeout=30).status_code == 404
        assert requests.get(f"{API}/snapshots/{self.state['sid2']}/image", params={"variant": "composite"}, headers=X(ext_key), timeout=30).status_code == 404
        assert requests.get(f"{API}/snapshots/nope/image", headers=X(ext_key), timeout=30).status_code == 404

    def test_isolation(self, user_b):
        lid, sid, h = self.state["lid"], self.state["sid"], user_b.headers()
        assert all(l["id"] != lid for l in requests.get(f"{API}/lectures", headers=h, timeout=30).json())
        assert requests.get(f"{API}/lectures/{lid}", headers=h, timeout=30).status_code == 404
        assert requests.put(f"{API}/lectures/{lid}/notes", json={"notes": "hack"}, headers=h, timeout=30).status_code == 404
        assert requests.post(f"{API}/lectures/{lid}/snapshots", headers=h, timeout=30,
                             files={"frame": ("f.jpg", make_jpeg(), "image/jpeg")}).status_code == 404
        assert requests.get(f"{API}/snapshots/{sid}/image", headers=h, timeout=30).status_code == 404
        assert requests.post(f"{API}/snapshots/{sid}/clean", headers=h, timeout=30).status_code == 404
        assert requests.delete(f"{API}/snapshots/{sid}", headers=h, timeout=30).status_code == 404
        assert requests.delete(f"{API}/lectures/{lid}", headers=h, timeout=30).status_code == 404
        assert requests.post(f"{API}/lectures/{lid}/notes/generate", headers=h, timeout=30).status_code == 404
        # B's own upsert of same video_id must create a separate lecture
        r = requests.post(f"{API}/lectures/upsert", headers=h, json={"video_id": VID, "title": "TEST_B"}, timeout=30)
        assert r.status_code == 200 and r.json()["id"] != lid
        requests.delete(f"{API}/lectures/{r.json()['id']}", headers=user_b.headers(), timeout=30)

    def test_save_notes(self, user_a):
        lid = self.state["lid"]
        r = requests.put(f"{API}/lectures/{lid}/notes", json={"notes": "# TEST notes\n$E=mc^2$"}, headers=user_a.headers(), timeout=30)
        assert r.status_code == 200 and r.json()["notes_updated_at"]
        g = requests.get(f"{API}/lectures/{lid}", headers=user_a.headers(), timeout=30).json()
        assert g["notes"] == "# TEST notes\n$E=mc^2$"

    def test_ai_clean(self, user_a):
        sid = self.state["sid"]
        r = requests.post(f"{API}/snapshots/{sid}/clean", headers=user_a.headers(), timeout=180)
        assert r.status_code == 200, r.text[:300]
        assert "ai" in r.json()["variants"]
        img = requests.get(f"{API}/snapshots/{sid}/image", params={"variant": "ai"}, headers=user_a.headers(), timeout=60)
        assert img.status_code == 200 and len(img.content) > 1000

    def test_ai_notes(self, user_a):
        r = requests.post(f"{API}/lectures/{self.state['lid']}/notes/generate", headers=user_a.headers(), timeout=240)
        assert r.status_code == 200, r.text[:300]
        notes = r.json()["notes"]
        assert isinstance(notes, str) and len(notes) > 20
        print("NOTES:", notes[:300])
        lec = [l for l in requests.get(f"{API}/lectures", headers=user_a.headers(), timeout=30).json() if l["id"] == self.state["lid"]][0]
        assert lec["has_notes"] and lec["ai_count"] == 1

    def test_delete_snapshot(self, user_a):
        sid2 = self.state["sid2"]
        assert requests.delete(f"{API}/snapshots/{sid2}", headers=user_a.headers(), timeout=30).status_code == 200
        assert requests.get(f"{API}/snapshots/{sid2}/image", headers=user_a.headers(), timeout=30).status_code == 404
        assert requests.delete(f"{API}/snapshots/{sid2}", headers=user_a.headers(), timeout=30).status_code == 404

    def test_generate_notes_empty_lecture(self, ext_key, user_a):
        r = requests.post(f"{API}/lectures/upsert", headers=X(ext_key), json={"video_id": "TEST_empty"}, timeout=30)
        lid = r.json()["id"]
        g = requests.post(f"{API}/lectures/{lid}/notes/generate", headers=user_a.headers(), timeout=30)
        assert g.status_code == 400
        requests.delete(f"{API}/lectures/{lid}", headers=user_a.headers(), timeout=30)

    def test_delete_lecture(self, user_a):
        lid, sid = self.state["lid"], self.state["sid"]
        assert requests.delete(f"{API}/lectures/{lid}", headers=user_a.headers(), timeout=30).status_code == 200
        assert requests.get(f"{API}/lectures/{lid}", headers=user_a.headers(), timeout=30).status_code == 404
        assert requests.get(f"{API}/snapshots/{sid}/image", headers=user_a.headers(), timeout=30).status_code == 404


def test_rotate_invalidates_old_key(user_a, ext_key):
    # runs last-ish; rotates the key for user A
    r = requests.post(f"{API}/extension/key/rotate", headers=user_a.headers(), timeout=30)
    new = r.json()["token"]
    assert r.status_code == 200 and new != ext_key
    assert requests.get(f"{API}/extension/ping", headers=X(ext_key), timeout=30).status_code == 401
    assert requests.get(f"{API}/extension/ping", headers=X(new), timeout=30).status_code == 200
    assert requests.get(f"{API}/extension/key", headers=user_a.headers(), timeout=30).json()["token"] == new


def test_extension_zip():
    r = requests.get(f"{requests.utils.urlparse(API).scheme}://{requests.utils.urlparse(API).netloc}/lecturesnap-extension.zip", timeout=30)
    assert r.status_code == 200 and r.content[:2] == b"PK", r.headers.get("content-type")
