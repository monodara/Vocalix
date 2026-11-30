"""DashScope / Qwen-Audio-TTS adapter for Vocalix.

The reference clip is sent to Alibaba Cloud Model Studio as a Base64 Data URI
(no public URL or OSS bucket needed). Enrollment is asynchronous: a voice id is
returned immediately and becomes usable once its status is ``OK``.

Nothing about the key, the story, or the audio is logged.
"""

from __future__ import annotations

import base64
import time
from pathlib import Path

from ..config import (
    DASHSCOPE_API_KEY,
    DASHSCOPE_HTTP_URL,
    DASHSCOPE_REGION,
    DASHSCOPE_WS_URL,
    DASHSCOPE_WORKSPACE,
    LANGUAGE_NAMES,
    POTION_LABELS,
    SYNTHESIS_TIMEOUT,
    TARGET_MODEL,
    VOICE_LANGUAGE_HINT,
    VOICE_POLL_ATTEMPTS,
    VOICE_POLL_INTERVAL,
    VOICE_PREFIX,
)
from .audio_processor import to_wav
from .tts_engine import TTSEngine

LANGUAGE_HINTS = {code: code for code in LANGUAGE_NAMES}


class ProviderError(RuntimeError):
    """A failure whose message is safe to show in the UI."""


class DashScopeQwenAudio(TTSEngine):
    name = "dashscope-qwen-audio"

    def __init__(self) -> None:
        self._sdk = None
        self._client = None
        self._configured = False
        self._configure()

    # -- setup / status ------------------------------------------------------ #
    def _configure(self) -> None:
        if self._configured:
            return
        self._configured = True
        if not DASHSCOPE_API_KEY:
            return
        try:
            import dashscope
        except ImportError:
            return

        # The dedicated workspace endpoint supplied by Alibaba Cloud.
        dashscope.base_http_api_url = DASHSCOPE_HTTP_URL
        dashscope.base_websocket_api_url = DASHSCOPE_WS_URL
        self._sdk = dashscope
        try:
            self._client = dashscope.Client(
                api_key=DASHSCOPE_API_KEY,
                workspace=DASHSCOPE_WORKSPACE,
                region=DASHSCOPE_REGION,
            )
        except Exception as exc:  # noqa: BLE001 - status must never raise
            self._client = None
            self._sdk_error = str(exc)

    def check(self) -> dict:
        info: dict = {
            "engine": self.name,
            "provider": "Alibaba Cloud Model Studio",
            "url": DASHSCOPE_HTTP_URL,
            "model": TARGET_MODEL,
            "key_configured": bool(DASHSCOPE_API_KEY),
            "available": False,
        }
        if not DASHSCOPE_API_KEY:
            info["reason"] = "请在 backend/.env 中设置 DASHSCOPE_API_KEY"
            return info
        if self._sdk is None or self._client is None:
            info["reason"] = "dashscope SDK 不可用，请安装 dashscope 并重启后端"
            return info
        info["available"] = True
        info["reason"] = "就绪"
        return info

    def capabilities(self) -> dict:
        return {
            "engine": self.name,
            "provider": "Alibaba Cloud Model Studio",
            "model": TARGET_MODEL,
            "languages": list(LANGUAGE_NAMES),
            "voice_cloning": True,
            "reference_text_required": False,
            "max_story_chars": 500,
            "chunk_chars": {"zh": 160, "en": 200},
            "network_required": True,
            "voice_data_leaves_machine": True,
            "emotion_control": True,
            "potions": list(POTION_LABELS),
        }

    # -- voice enrollment ---------------------------------------------------- #
    def prepare_voice(self, wav_path: Path) -> str:
        """Enroll a cloned voice and wait until it is ready to synthesize."""
        self._require_client()
        data = wav_path.read_bytes()
        if not data:
            raise ProviderError("参考音频是空的。")
        uri = "data:audio/wav;base64," + base64.b64encode(data).decode("ascii")

        try:
            voice = self._client.audio.voices.create(
                target_model=TARGET_MODEL,
                prefix=VOICE_PREFIX,
                audio=uri,
                language_hints=[VOICE_LANGUAGE_HINT],
                max_prompt_audio_length=10.0,
            )
        except Exception as exc:  # noqa: BLE001 - SDK raises many exception types
            raise ProviderError(f"声音复刻提交失败：{self._short(exc)}") from exc

        voice_id = getattr(voice, "voice_id", None)
        if not voice_id:
            raise ProviderError("声音复刻服务没有返回音色 ID。")

        for attempt in range(VOICE_POLL_ATTEMPTS):
            try:
                status_obj = self._client.audio.voices.get(voice_id)
                status = getattr(status_obj, "status", None)
            except Exception as exc:  # noqa: BLE001
                raise ProviderError(f"查询音色状态失败：{self._short(exc)}") from exc

            if status == "OK":
                return voice_id
            if status in {"UNDEPLOYED", "FAILED", "ERROR"}:
                raise ProviderError(f"声音复刻失败（状态 {status}），请更换参考音频。")
            if attempt < VOICE_POLL_ATTEMPTS - 1:
                time.sleep(VOICE_POLL_INTERVAL)

        raise ProviderError("声音复刻超时，请稍后重试。")

    def delete_voice_handle(self, provider_voice_id: str | None) -> None:
        """Remove the remote cloned voice. Best effort: local deletion still wins."""
        if not provider_voice_id or self._client is None:
            return
        try:
            self._client.audio.voices.delete(provider_voice_id)
        except Exception:  # noqa: BLE001 - never block local cleanup
            pass

    # -- synthesis ----------------------------------------------------------- #
    def synthesize(
        self,
        text: str,
        language: str,
        voice_ref: str,
        seed: int,
        dst: Path,
        instruction: str | None = None,
    ) -> Path:
        self._require_client()
        parameters = {"instruction": instruction} if instruction else None
        try:
            audio = self._client.audio.tts.synthesize(
                text,
                model=TARGET_MODEL,
                voice=voice_ref,
                format="mp3",
                sample_rate=22050,
                language_hints=[LANGUAGE_HINTS.get(language, "zh")],
                parameters=parameters,
                timeout=SYNTHESIS_TIMEOUT,
            )
        except Exception as exc:  # noqa: BLE001
            raise ProviderError(f"语音合成失败：{self._short(exc)}") from exc

        if not audio:
            raise ProviderError("语音合成没有返回音频数据。")

        dst.parent.mkdir(parents=True, exist_ok=True)
        mp3 = dst.with_suffix(".mp3")
        mp3.write_bytes(audio)
        try:
            return to_wav(mp3, dst)
        finally:
            mp3.unlink(missing_ok=True)

    # -- helpers ------------------------------------------------------------- #
    def _require_client(self) -> None:
        status = self.check()
        if not status.get("available"):
            raise ProviderError(status.get("reason") or "声音服务未配置。")

    @staticmethod
    def _short(exc: Exception, limit: int = 220) -> str:
        text = " ".join(str(exc).split())
        return text[:limit] or exc.__class__.__name__

    def load_model(self) -> None:
        """Nothing to preload: the service owns the model."""

    def unload_model(self) -> None:
        """Nothing to release locally."""


_engine: DashScopeQwenAudio | None = None


def get_engine() -> DashScopeQwenAudio:
    global _engine
    if _engine is None:
        _engine = DashScopeQwenAudio()
    return _engine
