"""Vocalix backend — local FastAPI service in front of DashScope Qwen-Audio-TTS.

Run with:
    backend\\.venv\\Scripts\\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000
"""

from __future__ import annotations

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from .config import CORS_ORIGINS, MAX_STORY_CHARS, TARGET_MODEL
from .routes import audio, brew, health, story, voices
from .services.audio_processor import ffmpeg_available

app = FastAPI(
    title="Vocalix API",
    version="0.1.0",
    description="Combine a story with a reference voice and crystallize it into audio.",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=False,
    allow_methods=["GET", "POST", "DELETE"],
    allow_headers=["*"],
)

for router in (health.router, voices.router, story.router, brew.router, audio.router):
    app.include_router(router)


@app.exception_handler(Exception)
async def unexpected_error(_: Request, exc: Exception) -> JSONResponse:
    print(f"[error] {exc.__class__.__name__}: {exc}", flush=True)
    return JSONResponse(status_code=500, content={"detail": "后端出现未预期的错误。"})


@app.get("/api/config")
def public_config() -> dict:
    """Local mode has no Turnstile or public trial limits."""
    return {
        "local": True,
        "turnstileSiteKey": "",
        "trialChars": MAX_STORY_CHARS,
        "dailyLimit": 0,
        "mp3": ffmpeg_available(),
    }


@app.get("/")
def root() -> dict:
    return {
        "app": "Vocalix",
        "docs": "/docs",
        "tts_model": TARGET_MODEL,
        "max_story_chars": MAX_STORY_CHARS,
    }
