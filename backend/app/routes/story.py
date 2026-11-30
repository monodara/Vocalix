"""Story import: TXT / Markdown / Word / PDF → plain text."""

from __future__ import annotations

import re

from fastapi import APIRouter, File, HTTPException, UploadFile

from ..config import MAX_DOCUMENT_BYTES, MAX_STORY_CHARS
from ..schemas import StoryExtractResponse
from ..services.document_reader import DocumentError, extract_text

router = APIRouter(tags=["story"])

BOUNDARY = re.compile(r"[。！？!?…\n]")


def _truncate(text: str, limit: int) -> tuple[str, bool]:
    if len(text) <= limit:
        return text, False
    window = text[:limit]
    cut = max(m.end() for m in BOUNDARY.finditer(window)) if BOUNDARY.search(window) else 0
    if cut < limit // 2:  # no usable sentence break near the limit
        cut = limit
    return window[:cut].rstrip(), True


@router.post("/api/story/extract", response_model=StoryExtractResponse)
async def extract(file: UploadFile = File(...)) -> StoryExtractResponse:
    data = await file.read(MAX_DOCUMENT_BYTES + 1)
    if len(data) > MAX_DOCUMENT_BYTES:
        limit = MAX_DOCUMENT_BYTES // (1024 * 1024)
        raise HTTPException(413, detail=f"文档不能超过 {limit} MB。")

    try:
        result = extract_text(file.filename or "", data)
    except DocumentError as exc:
        raise HTTPException(400, detail=str(exc)) from exc

    text, truncated = _truncate(result["text"], MAX_STORY_CHARS)
    return StoryExtractResponse(
        text=text, chars=len(text), format=result["format"], truncated=truncated
    )
