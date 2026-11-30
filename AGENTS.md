# Vocalix —  AI 有声故事工坊开发指引

## 1. 项目定义

- 产品：本地运行的单页 Web App；故事与生成音频留在本机，但参考声音会上传到阿里云做声音复刻（用户已确认接受）。
- 目标：故事文本 + 授权参考声音 → 使用参考声音音色朗读故事的音频。
- Slogan：Combine. Stir. Transform.
- 核心公式：Story Scroll + Voice Essence → Voice Crystal（Potion 暂不可用）。
- 不做通用 AI 平台或完整炼金游戏。保持小范围、精致视觉、真实功能。

## 2. 开发环境

目标设备：铭凡 X1 Pro-470，Windows 11，64GB DDR5，1TB SSD（已核实：Ryzen AI 9 HX 470 / Radeon 890M）。Python 3.12.10、Node 24.21、FFmpeg 9.0.2。

**技术选型已变更（用户确认）**：放弃本地 ComfyUI + Chatterbox 推理，改用阿里云百炼 DashScope 的 `qwen-audio-3.1-tts-plus`（北京地域新用户有 1 万字符免费额度）。参考声音以 Base64 Data URI 上传，合成走云端流式接口；会产生费用，且音频与文本离开本机。不再依赖 ComfyUI、本地 GPU 或本地模型权重。Linux/WSL/CUDA 均不需要。

开始前检查 Python、Node.js、硬件、磁盘及运行环境。

## 3. 技术栈

- 前端：React 19、TypeScript、Vite 8、CSS Variables、SVG、HTML5 Drag & Drop、Web Audio API、MediaRecorder API（录音为 Phase 4）。动效用原生 CSS。
- 后端：Python 3.12、FastAPI、Uvicorn、dashscope SDK（声音复刻 + 流式合成）、python-dotenv、SoundFile、NumPy、FFmpeg、pypdf、python-docx。
- 引擎：`dashscope_qwen_audio.py`，实现 `TTSEngine` 接口；不再依赖 ComfyUI 或 PyTorch。
- 公开试用版：Cloudflare Workers + Workers KV + Turnstile，API Key 存 Secret，直接调用阿里云 HTTP 接口；不登录，每 IP 一次（尽力而为），每日 100 次，100 字上限。
- 密钥：`backend/.env` 的 `DASHSCOPE_API_KEY`，已被 Git 忽略；日志不输出密钥、故事或音频内容。
- 存储：本地文件系统与 JSON 元数据。不引入数据库、Redis、Docker 或认证系统；合成服务为外部 API，但不在本机部署云组件。

## 4. AI 模型选型

已由用户指定：**阿里云百炼 DashScope `qwen-audio-3.1-tts-plus`**（因 cosyvoice-v3.5-flash 无可用免费额度而切换）。官方计费页：北京地域 1.4 元/万字符，新用户免费额度 1 万字符、90 天；音色注册免费。

- SDK：`dashscope>=2.1.1`，使用新版 `dashscope.Client(workspace, region)`。
- 专用域名：HTTP `https://llm-ebavhzmnq3ak0qxo.cn-beijing.maas.aliyuncs.com/api/v1`，WS `wss://.../api-ws/v1/inference`。
- 声音复刻：`client.audio.voices.create(target_model, prefix, audio=<Data URI>, language_hints=["zh"], max_prompt_audio_length=10)`；轮询 `voices.get()` 直到 `status == "OK"`。不需要公网 URL 或 OSS。
- 合成：`client.audio.tts.synthesize(text, model, voice=<voice_id>, format="mp3", sample_rate=22050)`，返回 MP3 字节，再用 FFmpeg 转 24kHz 单声道 WAV。
- 音色 ID 保存在 `data/voices/<id>/meta.json`，同一参考声音只注册一次；删除声音时尽力调用 `voices.delete()`。
- 计费与隐私：按调用付费；参考音频与故事文本会上传阿里云。用户已明确确认接受。

旧方案（ComfyUI + Chatterbox）和 Qwen3-TTS 均已弃用。此前 Chatterbox 的 `exaggeration` 只是强度旋钮，听不出具体情绪；改用 qwen-audio-3.1-tts-plus 后，官方支持 `instruction` 情感指令，药水已启用。

## 5. 模型验证优先

