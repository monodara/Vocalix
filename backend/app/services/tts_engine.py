"""TTS engine interface.

The rest of the backend only talks to this interface, so the engine can be
replaced (another cloud provider, a local Python model, …) without touching the
routes or the job runner.
"""

from __future__ import annotations

from abc import ABC, abstractmethod
from pathlib import Path


class TTSEngine(ABC):
    name: str = "engine"

    @abstractmethod
    def check(self) -> dict:
        """Return availability plus human-readable details, never raises."""

    @abstractmethod
    def capabilities(self) -> dict:
        """Describe languages, chunk limits and voice-cloning support."""

    @abstractmethod
    def prepare_voice(self, wav_path: Path) -> str:
        """Register a reference voice and return its engine-side handle."""

    @abstractmethod
    def synthesize(
        self,
        text: str,
        language: str,
        voice_ref: str,
        seed: int,
        dst: Path,
        instruction: str | None = None,
    ) -> Path:
        """Generate one chunk of speech and write it to ``dst`` as WAV."""

    def load_model(self) -> None:
        """Optional warm-up hook."""

    def unload_model(self) -> None:
        """Optional hook to release memory."""
