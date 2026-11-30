# Vocalix

**Combine. Stir. Transform.**

Story Scroll + Voice Essence → Voice Crystal.

**中文 | [English](README.en.md)**

Vocalix 是本地运行的单页 Web 应用：输入故事、上传一段授权参考声音，生成用该音色朗读的音频，并在浏览器里播放、导出。前端和后端都跑在你自己的电脑上，**但语音克隆与合成现在由阿里云百炼（DashScope）完成**。

> ⚠️ 与早期本地版本不同：参考音频会上传到阿里云，声音复刻与合成按调用计费。请只使用你本人或已明确授权的声音，并注意费用。

---

## 工作方式

```
浏览器 (React + Vite)
        │  /api/*
        ▼
FastAPI (127.0.0.1:8000)
        │  DashScope SDK：注册音色 / 轮询状态 / 流式合成
        ▼
阿里云百炼 qwen-audio-3.1-tts-plus
        │  MP3 → FFmpeg → 24kHz WAV
        ▼
data/outputs/<audio_id>/story.wav
```

参考音频用 Base64 Data URI 直接传给音色注册接口，**不需要公网 URL 或 OSS**。注册是异步的：上传后后端轮询到 `OK` 才保存音色 ID；同一段参考声音只注册一次，后续生成复用该音色 ID。

---

## 环境要求

| 组件 | 要求 |
|---|---|
| OS | Windows 11 |
| Python | 3.11+（本机 3.12.10） |
| Node.js | 20+（本机 24.21） |
| FFmpeg | 加入 PATH（用于格式转换与 MP3 导出） |
| 阿里云百炼 | 开通服务、有可用的 API Key，模型 `qwen-audio-3.1-tts-plus`（华北 2 北京地域有 1 万字符新人免费额度，90 天） |

不再需要 ComfyUI、本地 GPU、本地 TTS 模型权重或 3GB 模型下载。

---

## 配置

在 `backend/.env` 写入（可参考 `backend/.env.example`）：

```dotenv
DASHSCOPE_API_KEY=sk-你的Key
DASHSCOPE_WORKSPACE=llm-ebavhzmnq3ak0qxo
DASHSCOPE_REGION=cn-beijing
```

`backend/.env` 已被 Git 忽略，密钥不会进入仓库。也可直接设置系统环境变量。默认模型为 `qwen-audio-3.1-tts-plus`（1.4 元/万字符，北京地域新用户有 1 万字符免费额度，90 天）；可用 `VOCALIX_TTS_MODEL` 覆盖。复刻音色与模型绑定：改模型后应用会自动重新注册音色（会产生一次免费/计费注册）。

1 万字符约等于 33 个 300 字故事；音色注册本身免费。免费额度以控制台显示为准，建议开启「用完即停」。

零费用检查配置：

```powershell
backend\.venv\Scripts\python.exe scripts\test_tts.py
```

---

## 安装与启动

```powershell
powershell -ExecutionPolicy Bypass -File scripts\setup.ps1

# 确认 backend/.env 已写好 DASHSCOPE_API_KEY

powershell -ExecutionPolicy Bypass -File scripts\start.ps1
```

手动启动：

```powershell
# 终端 A
cd backend
.\.venv\Scripts\python.exe -m uvicorn app.main:app --host 127.0.0.1 --port 8000

# 终端 B
cd frontend
npm run dev
```

打开 <http://localhost:5173>。开发模式下 `/api` 由 Vite 代理到 `127.0.0.1:8000`。

---

## 使用

1. **Story Scroll** — 输入/粘贴，或导入 `.txt` / `.md` / `.docx` / `.pdf`。原文不改写；硬上限 500 字，建议 300 字以内。可在弹窗里手动选择朗读语言（17 种）；选「自动检测」时，中日韩/西里尔/阿拉伯/泰文可识别，拉丁字母统一按英文处理，其它欧洲语言请手动选。
2. **Voice Essence** — 上传 6–30 秒清晰人声（建议 10–20 秒），勾选授权确认。上传时会注册云端音色，需要等待几十秒到几分钟。
3. 把两样素材拖进坩埚，或点左侧的「故事入锅 / 声音入锅」。
4. 点 **Begin Alchemy**。界面显示真实阶段与分段进度。
5. 完成后晶体出现，可播放、拖动进度、导出 WAV；FFmpeg 可用时还有 MP3。

分段目标：中文 160 字 / 英文 200 字，段间 250ms 静音，同一任务使用固定 seed。进度来自已完成的真实段数，不是定时器。