`scripts/test_tts.py` 默认只检查配置（不联网、不计费）：打印引擎、模型、域名、Key 是否配置和能力列表。加 `--run --audio <文件>` 才会真实注册云端音色并合成一句短中文，输出 WAV 到 `data/temp/api_smoke/`，报告生成耗时、音频时长与 RTF。不得编造性能数据。

真实 API 调用尚未执行（用户要求先只写代码）。此前本地 Chatterbox 的实测数据（RTF 3.09–7.00）只作历史参考，不再代表当前架构。切换引擎后必须由用户自行跑 `--run` 验证音色相似度与段间连贯性，不得仅凭波形宣称效果。

## 6. UI 设计规范

以 `references/ui-reference.png` 为主要设计参考（由用户提供）。保持扁平矢量、轻魔幻、深紫背景、淡金标题、柔和光晕及三栏布局。不要改成写实工坊、3D 游戏或普通后台。

桌面优先，初始设计尺寸 1440 × 900。顶部品牌栏，左侧 Ingredients，中间 The Alchemy Lab，右侧 Potions 和 Crystal。保留留白。移除 My Recipes、Collection、头像及 Add Material 等非必要入口。

| Token | HEX |
|---|---|
| Background | #171622 |
| Header | #1C1A28 |
| Panel | #211E2F |
| Card | #30283E |
| Border | #51465E |
| Gold | #C6B083 |
| Primary Text | #EDE4F5 |
| Secondary Text | #B3A8C6 |
| Magic Green | #82E6B9 |
| Crystal Purple | #B186FA |
| Dream | #B998FA |
| Calm | #8CBEFA |
| Joy | #EFB492 |

Logo 与标题使用 Serif，正文使用 Sans-serif，中文使用系统字体回退；不依赖外部 CDN。

## 7. 左侧素材区域

### Story Scroll

金色卷轴 SVG。点击打开文本编辑弹窗，支持输入、粘贴、编辑、字符计数、当前会话保存及拖入坩埚。状态 Empty / Ready / Added。保持故事原文，不自动改写。

### Voice Essence

蓝紫药水瓶 SVG。支持 WAV / MP3 / M4A / FLAC 上传（浏览器录音放 Phase 4）、试听、删除、替换、确认声音授权。准备后可拖入坩埚。参考音频实测下限 6 秒，建议 10–20 秒，上限 30 秒；后端校验及用 FFmpeg 转为 24kHz 单声道 WAV。当前模型不需要参考文本，不提供该输入框。

## 8. 中央坩埚

SVG 绘制主体、把手、液面、搅拌棒、魔法符号、气泡、阴影和光晕。不使用 Three.js 或游戏引擎。

| 状态 | 表现 |
|---|---|
| Empty | 暗液面、微弱光晕 |
| Partial | 一种素材、少量气泡 |
| Ready | 两种素材齐全、绿色发光 |
| Brewing | 搅拌、气泡增加 |
| Crystallizing | 粒子聚集、晶体浮现 |
| Completed | 晶体移至右侧 |
| Error | 光芒减弱、明确错误 |

Begin Alchemy 仅在两种素材准备且加入后启用。点击后校验素材、启动真实任务、播放搅拌动画、更新真实状态，成功后结晶。禁止固定计时器伪造完成或进度百分比。拖拽之外提供点击加入与移除的替代操作。

## 9. 药水区域

保留 Dream（紫）、Calm（蓝）、Joy（橙）三瓶，可单选、再点取消。qwen-audio-3.1-tts-plus 官方支持自然语言 `instruction` 控制情感、语气和语速，也支持文本内 `[excited]` 等情感标签；本项目用 `instruction` 传递「目标语种 + 对应语气」，语种随故事选择（17 种），不改写故事文本、不靠颜色冒充。禁用状态只在生成中。

## 10. 晶体区域

未生成：低亮度轮廓、Your story awaits、禁用播放。

生成后：紫色发光多面体晶体、故事名称、音频时长、播放/暂停、进度调整、WAV 导出；FFmpeg 可用时提供 MP3 导出。

体验优化：Web Audio API 读取真实振幅驱动晶体亮度与缩放，暂停恢复缓慢漂浮。

## 11. 动画规范

Idle 气泡缓慢上升；Drag Over 边缘高亮；Add Story 卷轴落入液面；Add Voice 瓶子倾斜、液滴流入；选中 Emotion 药水时小瓶倾倒、彩色液流滴入坩埚，液面与光晕变成对应颜色；Brewing 搅拌棒大幅循环搅动、气泡向外上升并在液面扩散涟漪；Crystal Reveal 晶体升起；Audio Playing 晶体随声音脉动。

