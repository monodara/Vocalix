"""Serve and download generated audio."""

from __future__ import annotations

from fastapi import APIRouter, HTTPException, Query
from fastapi.responses import FileResponse

from ..schemas import AudioResponse
from ..services.storage import get_audio

router = APIRouter(tags=["audio"])

MEDIA_TYPES = {".wav": "audio/wav", ".mp3": "audio/mpeg"}


def _record(audio_id: str):
    record = get_audio(audio_id)
    if record is None:
        raise HTTPException(404, detail="找不到这段音频。")
    return record


@router.get("/api/audio/{audio_id}", response_model=AudioResponse)
def audio_info(audio_id: str) -> AudioResponse:
    record = _record(audio_id)
    return AudioResponse(
        audio_id=record.id,
        title=record.title,
        duration=record.duration,
        language=record.language,
        chunks=record.chunks,
        wav_url=f"/api/audio/{record.id}/file?format=wav",
        mp3_url=f"/api/audio/{record.id}/file?format=mp3" if record.has_mp3 else None,
        potion=record.potion,
        created_at=record.created_at,
    )


@router.get("/api/audio/{audio_id}/file")
def audio_file(audio_id: str, format: str = Query("wav", pattern="^(wav|mp3)$")) -> FileResponse:
    record = _record(audio_id)
    path = record.wav_path if format == "wav" else record.mp3_path
    if not path.is_file():
        raise HTTPException(404, detail="这个格式还没有生成。")
    return FileResponse(path, media_type=MEDIA_TYPES[path.suffix], filename=path.name)


@router.get("/api/audio/{audio_id}/download")
def audio_download(
    audio_id: str, format: str = Query("wav", pattern="^(wav|mp3)$")
) -> FileResponse:
    record = _record(audio_id)
    path = record.wav_path if format == "wav" else record.mp3_path
    if not path.is_file():
        raise HTTPException(404, detail="这个格式还没有生成。")
    stem = "".join(ch for ch in record.title if ch not in '\\/:*?"<>|…')[:40] or record.id
    return FileResponse(
        path, media_type=MEDIA_TYPES[path.suffix], filename=f"{stem}{path.suffix}"
    )


@router.delete("/api/audio/{audio_id}", status_code=204)
def audio_delete(audio_id: str) -> None:
    from ..services.storage import delete_audio

    if not delete_audio(audio_id):
        raise HTTPException(404, detail="找不到这段音频。")
    return None
