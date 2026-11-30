"""Local file library for voices and generated audio.

Layout (all ignored by git):

    data/voices/<voice_id>/ref.wav     + meta.json
    data/outputs/<audio_id>/story.wav  + story.mp3 + meta.json
"""

from __future__ import annotations

import json
import re
import shutil
import uuid
from dataclasses import asdict, dataclass
from datetime import datetime, timezone
from pathlib import Path

from ..config import (
    ALLOWED_VOICE_SUFFIXES,
    MAX_VOICE_UPLOAD_BYTES,
    OUTPUTS_DIR,
    VOICES_DIR,
)
from .audio_processor import AudioError, to_reference_wav

ID_PATTERN = re.compile(r"^(voice|audio)_[a-f0-9]{12}$")


class StorageError(RuntimeError):
    """Raised for anything the user can fix (size, format, missing file)."""


@dataclass
class VoiceRecord:
    id: str
    name: str
    duration: float
    created_at: str
    provider_voice_id: str | None = None
    provider_model: str | None = None

    @property
    def reference_path(self) -> Path:
        return VOICES_DIR / self.id / "ref.wav"


@dataclass
class AudioRecord:
    id: str
    title: str
    duration: float
    language: str
    voice_id: str
    chunks: int
    created_at: str
    has_mp3: bool = False
    potion: str | None = None

    @property
    def wav_path(self) -> Path:
        return OUTPUTS_DIR / self.id / "story.wav"

    @property
    def mp3_path(self) -> Path:
        return OUTPUTS_DIR / self.id / "story.mp3"


def new_id(prefix: str) -> str:
    return f"{prefix}_{uuid.uuid4().hex[:12]}"


def _now() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def _safe_dir(root: Path, item_id: str) -> Path:
    """Resolve an id to a directory, refusing anything that escapes ``root``."""
    if not ID_PATTERN.match(item_id):
        raise StorageError("无效的编号。")
    directory = (root / item_id).resolve()
    if root.resolve() not in directory.parents:
        raise StorageError("无效的编号。")
    return directory


# --------------------------------------------------------------------------- #
# Voices
# --------------------------------------------------------------------------- #
def save_voice(filename: str, data: bytes) -> VoiceRecord:
    if not data:
        raise StorageError("上传的文件是空的。")
    if len(data) > MAX_VOICE_UPLOAD_BYTES:
        limit = MAX_VOICE_UPLOAD_BYTES // (1024 * 1024)
        raise StorageError(f"参考音频不能超过 {limit} MB。")

    suffix = Path(filename or "").suffix.lower()
    if suffix not in ALLOWED_VOICE_SUFFIXES:
        allowed = " / ".join(sorted(s.lstrip(".").upper() for s in ALLOWED_VOICE_SUFFIXES))
        raise StorageError(f"不支持这种音频格式，请使用 {allowed}。")

    voice_id = new_id("voice")
    directory = VOICES_DIR / voice_id
    directory.mkdir(parents=True, exist_ok=True)
    source = directory / f"source{suffix}"
    try:
        source.write_bytes(data)
        reference = directory / "ref.wav"
        try:
            duration = to_reference_wav(source, reference)
        except AudioError as exc:
            raise StorageError(str(exc)) from exc

        record = VoiceRecord(
            id=voice_id,
            name=Path(filename).name,
            duration=round(duration, 2),
            created_at=_now(),
        )
        (directory / "meta.json").write_text(
            json.dumps(asdict(record), ensure_ascii=False, indent=2), encoding="utf-8"
        )
        return record
    except Exception:
        shutil.rmtree(directory, ignore_errors=True)
        raise
    finally:
        source.unlink(missing_ok=True)


def get_voice(voice_id: str) -> VoiceRecord | None:
    try:
        directory = _safe_dir(VOICES_DIR, voice_id)
    except StorageError:
        return None
    meta = directory / "meta.json"
    if not meta.is_file():
        return None
    return VoiceRecord(**json.loads(meta.read_text(encoding="utf-8")))


def update_voice_provider(
    voice_id: str, provider_voice_id: str, provider_model: str
) -> VoiceRecord | None:
    """Remember the cloud voice id and its bound model.

    A cloned voice is bound to the model used at enrollment; when the app's
    model changes we need to re-enroll instead of reusing a stale id.
    """
    record = get_voice(voice_id)
    if record is None:
        return None
    record.provider_voice_id = provider_voice_id
    record.provider_model = provider_model
    (_safe_dir(VOICES_DIR, voice_id) / "meta.json").write_text(
        json.dumps(asdict(record), ensure_ascii=False, indent=2), encoding="utf-8"
    )
    return record


def delete_voice(voice_id: str) -> bool:
    try:
        directory = _safe_dir(VOICES_DIR, voice_id)
    except StorageError:
        return False
    if not directory.is_dir():
        return False
    shutil.rmtree(directory, ignore_errors=True)
    return True


def prune_voice(voice_id: str) -> None:
    """Used when validation rejects a freshly stored voice."""
    try:
        shutil.rmtree(_safe_dir(VOICES_DIR, voice_id), ignore_errors=True)
    except StorageError:
        pass


# --------------------------------------------------------------------------- #
# Generated audio
# --------------------------------------------------------------------------- #
def save_audio_meta(record: AudioRecord) -> AudioRecord:
    directory = OUTPUTS_DIR / record.id
    directory.mkdir(parents=True, exist_ok=True)
    (directory / "meta.json").write_text(
        json.dumps(asdict(record), ensure_ascii=False, indent=2), encoding="utf-8"
    )
    return record


def get_audio(audio_id: str) -> AudioRecord | None:
    try:
        directory = _safe_dir(OUTPUTS_DIR, audio_id)
    except StorageError:
        return None
    meta = directory / "meta.json"
    if not meta.is_file():
        return None
    return AudioRecord(**json.loads(meta.read_text(encoding="utf-8")))


def delete_audio(audio_id: str) -> bool:
    try:
        directory = _safe_dir(OUTPUTS_DIR, audio_id)
    except StorageError:
        return False
    if not directory.is_dir():
        return False
    shutil.rmtree(directory, ignore_errors=True)
    return True
