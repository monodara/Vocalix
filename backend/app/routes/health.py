"""GET /api/health — service, speech provider and limit discovery."""

from __future__ import annotations

from fastapi import APIRouter

from ..config import (
    MAX_REFERENCE_SECONDS,
    MAX_STORY_CHARS,
    MIN_REFERENCE_SECONDS,
    SAMPLE_RATE,
    SOFT_STORY_CHARS,
    TARGET_MODEL,
)
from ..services.audio_processor import ffmpeg_available
from ..services.dashscope_qwen_audio import get_engine

router = APIRouter(tags=["health"])


@router.get("/api/health")
def health() -> dict:
    engine = get_engine()
    provider = engine.check()
    return {
        "status": "ok",
        "provider": provider,
        "engine": engine.capabilities(),
        "model": TARGET_MODEL,
        "ffmpeg": ffmpeg_available(),
        "limits": {
            "max_story_chars": MAX_STORY_CHARS,
            "soft_story_chars": SOFT_STORY_CHARS,
            "min_reference_seconds": MIN_REFERENCE_SECONDS,
            "max_reference_seconds": MAX_REFERENCE_SECONDS,
        },
        "audio": {"sample_rate": SAMPLE_RATE, "format": "wav", "mp3": ffmpeg_available()},
    }
