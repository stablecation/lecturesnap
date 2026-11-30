# Helper: add a TEST snapshot to member's Physics lecture (for lightbox prev/next UI test)
import requests
from conftest import API, TokenMinter, make_jpeg

m = TokenMinter("user_3LUpaIo0cyjNJa7LZISUdDaVY9c")
key = requests.get(f"{API}/extension/key", headers=m.headers(), timeout=30).json()["token"]
r = requests.post(f"{API}/lectures/e3f22333-b5cb-431b-8fc0-07e0ecfcff6b/snapshots", headers={"X-Extension-Token": key},
                  files={"frame": ("f.jpg", make_jpeg((20, 70, 40), (1280, 720)), "image/jpeg"),
                         "composite": ("c.jpg", make_jpeg((10, 50, 30), (1280, 720)), "image/jpeg")},
                  data={"timestamp": "300", "occlusion": "0.1"}, timeout=60)
print(r.status_code, r.json()["id"])
