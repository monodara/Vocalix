"""Reference voice upload, cloud enrollment and deletion."""

from __future__ import annotations

import asyncio

from fastapi import APIRouter, File, HTTPException, UploadFile

from ..config import (
    MAX_REFERENCE_SECONDS,
    MAX_VOICE_UPLOAD_BYTES,
    MIN_REFERENCE_SECONDS,
    TARGET_MODEL,
)
from ..schemas import VoiceResponse
from ..services.dashscope_qwen_audio import ProviderError, get_engine
from ..services.storage import StorageError, delete_voice, prune_voice, save_voice, update_voice_provider

router = APIRouter(tags=["voices"])


@router.post("/api/voices", response_model=VoiceResponse, status_code=201)
async def create_voice(file: UploadFile = File(...)) -> VoiceResponse:
    data = await file.read(MAX_VOICE_UPLOAD_BYTES + 1)
    if len(data) > MAX_VOICE_UPLOAD_BYTES:
        raise HTTPException(413, detail="参考音频文件过大。")

    try:
        record = save_voice(file.filename or "", data)
    except StorageError as exc:
        raise HTTPException(400, detail=str(exc)) from exc

    if not MIN_REFERENCE_SECONDS <= record.duration <= MAX_REFERENCE_SECONDS:
        prune_voice(record.id)
        raise HTTPException(
            400,
            detail=(
                f"参考音频需要 {MIN_REFERENCE_SECONDS:.0f}–{MAX_REFERENCE_SECONDS:.0f} 秒，"
                f"当前为 {record.duration:.1f} 秒。"
            ),
        )

    engine = get_engine()
    try:
        # Enrollment involves network I/O and polling; keep the event loop free.
        provider_voice_id = await asyncio.to_thread(engine.prepare_voice, record.reference_path)
    except ProviderError as exc:
        prune_voice(record.id)
        raise HTTPException(502, detail=str(exc)) from exc
    except Exception as exc:  # noqa: BLE001 - never leak an SDK traceback
        prune_voice(record.id)
        raise HTTPException(502, detail="声音复刻服务出现未预期的错误。") from exc

    record = update_voice_provider(record.id, provider_voice_id, TARGET_MODEL) or record
    return VoiceResponse(
        voice_id=record.id,
        name=record.name,
        duration=record.duration,
        created_at=record.created_at,
    )


@router.delete("/api/voices/{voice_id}", status_code=204)
async def remove_voice(voice_id: str) -> None:
    from ..services.storage import get_voice

    record = get_voice(voice_id)
    if record is None:
        raise HTTPException(404, detail="找不到这个参考声音。")
    await asyncio.to_thread(get_engine().delete_voice_handle, record.provider_voice_id)
    if not delete_voice(voice_id):
        raise HTTPException(404, detail="找不到这个参考声音。")
    return None
