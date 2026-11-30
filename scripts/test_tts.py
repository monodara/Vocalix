"""Smoke test for the DashScope voice-cloning engine.

By default this only checks configuration (no network calls, no cost).

    backend\\.venv\\Scripts\\python.exe scripts\\test_tts.py
    backend\\.venv\\Scripts\\python.exe scripts\\test_tts.py --run --audio my_voice.wav

The second form creates a cloud voice and synthesizes a short sentence; it
incurs API usage charges and uploads the reference audio.
"""

from __future__ import annotations

import argparse
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "backend"))

from app.config import SYNTHESIS_TIMEOUT, TARGET_MODEL  # noqa: E402
from app.services.audio_processor import probe_duration, to_reference_wav  # noqa: E402
from app.services.dashscope_qwen_audio import get_engine  # noqa: E402

for stream in (sys.stdout, sys.stderr):
    if hasattr(stream, "reconfigure"):
        stream.reconfigure(encoding="utf-8", errors="replace")

TEXT = "你好，这是音色测试。今天天气很好，我们一起去森林里散步吧。"
OUT = ROOT / "data" / "temp" / "api_smoke"


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--run", action="store_true", help="actually call the paid API")
    parser.add_argument("--audio", help="reference audio (wav/mp3/m4a), 6-30s")
    parser.add_argument("--lang", default="zh", choices=["zh", "en"])
    args = parser.parse_args()

    engine = get_engine()
    status = engine.check()
    print(f"engine   : {status['engine']}")
    print(f"provider : {status['provider']}")
    print(f"model    : {status['model']} ({TARGET_MODEL})")
    print(f"endpoint : {status['url']}")
    print(f"key      : {'已配置' if status['key_configured'] else '未配置'}")
    print(f"status   : {status['reason']}")
    print(f"capabilities: {engine.capabilities()}")

    if not args.run:
        print("\n未执行真实调用。加 --run --audio <文件> 才会产生费用并上传参考音频。")
        return

    if not status["available"]:
        sys.exit("[FATAL] 声音服务未就绪，无法执行真实调用。")
    if not args.audio:
        sys.exit("[FATAL] 请提供 --audio 参考音频。")

    source = Path(args.audio).expanduser().resolve()
    if not source.is_file():
        sys.exit(f"[FATAL] 找不到参考音频: {source}")

    OUT.mkdir(parents=True, exist_ok=True)
    print("\n[1/3] 归一化参考音频并注册云端音色（可能需要几分钟）…")
    reference = to_reference_wav(source, OUT / "reference.wav")
    print(f"      参考音频 {reference:.1f}s")
    started = time.perf_counter()
    voice_id = engine.prepare_voice(OUT / "reference.wav")
    print(f"      voice_id={voice_id}  用时 {time.perf_counter() - started:.1f}s")

    print("[2/3] 合成测试句…")
    started = time.perf_counter()
    wav = OUT / "test.wav"
    engine.synthesize(TEXT, args.lang, voice_id, seed=0, dst=wav)
    elapsed = time.perf_counter() - started
    audio_seconds = probe_duration(wav)
    print(f"      生成 {elapsed:.1f}s，音频 {audio_seconds:.1f}s，RTF {elapsed / audio_seconds:.2f}")

    print(f"[3/3] 结果: {wav}")
    print(f"合成超时上限 {SYNTHESIS_TIMEOUT:.0f}s。真实调用已完成，注意费用支出。")


if __name__ == "__main__":
    main()
