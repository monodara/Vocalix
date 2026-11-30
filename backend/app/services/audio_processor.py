"""FFmpeg / SoundFile helpers. All processing stays on this machine."""

from __future__ import annotations

import shutil
import subprocess
from pathlib import Path

import numpy as np
import soundfile as sf

from ..config import CHUNK_GAP_MS, SAMPLE_RATE


class AudioError(RuntimeError):
    """Raised when an audio file cannot be converted or read."""


def _ffmpeg() -> str:
    binary = shutil.which("ffmpeg")
    if not binary:
        raise AudioError("找不到 FFmpeg，请安装并加入 PATH。")
    return binary


def _ffprobe() -> str:
    binary = shutil.which("ffprobe")
    if not binary:
        raise AudioError("找不到 ffprobe，请安装并加入 PATH。")
    return binary


def ffmpeg_available() -> bool:
    return bool(shutil.which("ffmpeg") and shutil.which("ffprobe"))


def probe_duration(path: Path) -> float:
    result = subprocess.run(
        [_ffprobe(), "-v", "error", "-show_entries", "format=duration",
         "-of", "default=nw=1:nk=1", str(path)],
        capture_output=True, text=True,
    )
    if result.returncode != 0:
        raise AudioError("无法读取音频时长，文件可能已损坏。")
    try:
        return float(result.stdout.strip())
    except ValueError as exc:
        raise AudioError("无法读取音频时长，文件可能已损坏。") from exc


def to_reference_wav(src: Path, dst: Path) -> float:
    """Normalize any supported input to 24 kHz mono PCM; returns duration."""
    dst.parent.mkdir(parents=True, exist_ok=True)
    result = subprocess.run(
        [_ffmpeg(), "-y", "-hide_banner", "-loglevel", "error", "-i", str(src),
         "-vn", "-ar", str(SAMPLE_RATE), "-ac", "1", "-c:a", "pcm_s16le", str(dst)],
        capture_output=True, text=True,
    )
    if result.returncode != 0:
        raise AudioError("无法解析该音频，请使用 WAV / MP3 / M4A / FLAC。")
    return probe_duration(dst)


def to_wav(src: Path, dst: Path) -> Path:
    """Convert a model output (FLAC) to 24 kHz mono WAV."""
    dst.parent.mkdir(parents=True, exist_ok=True)
    result = subprocess.run(
        [_ffmpeg(), "-y", "-hide_banner", "-loglevel", "error", "-i", str(src),
         "-ar", str(SAMPLE_RATE), "-ac", "1", "-c:a", "pcm_s16le", str(dst)],
        capture_output=True, text=True,
    )
    if result.returncode != 0:
        raise AudioError("模型输出的音频无法转换为 WAV。")
    return dst


def concat_wavs(parts: list[Path], dst: Path, gap_ms: int = CHUNK_GAP_MS) -> Path:
    """Join chunks with a short pause so sentence transitions do not clip."""
    if not parts:
        raise AudioError("没有可以合并的音频片段。")
    if len(parts) == 1:
        shutil.copyfile(parts[0], dst)
        return dst

    frames: list[np.ndarray] = []
    sample_rate = SAMPLE_RATE
    for part in parts:
        data, sr = sf.read(part, dtype="int16")
        sample_rate = sr
        if data.ndim > 1:
            data = data[:, 0]
        frames.append(data)

    gap = np.zeros(int(sample_rate * gap_ms / 1000), dtype=np.int16)
    joined: list[np.ndarray] = []
    for index, frame in enumerate(frames):
        if index:
            joined.append(gap)
        joined.append(frame)

    sf.write(dst, np.concatenate(joined), sample_rate, subtype="PCM_16")
    return dst


def export_mp3(wav: Path, dst: Path) -> Path | None:
    """Write an MP3 next to the WAV. Returns None when FFmpeg is unavailable."""
    if not shutil.which("ffmpeg"):
        return None
    result = subprocess.run(
        [_ffmpeg(), "-y", "-hide_banner", "-loglevel", "error", "-i", str(wav),
         "-codec:a", "libmp3lame", "-q:a", "3", str(dst)],
        capture_output=True, text=True,
    )
    return dst if result.returncode == 0 and dst.exists() else None
