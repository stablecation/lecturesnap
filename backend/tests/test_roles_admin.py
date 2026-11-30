# Roles + admin GitHub export regression: /api/me, /api/users, PATCH role, last-admin guard, github status/export
import requests
import pytest

from conftest import API, TokenMinter, ensure_user_b, _h, CLERK

ADMIN_EMAIL = "admin+clerk_test@example.com"


@pytest.fixture(scope="module")
def admin():
    r = requests.get(f"{CLERK}/users", params={"email_address": ADMIN_EMAIL}, headers=_h(), timeout=30)
    if not r.json():
        pytest.skip("admin clerk user missing")
    return TokenMinter(r.json()[0]["id"])


@pytest.fixture(scope="module")
def member():
    return TokenMinter("user_3LUpaIo0cyjNJa7LZISUdDaVY9c")


@pytest.fixture(scope="module")
def member_b():
    uid = ensure_user_b()
    t = TokenMinter(uid)
    t.uid = uid
    return t


def test_unauth_role_routes():
    for m, p in [("get", "/me"), ("get", "/users"), ("patch", "/users/x/role"), ("get", "/admin/github/status"),
                 ("post", "/admin/github/export"), ("get", "/admin/github/jobs/x")]:
        r = getattr(requests, m)(f"{API}{p}", timeout=30)
        assert r.status_code == 401, f"{m} {p} -> {r.status_code}"


def test_me_roles(admin, member):
    a = requests.get(f"{API}/me", headers=admin.headers(), timeout=30)
    assert a.status_code == 200 and a.json()["role"] == "admin" and a.json()["email"] == ADMIN_EMAIL
    m = requests.get(f"{API}/me", headers=member.headers(), timeout=30)
    assert m.status_code == 200 and m.json()["role"] == "member"


def test_member_forbidden(member):
    h = member.headers()
    assert requests.get(f"{API}/users", headers=h, timeout=30).status_code == 403
    assert requests.patch(f"{API}/users/x/role", json={"role": "admin"}, headers=h, timeout=30).status_code == 403
    assert requests.get(f"{API}/admin/github/status", headers=h, timeout=30).status_code == 403
    assert requests.post(f"{API}/admin/github/export", json={"repo": "x"}, headers=h, timeout=30).status_code == 403
    assert requests.get(f"{API}/admin/github/jobs/x", headers=h, timeout=30).status_code == 403


def test_admin_list_users(admin):
    r = requests.get(f"{API}/users", headers=admin.headers(), timeout=30)
    assert r.status_code == 200
    d = r.json()
    assert d["roles"] == ["admin", "member"]
    emails = {u["email"]: u["role"] for u in d["users"]}
    assert emails.get(ADMIN_EMAIL) == "admin"
    assert all("_id" not in u for u in d["users"])


def test_patch_role_roundtrip(admin, member_b):
    requests.get(f"{API}/me", headers=member_b.headers(), timeout=30)  # ensure record
    h = admin.headers()
    r = requests.patch(f"{API}/users/{member_b.uid}/role", json={"role": "admin"}, headers=h, timeout=30)
    assert r.status_code == 200 and r.json()["role"] == "admin"
    assert requests.get(f"{API}/me", headers=member_b.headers(), timeout=30).json()["role"] == "admin"
    r = requests.patch(f"{API}/users/{member_b.uid}/role", json={"role": "member"}, headers=h, timeout=30)
    assert r.status_code == 200
    assert requests.get(f"{API}/me", headers=member_b.headers(), timeout=30).json()["role"] == "member"


def test_patch_invalid(admin):
    h = admin.headers()
    assert requests.patch(f"{API}/users/nope/role", json={"role": "member"}, headers=h, timeout=30).status_code == 404
    assert requests.patch(f"{API}/users/nope/role", json={"role": "superuser"}, headers=h, timeout=30).status_code == 403


def test_demote_last_admin_409(admin):
    h = admin.headers()
    me = requests.get(f"{API}/me", headers=h, timeout=30).json()
    admins = [u for u in requests.get(f"{API}/users", headers=h, timeout=30).json()["users"] if u["role"] == "admin"]
    if len(admins) != 1:
        pytest.skip(f"{len(admins)} admins present")
    r = requests.patch(f"{API}/users/{me['user_id']}/role", json={"role": "member"}, headers=h, timeout=30)
    assert r.status_code == 409 and "admin" in r.json()["detail"].lower()
    assert requests.get(f"{API}/me", headers=h, timeout=30).json()["role"] == "admin"


def test_github_status_and_export_no_token(admin):
    h = admin.headers()
    s = requests.get(f"{API}/admin/github/status", headers=h, timeout=30)
    assert s.status_code == 200 and s.json()["configured"] is False and isinstance(s.json()["jobs"], list)
    e = requests.post(f"{API}/admin/github/export", json={"repo": "lecturesnap-export"}, headers=h, timeout=30)
    assert e.status_code == 400 and e.json()["detail"] == "GitHub is not connected yet"
    bad = requests.post(f"{API}/admin/github/export", json={"repo": "bad repo!"}, headers=h, timeout=30)
    assert bad.status_code == 422
    assert requests.get(f"{API}/admin/github/jobs/nope", headers=h, timeout=30).status_code == 404