使用 SVG、CSS；支持 prefers-reduced-motion。

## 12. 后端 API

FastAPI 默认 `127.0.0.1:8000`，Vite `localhost:5173`。

| Method | Endpoint | Purpose |
|---|---|---|
| GET | /api/health | 后端、云端声音服务、FFmpeg 状态 |
| POST | /api/voices | 上传参考音频并注册云端音色（multipart `file`，6–30 秒） |
| DELETE | /api/voices/{voice_id} | 删除本地记录并尽力删除云端音色 |
| POST | /api/story/extract | 导入 TXT / Markdown / Word / PDF 文本 |
| POST | /api/brew | 创建生成任务 |
| GET | /api/jobs/{job_id} | 查询任务与真实分段进度 |
| GET | /api/audio/{audio_id} | 音频元数据 |
| GET | /api/audio/{audio_id}/file?format=wav\|mp3 | 播放音频 |
| GET | /api/audio/{audio_id}/download?format=wav\|mp3 | 下载音频 |
| DELETE | /api/audio/{audio_id} | 删除生成音频 |

请求示例（当前引擎不需要 `reference_text`）：

```json
{"story":"从前，在一片安静的森林里……","voice_id":"voice_8cc40913ced6","language":"zh","potion":null}
```

状态示例（真实分段进度）：

```json
{"job_id":"job_001","status":"processing","stage":"synthesizing","progress":50,"chunks_done":1,"chunks_total":2,"audio_id":null,"error":null}
```

语言参数支持 17 种（`zh/en/ja/ko/fr/de/es/pt/ru/th/id/vi/it/ms/fil/ar`），作为 `language_hints` 传给云服务；省略时按字符自动检测，拉丁字母默认英文，界面可手动指定。硬上限 500 字，UI 建议 300 字以内。状态 queued / processing / completed / failed。阶段 loading_model / preparing_voice / synthesizing / merging_audio / exporting。单任务队列在独立工作线程运行，不阻塞事件循环；音色 ID 复用，不重复注册。前端轮询即可，不引入 WebSocket 或复杂队列。

## 13. 长故事处理

硬上限 500 字。按句子和子句拆分（不在词中截断），每段目标中文 160 字 / 英文 200 字，以控制单次合成时长并获得真实分段进度；过短的尾段并入前一段。同一任务使用固定 seed，段间插入 250ms 静音。只有已完成的段数能换算进度，禁止定时器百分比。失败提供明确错误，临时目录在任务结束后清理。

## 14. 项目目录

```text
vocalix/
├── AGENTS.md
├── README.md
├── .gitignore
├── references/ui-reference.png
├── frontend/
│   ├── package.json
│   ├── vite.config.ts
│   └── src/ (components/, services/api.ts, styles/, App.tsx, main.tsx)
├── backend/
│   ├── requirements.txt
│   ├── .env.example
│   └── app/
│       ├── main.py
│       ├── config.py
│       ├── schemas.py
│       ├── routes/ (health, voices, story, brew, audio)
│       └── services/ (tts_engine, dashscope_qwen_audio, chunker, audio_processor, storage, document_reader, job_manager)
├── scripts/ (setup.ps1, start.ps1, test_tts.py)
├── cloudflare/ (Worker API + wrangler.toml + README；公开试用版)
└── data/ (voices/, outputs/, temp/)  # git 忽略
```

无本地模型权重。密钥在 `backend/.env`（已被 Git 忽略）。不创建无用空模块；用户声音、输出、临时文件不得提交 Git。

## 15. 模型接口抽象

独立 TTS Engine：`load_model()`、`prepare_voice()`、`synthesize()`、`capabilities()`、`unload_model()`。前端与业务逻辑不依赖模型内部接口。目前只有一个真实适配器 `dashscope_qwen_audio.py`，方便未来替换。

## 16. 隐私与安全

- 仅监听 localhost，不开放公网，不添加遥测；但合成请求会发往阿里云，参考音频与故事文本离开本机（用户已确认接受）。
- 使用本人或明确授权的声音；按调用计费，注意用量。
- 校验上传大小、格式、内容，随机文件 ID，防止路径穿越，不执行上传文件。
- 日志不输出完整故事、参考音频内容或 API Key。
- 提供删除参考声音（同时尽力删除云端音色）和生成音频的方式。
- 不关闭 Windows 安全设置，不自动安装驱动或修改 BIOS。

