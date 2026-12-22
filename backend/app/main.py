from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles
from app.config import settings
from app.init_db import init_database
from app.iot.adapters.mqtt_adapter import mqtt_service
from app.routers import (
    alerts,
    assistant,
    auth,
    buildings,
    conservation,
    dashboard,
    distribution,
    events,
    iot,
    meters,
    readings,
    reports,
    settings as settings_router,
    system,
    tanks,
    tips,
    users,
)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_database(interactive_admin=False)
    mqtt_service.start()
    yield
    mqtt_service.stop()


app = FastAPI(
    title="JalRakshak API",
    description=(
        "JalRakshak – Smart Water Monitoring and Conservation Platform REST API. "
        "Deterministic rule-based water metering, leakage indicators, conservation scoring, reporting, "
        "and optional grounded bilingual (English/Hindi) AI assistance with rule-based fallback."
    ),
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

app.include_router(auth.router)
app.include_router(users.router)
app.include_router(buildings.router)
app.include_router(meters.router)
app.include_router(readings.router)
app.include_router(alerts.router)
app.include_router(dashboard.router)
app.include_router(reports.router)
app.include_router(tips.router)
app.include_router(conservation.router)
app.include_router(settings_router.router)
app.include_router(assistant.router)
app.include_router(iot.router)
app.include_router(tanks.router)
app.include_router(distribution.router)
app.include_router(events.router)
app.include_router(system.router)

FRONTEND_DIST_DIR = Path(__file__).resolve().parents[2] / "frontend" / "dist"
FRONTEND_ASSETS_DIR = FRONTEND_DIST_DIR / "assets"


@app.get("/api/health", tags=["Health"])
def health_check():
    return {
        "status": "ok",
        "app": settings.APP_NAME,
        "tagline": "Every Drop Counts – Save Water, Secure Tomorrow.",
    }


if FRONTEND_ASSETS_DIR.is_dir():
    app.mount(
        "/assets",
        StaticFiles(directory=FRONTEND_ASSETS_DIR),
        name="frontend-assets",
    )


@app.get("/{path:path}", include_in_schema=False)
def frontend_app(path: str):
    if path == "api" or path.startswith("api/"):
        raise HTTPException(status_code=404, detail="Not Found")

    index_file = FRONTEND_DIST_DIR / "index.html"
    if not index_file.is_file():
        raise HTTPException(status_code=404, detail="Frontend build not found")
    return FileResponse(index_file)
