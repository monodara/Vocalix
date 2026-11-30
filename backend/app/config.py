"""Runtime configuration for the Vocalix backend.

Speech synthesis is provided by Alibaba Cloud Model Studio (DashScope).
Reference audio is uploaded to that service; the key is read from the
environment or from ``backend/.env`` and is never written into the repo.
"""

from __future__ import annotations

import os
from pathlib import Path

from dotenv import load_dotenv

APP_DIR = Path(__file__).resolve().parent
BACKEND_DIR = APP_DIR.parent
PROJECT_DIR = BACKEND_DIR.parent

load_dotenv(BACKEND_DIR / ".env", override=False)

DATA_DIR = Path(os.environ.get("VOCALIX_DATA_DIR", PROJECT_DIR / "data")).resolve()
VOICES_DIR = DATA_DIR / "voices"
OUTPUTS_DIR = DATA_DIR / "outputs"
TEMP_DIR = DATA_DIR / "temp"

for _directory in (DATA_DIR, VOICES_DIR, OUTPUTS_DIR, TEMP_DIR):
    _directory.mkdir(parents=True, exist_ok=True)

# --- DashScope / Alibaba Cloud --------------------------------------------- #
DASHSCOPE_API_KEY = os.environ.get("DASHSCOPE_API_KEY", "").strip()
DASHSCOPE_WORKSPACE = os.environ.get(
    "DASHSCOPE_WORKSPACE", "llm-ebavhzmnq3ak0qxo"
).strip()
DASHSCOPE_REGION = os.environ.get("DASHSCOPE_REGION", "cn-beijing").strip()

TARGET_MODEL = os.environ.get("VOCALIX_TTS_MODEL", "qwen-audio-3.1-tts-plus")
VOICE_PREFIX = os.environ.get("VOCALIX_VOICE_PREFIX", "vocalix")
VOICE_LANGUAGE_HINT = "zh"
# 新版 Client 按 workspace/region 构造域名；下面两个值作为文档与排查参考。
DASHSCOPE_HTTP_URL = os.environ.get(
    "DASHSCOPE_HTTP_URL",
    f"https://{DASHSCOPE_WORKSPACE}.{DASHSCOPE_REGION}.maas.aliyuncs.com/api/v1",
)
DASHSCOPE_WS_URL = os.environ.get(
    "DASHSCOPE_WS_URL",
    f"wss://{DASHSCOPE_WORKSPACE}.{DASHSCOPE_REGION}.maas.aliyuncs.com/api-ws/v1/inference",
)

# Voice enrollment is asynchronous. Avoid creating a new voice on every job.
VOICE_POLL_INTERVAL = 5.0
VOICE_POLL_ATTEMPTS = 36  # ~3 minutes
SYNTHESIS_TIMEOUT = 180.0

# --- Expression control (Qwen-Audio-TTS instruction) ------------------------ #
# Verified against the official docs: qwen-audio-3.1-tts-plus supports natural
# language `instruction` on synthesized speech, including cloned voices.
# Official docs: Qwen-Audio-TTS accepts `instruction` for emotion/style on
# system, cloned and designed voices. The instruction must name the target
# language and match the text, so potions are generated per language.
LANGUAGE_NAMES = {
    "zh": "中文",
    "en": "English",
    "ja": "日本語",
    "ko": "한국어",
    "fr": "Français",
    "de": "Deutsch",
    "es": "Español",
    "pt": "Português",
    "ru": "Русский",
    "th": "ไทย",
    "id": "Indonesia",
    "vi": "Tiếng Việt",
    "it": "Italiano",
    "ms": "Bahasa Melayu",
    "fil": "Filipino",
    "ar": "العربية",
}

POTION_STYLES = {
    "dream": {
        "zh": "轻柔、梦幻的语气，语速稍慢，声音柔和明亮",
        "other": "a soft, dreamy tone and a slightly slower pace",
    },
    "calm": {
        "zh": "平静、温和的语气，语速稍慢，情绪安稳",
        "other": "a calm, gentle tone and a slightly slower pace",
    },
    "joy": {
        "zh": "开心、轻快的语气，语气明亮有活力",
        "other": "a cheerful, lively tone and a bright voice",
    },
}
POTION_LABELS = {"dream": "Dream", "calm": "Calm", "joy": "Joy"}


def potion_instruction(potion: str | None, language: str) -> str | None:
    """Build the natural-language instruction for one potion and language."""
    if potion not in POTION_STYLES:
        return None
    style = POTION_STYLES[potion]
    if language == "zh":
        return f"请用中文，以{style['zh']}的方式朗读。"
    name = LANGUAGE_NAMES.get(language, language)
    return f"Please read in {name} with {style['other']}."

# --- Text ------------------------------------------------------------------- #
MAX_STORY_CHARS = 500
SOFT_STORY_CHARS = 300
# The API streams audio over a websocket; shorter chunks bound latency, give
# real per-chunk progress, and stay clear of any per-request text limit.
CHUNK_CHARS = {"zh": 160, "en": 200}
MIN_CHUNK_CHARS = 12

# --- Voice references ------------------------------------------------------- #
MIN_REFERENCE_SECONDS = 6.0
MAX_REFERENCE_SECONDS = 30.0
MAX_VOICE_UPLOAD_BYTES = 10 * 1024 * 1024
MAX_DOCUMENT_BYTES = 15 * 1024 * 1024
ALLOWED_VOICE_SUFFIXES = {".wav", ".mp3", ".m4a", ".flac", ".ogg"}

# --- Audio output ----------------------------------------------------------- #
SAMPLE_RATE = 24_000
CHUNK_GAP_MS = 250

# --- HTTP ------------------------------------------------------------------- #
CORS_ORIGINS = [
    "http://localhost:5173",
    "http://127.0.0.1:5173",
    "http://localhost:4173",
]
