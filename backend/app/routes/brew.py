"""POST /api/brew and GET /api/jobs/{job_id}."""

from __future__ import annotations

from fastapi import APIRouter, HTTPException

from ..config import LANGUAGE_NAMES, MAX_STORY_CHARS
from ..schemas import BrewRequest, JobResponse
from ..services.job_manager import JobError, get_manager

router = APIRouter(tags=["brew"])


def _serialize(job) -> JobResponse:
    data = job.to_dict()
    manager = get_manager()
    if data["status"] == "queued":
        data["queue_position"] = manager.position(job.id)
    return JobResponse(**data)


@router.post("/api/brew", response_model=JobResponse, status_code=202)
def brew(request: BrewRequest) -> JobResponse:
    story = request.story.strip()
    if not story:
        raise HTTPException(400, detail="故事文本是空的。")
    if len(story) > MAX_STORY_CHARS:
        raise HTTPException(400, detail=f"故事最多 {MAX_STORY_CHARS} 字，请分段生成。")
    if request.language not in (None, *LANGUAGE_NAMES):
        raise HTTPException(400, detail="不支持这种语言。")
    if request.potion not in (None, "dream", "calm", "joy"):
        raise HTTPException(400, detail="不支持这种药水。")

    manager = get_manager()
    try:
        job = manager.submit(story, request.voice_id, request.language, request.potion)
    except JobError as exc:
        raise HTTPException(400, detail=str(exc)) from exc
    return _serialize(job)


@router.get("/api/jobs/{job_id}", response_model=JobResponse)
def job_status(job_id: str) -> JobResponse:
    job = get_manager().get(job_id)
    if job is None:
        raise HTTPException(404, detail="找不到这个任务。")
    return _serialize(job)
