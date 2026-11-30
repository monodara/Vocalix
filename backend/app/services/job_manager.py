"""Single-worker job queue.

One story is synthesized at a time, because the GPU keeps a single Chatterbox
model instance resident. Progress is derived from completed chunks, so the
number shown to the user is always a real measurement, never a timer.
"""

from __future__ import annotations

import queue
import random
import shutil
import threading
import time
import traceback
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path

from ..config import OUTPUTS_DIR, TEMP_DIR, TARGET_MODEL, potion_instruction
from .audio_processor import AudioError, concat_wavs, export_mp3, probe_duration
from .chunker import chunk_text, detect_language, story_title
from .dashscope_qwen_audio import ProviderError, get_engine
from .tts_engine import TTSEngine
from .storage import AudioRecord, get_voice, new_id, save_audio_meta, update_voice_provider


def _now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


@dataclass
class Job:
    id: str
    status: str = "queued"  # queued | processing | completed | failed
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
    created_at: str = field(default_factory=_now)
    started_at: str | None = None
    finished_at: str | None = None
    elapsed: float | None = None

    def to_dict(self) -> dict:
        return {
            "job_id": self.id,
            "status": self.status,
            "stage": self.stage,
            "progress": self.progress,
            "chunks_done": self.chunks_done,
            "chunks_total": self.chunks_total,
            "audio_id": self.audio_id,
            "error": self.error,
            "title": self.title,
            "language": self.language,
            "potion": self.potion,
            "chars": self.chars,
            "created_at": self.created_at,
            "elapsed": self.elapsed,
        }


class JobError(RuntimeError):
    """Bad request that the route should turn into HTTP 400."""


class JobManager:
    def __init__(self, engine: TTSEngine | None = None) -> None:
        self._engine = engine or get_engine()
        self._jobs: dict[str, Job] = {}
        self._order: list[str] = []
        self._pending_story: dict[str, tuple[str, Path, str | None, str | None, list[str], str | None]] = {}
        self._lock = threading.Lock()
        self._queue: queue.Queue[str] = queue.Queue()
        self._worker = threading.Thread(target=self._loop, name="vocalix-tts", daemon=True)
        self._worker.start()

    # -- public API --------------------------------------------------------- #
    def submit(
        self, story: str, voice_id: str, language: str | None = None, potion: str | None = None
    ) -> Job:
        voice = get_voice(voice_id)
        if voice is None:
            raise JobError("找不到这个参考声音，请重新上传。")

        chunks = chunk_text(story, language)
        if not chunks:
            raise JobError("故事文本是空的。")
        language = language or detect_language(story)

        job = Job(
            id=new_id("job"),
            chunks_total=len(chunks),
            title=story_title(story),
            language=language,
            potion=potion,
            chars=len(story),
        )
        with self._lock:
            self._jobs[job.id] = job
            self._order.append(job.id)
            self._trim()
        self._queue.put(job.id)
        self._pending_story[job.id] = (
            story, voice.reference_path, voice.provider_voice_id, voice.provider_model, chunks, potion
        )
        return job

    def get(self, job_id: str) -> Job | None:
        with self._lock:
            return self._jobs.get(job_id)

    def position(self, job_id: str) -> int:
        """1-based queue position for queued jobs (0 once it is running)."""
        with self._lock:
            waiting = [jid for jid in self._order if self._jobs[jid].status == "queued"]
        return waiting.index(job_id) + 1 if job_id in waiting else 0

    def _trim(self) -> None:
        """Keep the in-memory history bounded (files stay on disk)."""
        while len(self._order) > 40:
            oldest = self._order.pop(0)
            self._jobs.pop(oldest, None)
            self._pending_story.pop(oldest, None)

    def _loop(self) -> None:
        while True:
            job_id = self._queue.get()
            payload = self._pending_story.pop(job_id, None)
            if payload is None:
                continue
            story, voice_path, provider_voice_id, provider_model, chunks, potion = payload
            job = self.get(job_id)
            if job is None:
                continue
            try:
                self._run(job, story, voice_path, provider_voice_id, provider_model, chunks, potion)
            except Exception as exc:  # noqa: BLE001 - never kill the worker
                self._fail(job, exc)

    def _run(
        self,
        job: Job,
        story: str,
        voice_path: Path,
        provider_voice_id: str | None,
        provider_model: str | None,
        chunks: list[str],
        potion: str | None,
    ) -> None:
        job.status = "processing"
        job.stage = "loading_model"
        job.started_at = _now()
        started = time.perf_counter()

        status = self._engine.check()
        if not status.get("available"):
            raise ProviderError(status.get("reason") or "声音服务未就绪。")

        temp_dir = TEMP_DIR / job.id
        shutil.rmtree(temp_dir, ignore_errors=True)
        temp_dir.mkdir(parents=True, exist_ok=True)

        job.stage = "preparing_voice"
        voice_ref = provider_voice_id if provider_model == TARGET_MODEL else None
        if not voice_ref:
            voice_ref = self._engine.prepare_voice(voice_path)
            update_voice_provider(voice_path.parent.name, voice_ref, TARGET_MODEL)

        job.stage = "synthesizing"
        seed = random.randint(0, 2**31 - 1)
        instruction = potion_instruction(potion, job.language)
        parts: list[Path] = []
        audio_id = new_id("audio")
        out_dir = OUTPUTS_DIR / audio_id
        out_dir.mkdir(parents=True, exist_ok=True)

        try:
            for index, chunk in enumerate(chunks, start=1):
                part = self._engine.synthesize(
                    chunk, job.language, voice_ref, seed,
                    temp_dir / f"part_{index:03d}.wav", instruction,
                )
                parts.append(part)
                job.chunks_done = index
                job.progress = round(index / len(chunks) * 100)

            job.stage = "merging_audio"
            final_wav = out_dir / "story.wav"
            concat_wavs(parts, final_wav)
            duration = probe_duration(final_wav)

            job.stage = "exporting"
            mp3 = export_mp3(final_wav, out_dir / "story.mp3")

            save_audio_meta(
                AudioRecord(
                    id=audio_id,
                    title=job.title,
                    duration=round(duration, 2),
                    language=job.language,
                    voice_id=voice_path.parent.name,
                    chunks=len(chunks),
                    created_at=_now(),
                    has_mp3=mp3 is not None,
                    potion=potion,
                )
            )

            job.audio_id = audio_id
            job.status = "completed"
            job.stage = None
            job.progress = 100
        except Exception:
            shutil.rmtree(out_dir, ignore_errors=True)
            raise
        finally:
            shutil.rmtree(temp_dir, ignore_errors=True)
            job.elapsed = round(time.perf_counter() - started, 1)
            job.finished_at = _now()

    def _fail(self, job: Job, exc: Exception) -> None:
        job.status = "failed"
        job.stage = None
        job.progress = None
        job.finished_at = _now()
        if isinstance(exc, (ProviderError, AudioError, JobError)):
            job.error = str(exc)
        else:
            job.error = "生成过程中出现未预期的错误，请查看后端日志。"
            traceback.print_exc()
        print(f"[job {job.id}] failed: {job.error}", flush=True)


_manager: JobManager | None = None
_manager_lock = threading.Lock()


def get_manager() -> JobManager:
    global _manager
    with _manager_lock:
        if _manager is None:
            _manager = JobManager()
        return _manager
