# TRACK

Missing person detection and investigation platform combining case management, CCTV video analysis, live camera monitoring, facial matching, and sighting maps in a single web application.

## Stack

- **Frontend:** React, TypeScript, Vite, Tailwind CSS, React Router, Leaflet
- **Backend:** FastAPI, SQLAlchemy, PostgreSQL, WebSockets
- **Computer Vision:** OpenCV, InsightFace (RetinaFace + ArcFace `buffalo_l`), YuNet + SFace fallback, FFmpeg (`imageio-ffmpeg`)
- **Documents & Reports:** ReportLab, PyMuPDF

## Features

- **Authentication & Profile** — Officer sign-up, login/logout, Argon2 password hashing, JWT session revocation, profile and password updates.
- **Missing Persons** — Downloadable blank registration PDF (Sections A–F), PDF text extraction with mandatory manual review, 7-step registration form, reference photo management, edit modal, and delete.
- **Historical CCTV Analysis** — Video upload with SHA-256 checksums, frame/person/face processing, automatic fetching of profile reference photos, and H.264 annotated video output highlighting matched leads with a green bounding box.
- **Live Monitoring** — Camera registry with interactive OpenStreetMap coordinate picker, webcam / iVCam device selector, simultaneous multi-person matching across active cases, live green bounding box overlay, and alert logging with cooldown.
- **Face Comparison & Match Review** — Side-by-side reference and crop comparison, cosine similarity scores, factor breakdown, and human triage actions.
- **Sighting Map** — Interactive OpenStreetMap view showing registered cameras and chronological sighting leads.
- **Cases, Alerts & Evidence** — Unified case files, alert review workflow, file preview (images/videos), access tracking, and on-disk SHA-256 integrity re-verification.
- **Reports** — Server-side ReportLab PDF case reports with embedded reference photos and match crops.

## Local Setup

### Prerequisites
- Node.js & npm
- Python 3.10+
- PostgreSQL (create a database named `track_db`)

### 1. Backend
```powershell
cd backend
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install fastapi "uvicorn[standard]" "pydantic[email]" pydantic-settings sqlalchemy alembic "psycopg[binary]" "python-jose[cryptography]" "pwdlib[argon2]" python-multipart reportlab pymupdf opencv-python-headless numpy imageio-ffmpeg onnxruntime insightface
```

Create `backend/.env` (URL-encode special characters in your DB password, e.g. `@` → `%40`):
```env
APP_NAME=TRACK Investigation Platform API
ENVIRONMENT_MODE=operational
DATABASE_URL=postgresql+psycopg://postgres:YOUR_PASSWORD@localhost:5432/track_db
JWT_SECRET_KEY=replace-with-a-strong-random-secret
JWT_ALGORITHM=HS256
JWT_EXPIRE_MINUTES=480
STORAGE_ROOT=D:/PROJECTS/TRACK/storage
CORS_ORIGINS=http://localhost:5173
```

Start the API:
```powershell
.\.venv\Scripts\uvicorn.exe app.main:app --reload --port 8000
```
Tables are created automatically on startup. API docs: `http://localhost:8000/docs`

*(Optional fallback models for OpenCV SFace/YuNet can be placed in `backend/models_cv/`. InsightFace downloads `buffalo_l` automatically on first run.)*

### 2. Frontend
```powershell
cd frontend
npm install
npm run dev
```
Open `http://localhost:5173`.

## Notes
- Similarity scores represent embedding proximity for investigator review and are not identity probabilities.
- Original uploaded media is preserved separately from derived crops and annotated videos.
- Do not commit `.env`, `storage/`, `.venv/`, or `node_modules/`.