支持语言（与阿里云一致）：中文、English、日本語、한국어、Français、Deutsch、Español、Português、Русский、ไทย、Bahasa Indonesia、Tiếng Việt、Italiano、Bahasa Melayu、Filipino、العربية。情感药水对这些语言都可用，指令会自动带上对应语种。

Potions（Dream / Calm / Joy）已启用：当前模型官方支持自然语言 `instruction` 控制情感与语气，三种药水对应真实的语种+语气指令，通过合成接口的 `instruction` 参数生效；不选择则保持原声。不再靠改颜色假装情绪。

---

## 公开试用版（Cloudflare）

除了本机运行，还可以把应用部署成公开试用站点：使用 Cloudflare 免费层自带的 `workers.dev` 子域名（无需自有域名），前端静态资源 + Worker API 同域，Turnstile 防机器人，KV 记录「每 IP 一次」和「每日 100 次」的尽力而为限制，故事上限 100 字，只提供 WAV。详见 `cloudflare/README.md`。

注意：公开试用版不严格按人识别身份；故事和参考音频会经过你的阿里云账号，费用也由你承担。

## HTTP API

| Method | Endpoint | 用途 |
|---|---|---|
| GET | `/api/health` | 后端、云端声音服务、FFmpeg 状态 |
| POST | `/api/voices` | 上传参考音频并注册云端音色（multipart `file`） |
| DELETE | `/api/voices/{voice_id}` | 删除本地记录并尽力删除云端音色 |
| POST | `/api/story/extract` | 导入 TXT / Markdown / Word / PDF |
| POST | `/api/brew` | 创建生成任务 |
| GET | `/api/jobs/{job_id}` | 查询真实分段进度 |
| GET | `/api/audio/{audio_id}` | 音频元数据 |
| GET | `/api/audio/{audio_id}/file?format=wav\|mp3` | 播放 |
| GET | `/api/audio/{audio_id}/download?format=wav\|mp3` | 下载 |
| DELETE | `/api/audio/{audio_id}` | 删除生成音频 |

`POST /api/brew`：

```json
{"story":"从前，在一片安静的森林里……","voice_id":"voice_xxxxxxxxxxxx","language":"zh","potion":null}
```

任务状态 `queued` / `processing` / `completed` / `failed`；阶段 `loading_model` / `preparing_voice` / `synthesizing` / `merging_audio` / `exporting`。

---

## 测试脚本

```powershell
# 只检查配置，不产生费用
backend\.venv\Scripts\python.exe scripts\test_tts.py

# 真实调用（会上传音频并计费）
backend\.venv\Scripts\python.exe scripts\test_tts.py --run --audio "参考声音.wav"
```

真实测试会注册一个云端音色并合成一句短中文，输出 WAV 到 `data/temp/api_smoke/`，并报告生成耗时、音频时长与 RTF。注意：每次 `--run` 都会新建一个云端音色。

---

## 隐私与费用

- 前后端只监听本机；但合成请求会发往阿里云，参考音频和故事文本都会离开本机。
- 不添加遥测，不把密钥写入代码或日志。
- 文件大小/格式/时长均校验，文件 ID 随机，路径穿越被拒绝。
- 删除声音时会同时尝试删除云端音色；网络失败时本地文件仍会删除。
- 声音复刻和合成按阿里云计费，请自行关注用量与配额。

---

## 故障排查

| 现象 | 处理 |
|---|---|
| 顶部显示「声音服务未配置」 | 检查 `backend/.env` 的 `DASHSCOPE_API_KEY`，重启后端。 |
| 上传声音失败 502 | 查看返回信息；常见原因是音色注册失败、配额用尽或 Key 无效。 |
| 注册超时 | 云端音色处理较慢，稍后重试；避免短时间内重复创建大量音色。 |
| 合成失败 | 确认 `VOCALIX_TTS_MODEL` 与创建音色时的模型一致；中文故事用 `language=zh`。 |
| MP3 按钮不显示 | FFmpeg 未加入 PATH；WAV 导出仍可用。 |
| 导出没看到文件 | 下载在浏览器下载栏；界面点击后会给出提示。 |

---

## 当前范围

已实现：云端音色克隆、中英文故事、文件导入、真实分段进度、播放/暂停/拖动、WAV/MP3 导出、本地文件管理、一键脚本。

未实现（不影响核心流程）：麦克风录音、晶体振幅响应、多语言界面。

明确不做：注册登录、社区、配方市场、本地模型训练、公网部署。
