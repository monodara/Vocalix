"""Request/response models for the local HTTP API."""

from __future__ import annotations

from pydantic import BaseModel, Field


class BrewRequest(BaseModel):
    story: str
    voice_id: str
    language: str | None = Field(default=None, description="zh | en; auto-detected when omitted")
    potion: str | None = Field(default=None, description="Reserved: potions are not available yet")


class VoiceResponse(BaseModel):
    voice_id: str
    name: str
    duration: float
    created_at: str


class JobResponse(BaseModel):
    job_id: str
    status: str
    stage: str | None = None
    progress: int | None = None
    chunks_done: int = 0
    chunks_total: int = 0
    audio_id: str | None = None
    error: str | None = None
    title: str = ""
    language: str = "zh"
    potion: str | None = None
    chars: int = 0
    elapsed: float | None = None
    queue_position: int = 0


class AudioResponse(BaseModel):
    audio_id: str
    title: str
    duration: float
    language: str
    chunks: int
    wav_url: str
    mp3_url: str | None = None
    potion: str | None = None
    created_at: str


class StoryExtractResponse(BaseModel):
    text: str
    chars: int
    format: str
    truncated: bool = False
