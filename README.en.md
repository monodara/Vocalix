# Vocalix

**Combine. Stir. Transform.**

Story Scroll + Voice Essence → Voice Crystal.

**English | [中文](README.md)**

Vocalix is a single-page web app that runs locally: write or import a story, upload an authorized reference voice, and generate audio narrated in that voice — playable and downloadable right in the browser. The frontend and backend both run on your own machine, **but voice cloning and synthesis are performed by Alibaba Cloud Model Studio (DashScope)**.

> ⚠️ Unlike the early fully-local builds: the reference audio is uploaded to Alibaba Cloud, and both voice cloning and synthesis are billed per call. Only use your own voice, or a voice you have explicit permission to use, and keep an eye on your usage.

---

## How it works

```
Browser (React + Vite)
        │  /api/*
        ▼
FastAPI (127.0.0.1:8000)
        │  DashScope SDK: enroll voice / poll status / stream synthesis
        ▼
Alibaba Cloud Model Studio — qwen-audio-3.1-tts-plus
        │  MP3 → FFmpeg → 24 kHz WAV
        ▼
data/outputs/<audio_id>/story.wav
```

The reference audio is sent to the voice-enrollment endpoint as a Base64 Data URI, so **no public URL or OSS bucket is required**. Enrollment is asynchronous: after upload the backend polls until the voice reports `OK` and only then stores the voice ID. Each reference clip is enrolled once, and later generations reuse that voice ID.

---

## Requirements

| Component | Requirement |
|---|---|
| OS | Windows 11 |
| Python | 3.11+ (3.12.10 used here) |
| Node.js | 20+ (24.21 used here) |
| FFmpeg | On `PATH` (used for format conversion and MP3 export) |
| Alibaba Cloud Model Studio | Service enabled, a working API key, model `qwen-audio-3.1-tts-plus` (Beijing region gives new users 10,000 free characters for 90 days) |

ComfyUI, a local GPU, local TTS weights, and 3 GB model downloads are no longer needed.

---

## Configuration

Write the following into `backend/.env` (see `backend/.env.example`):

```dotenv
DASHSCOPE_API_KEY=sk-your-key
DASHSCOPE_WORKSPACE=llm-ebavhzmnq3ak0qxo
DASHSCOPE_REGION=cn-beijing
```

`backend/.env` is Git-ignored, so the key never reaches the repository. You can also set plain system environment variables instead. The default model is `qwen-audio-3.1-tts-plus` (¥1.4 per 10,000 characters; new users in the Beijing region get 10,000 free characters for 90 days); override it with `VOCALIX_TTS_MODEL`. Cloned voices are bound to a model: if you change the model, the app re-enrolls the voice automatically (one registration, free or billed depending on your quota).

10,000 characters is roughly 33 stories of 300 characters. Voice enrollment itself is free. The free quota shown in the console is authoritative — consider enabling "stop when exhausted".

Zero-cost configuration check:

```powershell
backend\.venv\Scripts\python.exe scripts\test_tts.py
```

---

## Install and run

```powershell
powershell -ExecutionPolicy Bypass -File scripts\setup.ps1

# make sure backend/.env contains DASHSCOPE_API_KEY

powershell -ExecutionPolicy Bypass -File scripts\start.ps1
```

Manual start:

```powershell
# Terminal A
cd backend
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000

# Terminal B
cd frontend
npm run dev
```

Open <http://localhost:5173>. In development, Vite proxies `/api` to `127.0.0.1:8000`.

---

## Usage

1. **Story Scroll** — type, paste, or import `.txt` / `.md` / `.docx` / `.pdf`. The text is never rewritten; the hard limit is 500 characters, and staying under 300 is recommended. You can pick the reading language (17 options) in the dialog. With "Auto-detect", Chinese/Japanese/Korean, Cyrillic, Arabic, and Thai are detected; Latin script is treated as English, so other European languages should be selected manually.
2. **Voice Essence** — upload 6–30 seconds of clean speech (10–20 s recommended) and tick the authorization confirmation. Uploading enrolls the cloud voice, which can take from tens of seconds up to a few minutes.
3. Drag both ingredients into the cauldron, or click "Add story" / "Add voice" on the left.
4. Click **Begin Alchemy**. The UI shows the real stage and per-chunk progress.
5. When it finishes, the crystal appears: play, scrub, and export WAV — plus MP3 when FFmpeg is available.

