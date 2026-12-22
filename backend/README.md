# TRACK — AI-Powered Missing Person Detection & Investigation Platform

Unified enterprise investigation platform built with **React + TypeScript + Tailwind CSS**, **FastAPI**, **PostgreSQL 19**, **OpenCV 5 (YuNet + SFace)**, **ReportLab**, **PyMuPDF**, and **Leaflet / OpenStreetMap**.

Single unified interface designed for **Investigation Officers**.

## Modules Included

1. **Authentication & Officer Profile** — Account registration, login/logout, Argon2 password hashing, JWT session revocation, profile & password management.
2. **Missing Persons Registration** — Downloadable ReportLab blank form PDF (Sections A–F), PyMuPDF text extraction with mandatory human review, 7-step manual registration wizard, persisted reference photos (single source of truth), front-row thumbnail preview, full Edit modal, and cascading Delete.
3. **Historical CCTV Analysis** — Video upload with SHA-256 verification, OpenCV frame/person/face pipeline, automatic fetching of profile reference photos, **YuNet + SFace** matching, browser-playable H.264 annotated video with **GREEN square box ONLY** on the identified target person, and cascading Delete.
4. **Live CCTV Monitoring** — Multi-camera registry with interactive OpenStreetMap pin picker & browser GPS, **iVCam / Webcam** device selector, real-time **multi-person simultaneous matching** across all active missing-person profiles, live GREEN box overlay labeled by Name & Case ID, and automatic PostgreSQL Alert/Sighting/Evidence creation (30s cooldown per case).
5. **Facial Intelligence & AI Multimodal Matching** — Side-by-side reference vs match crop comparison, similarity scores (explicitly distinguished from identity probabilities), explainable matching factors, and review controls.
6. **Geographical Intelligence** — Interactive Leaflet + OpenStreetMap map displaying registered cameras and discrete chronological sighting observations (never auto-connected as confirmed routes).
7. **Investigation Dashboard, Alerts & Cases** — Database-derived KPIs, charts, alert triage (accept/pending/escalate/reject), unified case files, and append-only audit trail.
8. **Evidence Management** — Immutable originals vs derived processed copies, real inline file preview (image/video), access counter, and live on-disk **SHA-256 integrity re-verification**.
9. **Official Investigation Reports** — Server-side ReportLab PDF export embedding the real reference photograph and best-match face crop while separating AI-generated leads from human-reviewed decisions.

## Quick Start

### One-Click (Windows)
Double-click `start-track.bat` inside `D:\PROJECTS\TRACK\`.

### Manual Start
**Backend:**
```powershell
cd D:\PROJECTS\TRACK\backend
.\.venv\Scripts\uvicorn.exe app.main:app --reload --port 8000
```
API docs: `http://localhost:8000/docs`

**Frontend:**
```powershell
cd D:\PROJECTS\TRACK\frontend
npm run dev
```
App UI: `http://localhost:5173`

## Security Notes Before Deployment
- Replace `JWT_SECRET_KEY` in `backend/.env` with a strong random secret.
- Change the PostgreSQL password from any default/test password and never commit `.env` or `storage/`.
- Similarity scores are investigative leads only and always require human verification.