import logging
import os
import secrets
import uuid
from datetime import datetime, timezone
from pathlib import Path
from typing import Optional

from dotenv import load_dotenv
from fastapi import APIRouter, Depends, FastAPI, File, Form, HTTPException, Request, UploadFile
from fastapi.responses import Response
from motor.motor_asyncio import AsyncIOMotorClient
from pydantic import BaseModel, Field
from starlette.concurrency import run_in_threadpool
from starlette.middleware.cors import CORSMiddleware

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

try:
    from backend.clerk_auth import clerk_router, require_user
    from backend import storage, ai, github_export
except ModuleNotFoundError:
    from clerk_auth import clerk_router, require_user
    import storage
    import ai
    import github_export

import asyncio
import requests
from pymongo import ReturnDocument
from pymongo.errors import DuplicateKeyError

client = AsyncIOMotorClient(os.environ['MONGO_URL'])
db = client[os.environ['DB_NAME']]

app = FastAPI()
api = APIRouter(prefix="/api")
logger = logging.getLogger(__name__)
logging.basicConfig(level=logging.INFO, format='%(asctime)s - %(name)s - %(levelname)s - %(message)s')


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


class Lecture(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    user_id: str
    video_id: str
    title: str = "Untitled lecture"
    channel: str = ""
    notes: str = ""
    notes_updated_at: Optional[str] = None
    created_at: str = Field(default_factory=now_iso)
    updated_at: str = Field(default_factory=now_iso)


class Snapshot(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    user_id: str
    lecture_id: str
    timestamp: float = 0
    occlusion: float = 0
    trigger: str = "page"
    method: str = "person"
    frame_path: str
    composite_path: Optional[str] = None
    ai_path: Optional[str] = None
    is_deleted: bool = False
    created_at: str = Field(default_factory=now_iso)


PUBLIC_SNAP = {"_id": 0, "user_id": 0, "frame_path": 0, "composite_path": 0, "ai_path": 0}


def snap_public(doc: dict) -> dict:
    s = Snapshot(**doc).model_dump()
    variants = ["frame"] + (["composite"] if s["composite_path"] else []) + (["ai"] if s["ai_path"] else [])
    for k in ("user_id", "frame_path", "composite_path", "ai_path", "is_deleted"):
        s.pop(k)
    return {**s, "variants": variants}


async def current_uid(request: Request) -> str:
    ext = request.headers.get("x-extension-token")
    if ext:
        rec = await db.ext_tokens.find_one({"token": ext}, {"_id": 0})
        if not rec:
            raise HTTPException(status_code=401, detail="Invalid extension key")
        return rec["user_id"]
    return require_user(request)["user_id"]


async def owned_lecture(lecture_id: str, uid: str) -> dict:
    doc = await db.lectures.find_one({"id": lecture_id, "user_id": uid}, {"_id": 0})
    if not doc:
        raise HTTPException(status_code=404, detail="Lecture not found")
    return doc


async def owned_snapshot(snap_id: str, uid: str) -> dict:
    doc = await db.snapshots.find_one({"id": snap_id, "user_id": uid, "is_deleted": False}, {"_id": 0})
    if not doc:
        raise HTTPException(status_code=404, detail="Snapshot not found")
    return doc


async def upload_image(uid: str, data: bytes, content_type: str) -> str:
    ext = "png" if content_type == "image/png" else "jpg"
    res = await run_in_threadpool(storage.put_object, f"{storage.APP_NAME}/snaps/{uid}/{uuid.uuid4()}.{ext}",
                                  data, content_type)
    return res["path"]


# ---------- extension key ----------
@api.get("/extension/key")
async def get_ext_key(user: dict = Depends(require_user)):
    rec = await db.ext_tokens.find_one({"user_id": user["user_id"]}, {"_id": 0})
    if not rec:
        rec = {"user_id": user["user_id"], "token": "ls_" + secrets.token_urlsafe(24), "created_at": now_iso()}
        await db.ext_tokens.insert_one(dict(rec))
    return {"token": rec["token"]}


@api.post("/extension/key/rotate")
async def rotate_ext_key(user: dict = Depends(require_user)):
    token = "ls_" + secrets.token_urlsafe(24)
    await db.ext_tokens.update_one({"user_id": user["user_id"]},
                                   {"$set": {"token": token, "created_at": now_iso()}}, upsert=True)
    return {"token": token}


@api.get("/extension/ping")
async def ext_ping(request: Request, uid: str = Depends(current_uid)):
    count = await db.snapshots.count_documents({"user_id": uid, "is_deleted": False})
    last = await db.ext_tokens.find_one({"user_id": uid}, {"_id": 0, "last_seen": 1})
    if request.headers.get("x-extension-token"):
        await db.ext_tokens.update_one({"user_id": uid}, {"$set": {"last_seen": now_iso()}})
    return {"ok": True, "snapshots": count, "last_seen": (last or {}).get("last_seen")}


# ---------- lectures ----------
class LectureUpsert(BaseModel):
    video_id: str
    title: str = "Untitled lecture"
    channel: str = ""


class NotesIn(BaseModel):
    notes: str


@api.post("/lectures/upsert")
async def upsert_lecture(body: LectureUpsert, uid: str = Depends(current_uid)):
    doc = await db.lectures.find_one({"user_id": uid, "video_id": body.video_id}, {"_id": 0})
    if doc:
        await db.lectures.update_one({"id": doc["id"]}, {"$set": {"title": body.title or doc["title"],
                                                                  "channel": body.channel or doc["channel"],
                                                                  "updated_at": now_iso()}})
        return {"id": doc["id"]}
    lec = Lecture(user_id=uid, **body.model_dump())
    await db.lectures.insert_one(lec.model_dump())
    return {"id": lec.id}


@api.get("/lectures")
async def list_lectures(uid: str = Depends(current_uid)):
    lectures = await db.lectures.find({"user_id": uid}, {"_id": 0, "user_id": 0, "notes": 0}).sort(
        "updated_at", -1).to_list(500)
    counts = {c["_id"]: c for c in await db.snapshots.aggregate([
        {"$match": {"user_id": uid, "is_deleted": False}},
        {"$group": {"_id": "$lecture_id", "n": {"$sum": 1}, "ai": {"$sum": {"$cond": [{"$ifNull": ["$ai_path", False]}, 1, 0]}},
                    "cover": {"$first": "$id"}}}]).to_list(1000)}
    notes = {d["id"]: bool(d.get("notes")) for d in await db.lectures.find({"user_id": uid}, {"_id": 0, "id": 1, "notes": 1}).to_list(500)}
    for lec in lectures:
        c = counts.get(lec["id"], {})
        lec.update(snapshot_count=c.get("n", 0), ai_count=c.get("ai", 0), cover_id=c.get("cover"),
                   has_notes=notes.get(lec["id"], False))
    return lectures


@api.get("/lectures/{lecture_id}")
async def get_lecture(lecture_id: str, uid: str = Depends(current_uid)):
    lec = await owned_lecture(lecture_id, uid)
    lec.pop("user_id")
    snaps = await db.snapshots.find({"lecture_id": lecture_id, "user_id": uid, "is_deleted": False},
                                    {"_id": 0}).sort("timestamp", 1).to_list(1000)
    return {**lec, "snapshots": [snap_public(s) for s in snaps]}


@api.delete("/lectures/{lecture_id}")
async def delete_lecture(lecture_id: str, uid: str = Depends(current_uid)):
    await owned_lecture(lecture_id, uid)
    await db.snapshots.update_many({"lecture_id": lecture_id, "user_id": uid}, {"$set": {"is_deleted": True}})
    await db.lectures.delete_one({"id": lecture_id, "user_id": uid})
    return {"ok": True}


@api.put("/lectures/{lecture_id}/notes")
async def save_notes(lecture_id: str, body: NotesIn, uid: str = Depends(current_uid)):
    await owned_lecture(lecture_id, uid)
    ts = now_iso()
    await db.lectures.update_one({"id": lecture_id, "user_id": uid}, {"$set": {"notes": body.notes, "notes_updated_at": ts}})
    return {"notes": body.notes, "notes_updated_at": ts}


@api.post("/lectures/{lecture_id}/notes/generate")
async def generate_notes(lecture_id: str, uid: str = Depends(current_uid)):
    lec = await owned_lecture(lecture_id, uid)
    snaps = await db.snapshots.find({"lecture_id": lecture_id, "user_id": uid, "is_deleted": False},
                                    {"_id": 0}).sort("timestamp", 1).to_list(60)
    if not snaps:
        raise HTTPException(status_code=400, detail="No snapshots yet")
    pages = []
    for s in snaps:
        path = s.get("ai_path") or s.get("composite_path") or s["frame_path"]
        data, _ = await run_in_threadpool(storage.get_object, path)
        pages.append((s["timestamp"], data))
    try:
        notes = await ai.generate_notes(lec["title"], pages)
    except Exception as e:
        logger.exception("notes generation failed")
        raise HTTPException(status_code=502, detail=f"AI notes failed: {str(e)[:200]}")
    ts = now_iso()
    await db.lectures.update_one({"id": lecture_id, "user_id": uid}, {"$set": {"notes": notes, "notes_updated_at": ts}})
    return {"notes": notes, "notes_updated_at": ts}


# ---------- snapshots ----------
@api.post("/lectures/{lecture_id}/snapshots")
async def create_snapshot(lecture_id: str, frame: UploadFile = File(...), composite: Optional[UploadFile] = File(None),
                          timestamp: float = Form(0), occlusion: float = Form(0), trigger: str = Form("page"),
                          method: str = Form("person"), uid: str = Depends(current_uid)):
    await owned_lecture(lecture_id, uid)
    for f in (frame, composite):
        if f and f.content_type not in ("image/jpeg", "image/png"):
            raise HTTPException(status_code=400, detail="Only JPEG/PNG allowed")
    frame_bytes = await frame.read()
    if len(frame_bytes) > 8_000_000:
        raise HTTPException(status_code=413, detail="Image too large")
    snap = Snapshot(user_id=uid, lecture_id=lecture_id, timestamp=timestamp, occlusion=max(0.0, min(1.0, occlusion)),
                    trigger=trigger[:20], method=method[:20],
                    frame_path=await upload_image(uid, frame_bytes, frame.content_type))
    if composite:
        composite_bytes = await composite.read()
        if len(composite_bytes) > 8_000_000:
            raise HTTPException(status_code=413, detail="Image too large")
        snap.composite_path = await upload_image(uid, composite_bytes, composite.content_type)
    await db.snapshots.insert_one(snap.model_dump())
    await db.lectures.update_one({"id": lecture_id, "user_id": uid}, {"$set": {"updated_at": now_iso()}})
    return snap_public(snap.model_dump())


@api.get("/snapshots/{snap_id}/image")
async def snapshot_image(snap_id: str, variant: str = "frame", uid: str = Depends(current_uid)):
    s = await owned_snapshot(snap_id, uid)
    path = {"frame": s["frame_path"], "composite": s.get("composite_path"), "ai": s.get("ai_path")}.get(variant)
    if not path:
        raise HTTPException(status_code=404, detail="Variant not available")
    data, ctype = await run_in_threadpool(storage.get_object, path)
    return Response(content=data, media_type=ctype if ctype.startswith("image/") else "image/jpeg",
                    headers={"Cache-Control": "private, max-age=86400"})


@api.post("/snapshots/{snap_id}/clean")
async def clean_snapshot(snap_id: str, uid: str = Depends(current_uid)):
    s = await owned_snapshot(snap_id, uid)
    data, _ = await run_in_threadpool(storage.get_object, s.get("composite_path") or s["frame_path"])
    try:
        cleaned = await ai.remove_teacher(data)
    except Exception as e:
        logger.exception("teacher removal failed")
        raise HTTPException(status_code=502, detail=f"AI cleanup failed: {str(e)[:200]}")
    path = await upload_image(uid, cleaned, "image/png")
    await db.snapshots.update_one({"id": snap_id, "user_id": uid}, {"$set": {"ai_path": path}})
    s["ai_path"] = path
    return snap_public(s)


@api.delete("/snapshots/{snap_id}")
async def delete_snapshot(snap_id: str, uid: str = Depends(current_uid)):
    await owned_snapshot(snap_id, uid)
    await db.snapshots.update_one({"id": snap_id, "user_id": uid}, {"$set": {"is_deleted": True}})
    return {"ok": True}


# ---------- roles ----------
ROLES = ["admin", "member"]
DEFAULT_ROLE = "member"
RETIRED_ROLES = {}
RANK = {r: len(ROLES) - i for i, r in enumerate(ROLES)}
ENV = "live" if os.environ.get("CLERK_PUBLISHABLE_KEY", "").startswith("pk_live_") else "preview"
IN_ENV = {"env": {"$in": [ENV, None]}}


def effective_role(role) -> str:
    role = RETIRED_ROLES.get(role, role)
    return role if role in ROLES else DEFAULT_ROLE


def _clerk_user(user_id: str) -> dict:
    r = requests.get(f"https://api.clerk.com/v1/users/{user_id}", timeout=10,
                     headers={"Authorization": f"Bearer {os.environ['CLERK_SECRET_KEY']}", "User-Agent": "emergent-app"})
    r.raise_for_status()
    return r.json()


def _is_admin_email(cu: dict) -> bool:
    admins = {e.strip().lower() for e in os.environ.get("ADMIN_EMAIL", "").split(",") if e.strip()}
    return any(e["email_address"].lower() in admins and (e.get("verification") or {}).get("status") == "verified"
               for e in cu["email_addresses"])


async def current_member(user: dict = Depends(require_user)) -> dict:
    uid = user["user_id"]
    member = await db.users.find_one({"user_id": uid}, {"_id": 0})
    if member is None or not member.get("role"):
        cu = await run_in_threadpool(_clerk_user, uid)
        role = "admin" if _is_admin_email(cu) else DEFAULT_ROLE
        email = next((e["email_address"] for e in cu["email_addresses"] if e["id"] == cu.get("primary_email_address_id")),
                     cu["email_addresses"][0]["email_address"] if cu["email_addresses"] else "")
        await db.users.update_one({"user_id": uid, "role": {"$in": [None, ""]}}, {"$set": {"role": role}})
        member = await db.users.find_one_and_update(
            {"user_id": uid}, {"$setOnInsert": {"user_id": uid, "role": role, "email": email, "created_at": now_iso()}},
            upsert=True, projection={"_id": 0}, return_document=ReturnDocument.AFTER)
    if member.get("env") != ENV:
        await db.users.update_one({"user_id": uid}, {"$set": {"env": ENV}})
    return {**member, "env": ENV, "role": effective_role(member["role"])}


def require_role(*roles: str):
    async def check(member: dict = Depends(current_member)) -> dict:
        if member["role"] not in roles:
            raise HTTPException(status_code=403, detail="Not allowed")
        return member
    return check


class RoleIn(BaseModel):
    role: str


@api.get("/me")
async def me(member: dict = Depends(current_member)):
    return {"user_id": member["user_id"], "email": member.get("email", ""), "role": member["role"]}


@api.get("/users")
async def list_users(admin: dict = Depends(require_role("admin"))):
    people = await db.users.find(IN_ENV, {"_id": 0}).to_list(1000)
    return {"roles": [r for r in ROLES if RANK[r] <= RANK[admin["role"]]],
            "users": [{**p, "role": effective_role(p.get("role"))} for p in people]}


@api.patch("/users/{user_id}/role")
async def set_role(user_id: str, body: RoleIn, admin: dict = Depends(require_role("admin"))):
    if body.role not in ROLES or RANK[body.role] > RANK[admin["role"]]:
        raise HTTPException(status_code=403, detail="Not allowed")
    target = await db.users.find_one({"user_id": user_id, **IN_ENV}, {"_id": 0})
    if target is None:
        raise HTTPException(status_code=404, detail="Not found")
    if (effective_role(target.get("role")) == "admin" and body.role != "admin"
            and await db.users.count_documents({"role": "admin", **IN_ENV}) <= 1):
        raise HTTPException(status_code=409, detail="Keep at least one admin")
    await db.users.update_one({"user_id": user_id}, {"$set": {"role": body.role}})
    return {"user_id": user_id, "role": body.role}


# ---------- GitHub export (admin) ----------
class ExportIn(BaseModel):
    repo: str = Field(min_length=1, max_length=140, pattern=r"^[A-Za-z0-9_.\-]+(/[A-Za-z0-9_.\-]+)?$")
    private: bool = True
    include_data: bool = True
    include_images: bool = True


async def _export_files(body: ExportIn) -> list[tuple[str, bytes]]:
    files = await run_in_threadpool(github_export.collect_code)
    if not body.include_data:
        return files
    lectures = await db.lectures.find({}, {"_id": 0}).to_list(10000)
    snaps = await db.snapshots.find({"is_deleted": False}, {"_id": 0}).to_list(50000)
    users = await db.users.find({}, {"_id": 0}).to_list(10000)
    files += [("data/lectures.json", github_export.to_json(lectures)),
              ("data/snapshots.json", github_export.to_json(snaps)),
              ("data/users.json", github_export.to_json(users))]
    if body.include_images:
        for s in snaps:
            for variant in ("frame", "composite", "ai"):
                path = s.get(f"{variant}_path")
                if not path:
                    continue
                try:
                    data, _ = await run_in_threadpool(storage.get_object, path)
                    files.append((f"data/images/{s['lecture_id']}/{s['id']}_{variant}.{path.rsplit('.', 1)[-1]}", data))
                except Exception as e:
                    logger.warning(f"skip image {path}: {e}")
    return files


async def _run_export(job_id: str, body: ExportIn):
    async def progress(pct, msg, **extra):
        await db.export_jobs.update_one({"id": job_id}, {"$set": {"progress": pct, "message": msg, **extra}})
    loop = asyncio.get_running_loop()
    try:
        await progress(2, "Collecting code and data")
        files = await _export_files(body)
        await progress(4, f"Pushing {len(files)} files", file_count=len(files))
        sync_progress = lambda p, m: asyncio.run_coroutine_threadsafe(progress(p, m), loop)
        res = await run_in_threadpool(github_export.push, body.repo, body.private, files,
                                      f"LectureSnap export {now_iso()}", sync_progress)
        await progress(100, "Export complete", status="complete", **res, finished_at=now_iso())
    except Exception as e:
        logger.exception("github export failed")
        await progress(100, "Export failed", status="failed", error=str(e)[:400], finished_at=now_iso())


@api.get("/admin/github/status")
async def github_status(admin: dict = Depends(require_role("admin"))):
    last = await db.export_jobs.find({}, {"_id": 0}).sort("created_at", -1).to_list(5)
    out = {"configured": False, "account": None, "error": None, "jobs": last}
    if github_export.connection_id():
        try:
            out.update(configured=True, account=await run_in_threadpool(github_export.account))
        except Exception as e:
            out["error"] = str(e)[:200]
    return out


@api.post("/admin/github/export")
async def github_export_start(body: ExportIn, admin: dict = Depends(require_role("admin"))):
    if not github_export.connection_id():
        raise HTTPException(status_code=400, detail="GitHub is not connected yet")
    job = {"id": str(uuid.uuid4()), "status": "running", "progress": 0, "message": "Queued", "repo": body.repo,
           "by": admin.get("email", ""), "created_at": now_iso()}
    try:
        await db.export_jobs.insert_one(dict(job))
    except DuplicateKeyError:
        raise HTTPException(status_code=409, detail="An export is already running")
    asyncio.create_task(_run_export(job["id"], body))
    return job


@api.get("/admin/github/jobs/{job_id}")
async def github_job(job_id: str, admin: dict = Depends(require_role("admin"))):
    job = await db.export_jobs.find_one({"id": job_id}, {"_id": 0})
    if not job:
        raise HTTPException(status_code=404, detail="Not found")
    return job


@api.get("/")
async def root():
    return {"message": "LectureSnap API"}


app.include_router(api)
app.include_router(clerk_router)

app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=os.environ.get('CORS_ORIGINS', '*').split(','),
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
async def startup():
    await db.lectures.create_index([("user_id", 1), ("video_id", 1)], unique=True)
    await db.snapshots.create_index([("lecture_id", 1), ("timestamp", 1)])
    await db.ext_tokens.create_index("token", unique=True)
    await db.export_jobs.update_many({"status": "running"}, {"$set": {"status": "failed", "error": "Server restarted during export"}})
    await db.export_jobs.create_index("status", unique=True, partialFilterExpression={"status": "running"})
    for old, new in RETIRED_ROLES.items():
        await db.users.update_many({"role": old}, {"$set": {"role": new}})
    try:
        storage.init_storage()
        logger.info("Storage initialized")
    except Exception as e:
        logger.error(f"Storage init failed: {e}")


@app.on_event("shutdown")
async def shutdown_db_client():
    client.close()
