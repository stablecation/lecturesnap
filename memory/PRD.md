# LectureSnap — PRD

## Original problem statement
Web app + Chrome extension for YouTube study lectures. The extension takes snapshots of the board when the
teacher obstructs it least, so the user gets clean pages to take notes from.

User choices: detect the person on-screen; save a snapshot when the board content changes; email + password
login; export lecture as PDF. Extra: snapshot when the teacher has finished a page and moves to the next one,
only when the page is not obstructed; AI removes the teacher; AI writes the notes.
Later: an admin user, and an in-app "export everything to GitHub" (code, extension, data).

## Architecture
- Backend: FastAPI (`/app/backend/server.py`), MongoDB, object storage (`storage.py`), AI (`ai.py`: Gemini notes +
  Nano Banana teacher removal via Emergent LLM key), GitHub export (`github_export.py`).
- Auth: Emergent-managed Clerk (email + password). Roles `admin` / `member` in `db.users`.
  `ADMIN_EMAIL` (backend secret) becomes admin on first sign-in when the email is verified.
- Frontend: React + shadcn. Pages: Landing, Dashboard, Lecture, Extension, Admin.
- Extension: `/app/extension` (MV3, MediaPipe selfie segmenter in `vendor/`), zip served from the Extension page.
- GitHub export uses the GitHub **connector** (`GITHUB_CONNECTION_ID` in backend/.env, token from
  `/connectors/v2/access-token` with `EMERGENT_LLM_KEY`, kept in memory only).

## Implemented
- 2026-11-01: MVP — extension capture (page change + low occlusion), snapshots, variants (frame / teacher-free
  composite / AI cleaned), AI notes, notes editor, PDF export, extension key + zip.
- 2026-11-01: Roles, Admin page (users + roles), GitHub export job with progress. Tested: iteration_1.json.
- 2026-11-30: `/admin` redirects members to `/`; status pill no longer wraps; `user_id` in update filters;
  8MB limit on composite; one running export enforced by a unique index; export moved from a pasted token to
  the GitHub connector; `test_credentials.md` and `.env` values are never exported.

## Backlog
- P0: Connect GitHub (connect card), set `GITHUB_CONNECTION_ID`, run one export end to end.
- P0: Owner signs up at `/sign-up` with the `ADMIN_EMAIL` address (must be an inbox they can open).
- P1: Try the extension on real YouTube lectures and tune page-change / occlusion thresholds.
- P2: Scheduled automatic GitHub backup; per-lecture export; share a lecture by link.
