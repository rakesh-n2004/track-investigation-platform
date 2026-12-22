from contextlib import asynccontextmanager
from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from app.core.config import settings
from app.db.database import Base, engine
from app.models import *  # noqa: F401,F403 — ensure all tables are registered
from app.api.auth import router as auth_router
from app.api.missing_persons import router as missing_persons_router
from app.api.operations import router as operations_router
from app.api.live_matching import router as live_matching_router
from app.api.evidence_tools import router as evidence_tools_router
from app.api.reports import router as reports_router
from app.ws.manager import ws_manager


@asynccontextmanager
async def lifespan(app: FastAPI):
    Base.metadata.create_all(bind=engine)
    yield


app = FastAPI(
    title=settings.APP_NAME,
    version="0.5.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origin_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth_router)
app.include_router(missing_persons_router)
app.include_router(operations_router)
app.include_router(live_matching_router)
app.include_router(evidence_tools_router)
app.include_router(reports_router)


@app.get("/api/health", tags=["System"])
def health():
    return {"status": "ok", "mode": settings.ENVIRONMENT_MODE, "database": "connected"}


@app.websocket("/ws/events")
async def websocket_events(websocket: WebSocket):
    await ws_manager.connect(websocket)
    try:
        while True:
            await websocket.receive_text()
    except WebSocketDisconnect:
        ws_manager.disconnect(websocket)