## 17. 开发阶段

### Phase 0 — 环境与引擎验证 ✅（历史）

- [x] 检查环境，创建 venv，跑通本地 ComfyUI + Chatterbox 并生成真实 WAV（RTF 3.09–7.00）。
- [x] 用户后来决定改用阿里云 API；已安装 dashscope SDK，实现新版 `Client` 适配器。
- [x] 零费用配置检查：`scripts/test_tts.py` 通过（Key 未配置时给出明确原因）。
- [ ] 真实 API 调用（用户要求先只写代码）：由用户配置 `backend/.env` 后自行运行 `--run` 验证。

### Phase 1 — 静态 UI ✅

- [x] 三栏布局、配色、字体、间距。
- [x] SVG 坩埚、卷轴、声音精华、三种药水、晶体。
- [x] 故事输入/文件导入和声音上传弹窗。

### Phase 2 — 交互原型 ✅

- [x] 拖拽、点击加入/移除、状态管理。
- [x] 气泡、搅拌、结晶动画。
- [x] 音频播放器（播放/暂停、进度、时间）。

没有使用 Demo Mode 假音频：演示即真实模型输出。

### Phase 3 — 云服务集成 ✅（代码完成，待真实调用验证）

- [x] FastAPI、声音上传预处理、DashScope/Qwen-Audio-TTS 适配器（Base64 Data URI 注册音色、轮询状态、流式合成）。
- [x] 单任务队列管理及真实分段进度查询；音色 ID 复用，不重复注册。
- [x] 音频播放、WAV 导出、MP3 导出（FFmpeg 可用时）、错误处理。
- [x] TXT / Markdown / Word / PDF 故事导入。
- [x] 后端重启后 `/api/health` 正确报告「声音服务未配置」及原因。

### Phase 4 — 体验优化（未完成，不作为 MVP 必要条件）

- [ ] 麦克风录音、晶体随真实振幅脉动。
- [ ] 更多本地文件管理（列表/重命名）。
- [x] 情绪药水（基于 qwen-audio `instruction` 的真实语气控制，已接入 UI 与后端）。

长故事分段与一键启动脚本已完成。

## 18. MVP 验收标准

- [x] Windows 11 本地运行前后端，需要阿里云 API Key 与网络（不再支持离线生成）。
- [x] 支持中英文短故事及参考声音上传（含 TXT/Word/PDF 导入）。
- [ ] 真实云端音色克隆效果：待用户配置 Key 后跑 `--run` 并人工试听。
- [x] 两种素材可拖入坩埚，持续冒泡，生成时搅拌。
- [x] 成功后出现晶体，可播放、暂停、下载（本地 Chatterbox 版本已验证；API 版本待验证）。
- [x] 失败显示明确错误；临时目录在任务结束后清理，音色 ID 复用。
- [x] UI 与参考截图一致（三栏、配色、SVG 元素）。
- [x] 提供可复现安装和启动说明（README + setup/start.ps1 + .env.example）。

## 19. 明确不做

注册登录、云数据库、订阅、社区、配方市场、多模态生成、自动创作故事、等级、成就、复杂 3D、原生移动 App、模型训练微调。不要主动扩大范围。

例外（用户明确要求）：Cloudflare 公开试用版。不登录、每 IP 一次（尽力而为）、全局每日 100 次、故事 100 字，仅 WAV；见 `cloudflare/README.md`。它不改变本地版架构，仍保留本机模式。

## 20. Code Agent 工作要求

1. 阅读 AGENTS.md 与参考截图，检查目录和实际环境。
2. 阅读模型官方文档，制定简短计划。
3. 按 Phase 0 至 Phase 3 顺序实施，每阶段运行测试并记录真实结果、报错和解决方案。
4. 优先简单、稳定、可维护的实现；不将模拟描述为真实功能。
5. 不擅自接入付费服务、改变 UI 风格或扩大范围。
6. 兼容性问题先定位，不盲目升级依赖。
7. README 包含安装、启动、模型下载及故障排查说明，提供 PowerShell 一键启动脚本。
8. 未经确认不执行破坏性操作、系统级修改、额外付费或重大技术选型变更。

最终交付：用户在 Windows 11 启动本地应用，打开浏览器，输入故事、上传声音、投入坩埚、点击 Begin Alchemy，获得可以播放和导出真实故事音频的魔法晶体。

**Small scope. Beautiful interaction. Real functionality.**
