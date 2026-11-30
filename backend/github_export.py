import base64
import json
import os
import time
from datetime import datetime
from pathlib import Path

import requests

GH_API = "https://api.github.com"
ROOT = Path(__file__).resolve().parent.parent
INCLUDE = ["backend", "frontend", "extension", "memory", "tests", "README.md", "design_guidelines.json"]
SKIP_DIRS = {"node_modules", ".git", "build", "__pycache__", ".venv", ".ruff_cache", ".emergent", "test_reports",
             ".pytest_cache", ".cache"}
SKIP_FILES = {"lecturesnap-extension.zip", "test_credentials.md"}
MAX_FILE = 50_000_000
CONNECTORS_BASE = (os.environ.get("INTEGRATION_PROXY_URL") or "").strip() or "https://integrations.emergentagent.com"
CONNECT_ERRORS = {"connection_expired": "Reconnect GitHub in the chat", "connection_not_found": "Connect GitHub in the chat",
                  "forbidden": "This GitHub connection belongs to a different account"}
_cache = {"token": "", "exp": 0.0}


def connection_id() -> str:
    return os.environ.get("GITHUB_CONNECTION_ID", "")


def token(fresh: bool = False) -> str:
    if _cache["token"] and not fresh and time.time() < _cache["exp"] - 60:
        return _cache["token"]
    r = requests.post(CONNECTORS_BASE.rstrip("/") + "/connectors/v2/access-token", timeout=15,
                      headers={"Authorization": f"Bearer {os.environ['EMERGENT_LLM_KEY']}"},
                      json={"connection_id": connection_id()})
    body = r.json()
    if r.status_code != 200:
        raise RuntimeError(CONNECT_ERRORS.get(body.get("code"), "GitHub is unavailable right now, try again later"))
    try:
        exp = datetime.fromisoformat(body["expires_at"].replace("Z", "+00:00")).timestamp()
    except (KeyError, AttributeError, ValueError):
        exp = time.time() + 300
    _cache.update(token=body["access_token"], exp=exp)
    return body["access_token"]


class GitHub:
    def __init__(self):
        self.s = requests.Session()
        self.s.headers.update({"Accept": "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28",
                               "User-Agent": "lecturesnap-export"})

    def call(self, method, path, ok404=False, **kw):
        fresh = False
        for attempt in range(6):
            r = self.s.request(method, GH_API + path, timeout=60, headers={"Authorization": f"Bearer {token(fresh)}"}, **kw)
            if r.status_code == 401 and not fresh:
                fresh = True
                continue
            if r.status_code in (429, 502, 503, 504) or (r.status_code == 403 and "rate limit" in r.text.lower()):
                time.sleep(min(2 ** attempt * 2, 30))
                continue
            if ok404 and r.status_code == 404:
                return None
            if r.status_code in (403, 404) and "repo" not in r.headers.get("X-OAuth-Scopes", "repo"):
                raise RuntimeError("Reconnect GitHub in the chat to allow changes to repositories")
            if r.status_code >= 400:
                raise RuntimeError(f"GitHub {r.status_code}: {r.json().get('message', r.text[:200]) if r.content else ''}")
            return r.json() if r.content else {}
        raise RuntimeError("GitHub is rate limiting or unavailable, try again in a few minutes")


def account() -> str:
    return GitHub().call("GET", "/user")["login"]


def collect_code() -> list[tuple[str, bytes]]:
    files = []
    for name in INCLUDE:
        p = ROOT / name
        if p.is_file():
            files.append((name, p.read_bytes()))
            continue
        if not p.is_dir():
            continue
        for f in p.rglob("*"):
            rel = f.relative_to(ROOT)
            if not f.is_file() or any(part in SKIP_DIRS for part in rel.parts) or f.name in SKIP_FILES:
                continue
            if f.name.startswith(".env") or f.suffix == ".pyc" or f.stat().st_size > MAX_FILE:
                continue
            files.append((rel.as_posix(), f.read_bytes()))
    for env in ("backend/.env", "frontend/.env"):
        p = ROOT / env
        if p.is_file():
            keys = [ln.split("=", 1)[0].strip() for ln in p.read_text().splitlines() if "=" in ln and not ln.startswith("#")]
            files.append((env + ".example", ("\n".join(f"{k}=" for k in keys) + "\n").encode()))
    return files


def is_text(data: bytes) -> bool:
    if b"\0" in data[:8000]:
        return False
    try:
        data.decode("utf-8")
        return True
    except UnicodeDecodeError:
        return False


def push(repo: str, private: bool, files: list[tuple[str, bytes]], message: str, progress) -> dict:
    gh = GitHub()
    owner = gh.call("GET", "/user")["login"]
    if "/" in repo:
        owner, repo = repo.split("/", 1)
    progress(5, f"Checking {owner}/{repo}")
    info = gh.call("GET", f"/repos/{owner}/{repo}", ok404=True)
    if info is None:
        progress(8, "Creating repository")
        info = gh.call("POST", "/user/repos", json={"name": repo, "private": private, "auto_init": True,
                                                     "description": "LectureSnap — web app, Chrome extension and data export"})
        time.sleep(2)
    branch = info.get("default_branch") or "main"
    ref = gh.call("GET", f"/repos/{owner}/{repo}/git/ref/heads/{branch}", ok404=True)
    if ref is None:
        try:
            gh.call("PUT", f"/repos/{owner}/{repo}/contents/README.md",
                    json={"message": "Initial commit", "content": base64.b64encode(b"# LectureSnap\n").decode()})
        except RuntimeError:
            pass
        ref = gh.call("GET", f"/repos/{owner}/{repo}/git/ref/heads/{branch}")
    parent = ref["object"]["sha"]
    base_tree = gh.call("GET", f"/repos/{owner}/{repo}/git/commits/{parent}")["tree"]["sha"]

    entries, binaries = [], [(p, d) for p, d in files if not is_text(d)]
    for p, d in files:
        if is_text(d):
            entries.append({"path": p, "mode": "100644", "type": "blob", "content": d.decode("utf-8")})
    for i, (p, d) in enumerate(binaries, 1):
        blob = gh.call("POST", f"/repos/{owner}/{repo}/git/blobs",
                       json={"content": base64.b64encode(d).decode(), "encoding": "base64"})
        entries.append({"path": p, "mode": "100644", "type": "blob", "sha": blob["sha"]})
        progress(10 + int(75 * i / max(len(binaries), 1)), f"Uploaded {p}")
        time.sleep(0.8)
    progress(88, "Building commit")
    tree = gh.call("POST", f"/repos/{owner}/{repo}/git/trees", json={"base_tree": base_tree, "tree": entries})
    commit = gh.call("POST", f"/repos/{owner}/{repo}/git/commits",
                     json={"message": message, "tree": tree["sha"], "parents": [parent]})
    gh.call("PATCH", f"/repos/{owner}/{repo}/git/refs/heads/{branch}", json={"sha": commit["sha"], "force": False})
    return {"repository": f"https://github.com/{owner}/{repo}", "commit": commit["sha"], "branch": branch}


def to_json(docs) -> bytes:
    return json.dumps(docs, indent=2, default=str).encode()