Chunking targets 160 characters for Chinese and 200 for English, with 250 ms of silence between chunks and a fixed seed per job. Progress comes from the number of genuinely completed chunks, never from a timer.

Supported languages (matching Alibaba Cloud): Chinese, English, Japanese, Korean, French, German, Spanish, Portuguese, Russian, Thai, Indonesian, Vietnamese, Italian, Malay, Filipino, Arabic. The emotion potions work for all of them — the instruction automatically carries the matching language.

Potions (Dream / Calm / Joy) are enabled: the model officially supports a natural-language `instruction` for emotion and delivery. The three potions map to real language+tone instructions passed through the `instruction` parameter of the synthesis API; leaving them unset keeps the original voice. No color tricks pretending to be emotion.

---

## Public trial (Cloudflare)

Besides running locally, you can deploy the app as a public trial site using the free Cloudflare `workers.dev` subdomain (no custom domain needed): static frontend assets and the Worker API share one origin, Turnstile blocks bots, and KV enforces best-effort limits of one trial per IP and 100 trials per day, with a 100-character story limit and WAV only. See `cloudflare/README.md`.

Note: the public trial cannot strictly identify people; stories and reference audio pass through your Alibaba Cloud account, and you pay for the usage.

## HTTP API

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/health` | Backend, cloud voice service, and FFmpeg status |
| POST | `/api/voices` | Upload reference audio and enroll the cloud voice (multipart `file`) |
| DELETE | `/api/voices/{voice_id}` | Delete the local record and best-effort delete the cloud voice |
| POST | `/api/story/extract` | Import TXT / Markdown / Word / PDF |
| POST | `/api/brew` | Create a generation job |
| GET | `/api/jobs/{job_id}` | Query real per-chunk progress |
| GET | `/api/audio/{audio_id}` | Audio metadata |
| GET | `/api/audio/{audio_id}/file?format=wav\|mp3` | Play |
| GET | `/api/audio/{audio_id}/download?format=wav\|mp3` | Download |
| DELETE | `/api/audio/{audio_id}` | Delete generated audio |

`POST /api/brew`:

```json
{"story":"Once upon a time, in a quiet forest...","voice_id":"voice_xxxxxxxxxxxx","language":"en","potion":null}
```

Job status is `queued` / `processing` / `completed` / `failed`; stages are `loading_model` / `preparing_voice` / `synthesizing` / `merging_audio` / `exporting`.

---

## Test script

```powershell
# Configuration check only — costs nothing
backend\.venv\Scripts\python.exe scripts\test_tts.py

# Real call (uploads audio and incurs charges)
backend\.venv\Scripts\python.exe scripts\test_tts.py --run --audio "reference.wav"
```

The real test enrolls a cloud voice and synthesizes one short sentence, writing a WAV to `data/temp/api_smoke/` and reporting generation time, audio duration, and RTF. Note that every `--run` creates a new cloud voice.

---

## Privacy and cost

- The frontend and backend only listen on localhost; however, synthesis requests go to Alibaba Cloud, so the reference audio and story text do leave your machine.
- No telemetry, and the API key is never written into code or logs.
- File size, format, and duration are validated, file IDs are random, and path traversal is rejected.
- Deleting a voice also attempts to delete the cloud voice; the local files are removed even if the network call fails.
- Voice cloning and synthesis are billed by Alibaba Cloud — watch your usage and quota yourself.

---

## Troubleshooting

| Symptom | Fix |
|---|---|
| The header says "Voice service not configured" | Check `DASHSCOPE_API_KEY` in `backend/.env` and restart the backend. |
| Voice upload fails with 502 | Read the returned message; usual causes are enrollment failure, exhausted quota, or an invalid key. |
| Enrollment times out | Cloud voice processing can be slow — retry later, and avoid creating many voices in a short window. |
| Synthesis fails | Make sure `VOCALIX_TTS_MODEL` matches the model the voice was created with; use `language=zh` for Chinese stories. |
| No MP3 button | FFmpeg is not on `PATH`; WAV export still works. |
| The export seems to do nothing | The file lands in your browser's download bar; the UI shows a note after you click. |

---

## Current scope

Implemented: cloud voice cloning, Chinese and English stories, file import, real chunk progress, play/pause/scrub, WAV/MP3 export, local file management, one-click scripts.

Not implemented (does not block the core flow): microphone recording, amplitude-reactive crystal, localized UI.

Explicitly out of scope: accounts and login, community, recipe marketplace, local model training, public deployment beyond the Cloudflare trial.
