# Vocalix · Cloudflare 公开试用版

把前端和 API 一起部署到 Cloudflare Workers：使用免费层自带的 `workers.dev` 子域名，不需要自己的域名，也不需要服务器。后端 Python 不在 Workers 上运行，API 层用 TypeScript 直接调用阿里云百炼的 HTTP 接口。

> 这是「试用版」：不登录、每个 IP 限一次、全局每天 100 次、故事最多 100 字。**不严格按人识别**，共享 IP、换网、清 cookie 都可能绕过。

## 部署前准备

1. 阿里云百炼：开通服务，拿到 `DASHSCOPE_API_KEY`，确认 `qwen-audio-3.1-tts-plus` 可用。
2. Cloudflare 账号（免费层即可），无需自己的域名；部署后得到 `https://vocalix.<你的账号子域>.workers.dev`。
3. Turnstile **先不用创建**：它要求至少一个 hostname，而这个 hostname 只能等 Worker 部署后才知道。按下面顺序做即可。

## 部署步骤

```powershell
# 1. 构建前端（Worker 会直接托管 dist）
cd frontend
npm run build

# 2. 安装 Worker 依赖
cd ..\cloudflare
npm install
# 若 npm 提示 esbuild / workerd 的 install script 未批准，按提示执行：
# npm install-scripts approve esbuild workerd

# 3. 登录 Cloudflare
npx wrangler login

# 4. 创建 KV 命名空间，把输出的 id 填进 wrangler.toml 的 [[kv_namespaces]].id
npx wrangler kv namespace create TRIAL_KV

# 5. 先只设置阿里云密钥（此时不要设 TURNSTILE_SECRET）
npx wrangler secret put DASHSCOPE_API_KEY

# 6. 确认 wrangler.toml 里的 workspace / region / 模型与你的阿里云账号一致
#    默认：llm-ebavhzmnq3ak0qxo / cn-beijing / qwen-audio-3.1-tts-plus

# 7. 首次部署（wrangler.toml 里 workers_dev = true，免费子域名自动启用）
npx wrangler deploy
```

终端会打印访问地址，形如：

```text
https://vocalix.<你的账号子域>.workers.dev
```

不需要绑定自定义域名、不需要改 DNS。Worker 在 `TURNSTILE_SECRET` 未设置时会**跳过**人机校验，所以首次部署可以直接用。

## 然后创建 Turnstile 并启用

1. Cloudflare 控制台 → Turnstile → 添加 widget。
2. 模式选 **Invisible** 或 **Managed**；区域按你的用户选择（中国大陆以外选 Rest of World）。
3. 到 **Hostname Management** 里直接输入上一步拿到的完整地址：`vocalix.<你的账号子域>.workers.dev`（不用自己域名也可以这样填），至少 1 个 hostname 才能创建。
4. 复制 sitekey 和 secret key。
5. 在 `cloudflare/wrangler.toml` 的 `[vars]` 里增加：`TURNSTILE_SITE_KEY = "你的sitekey"`。
6. 设置密钥并重新部署：

```powershell
npx wrangler secret put TURNSTILE_SECRET
npx wrangler deploy
```

> 如果 hostname 填错了，token 校验会失败（页面提示「人机验证失败」）。改 widget 的 hostname 后不需要重新部署，但 sitekey 改了要重新填 vars 并部署。

## 验证

```text
GET https://vocalix.<你的账号子域>.workers.dev/api/health  -> status ok, available true
GET https://vocalix.<你的账号子域>.workers.dev/api/config  -> turnstileSiteKey / trialChars=100 / dailyLimit=100
```

> 账号子域名是**整个 Cloudflare 账号共用**的，不是单个 Worker 的。改它会把你账号里其他项目的 `workers.dev` 地址一起改掉。如果不想影响其他项目，只能改用另一个 Cloudflare 账号，或用自定义域名。

账号子域名在 Cloudflare 控制台 Workers & Pages → Overview 右侧 **Account Details → Your subdomain** 处查看/修改（点 Change）。免费层每天 10 万请求，试用够用。

## 工作原理

- 静态页面：`frontend/dist`，由 Worker 的 assets binding 提供。
- API：
  - `POST /api/voices`：上传参考音频（≤10 MB），原文以 Base64 存在 KV。
  - `POST /api/brew`：校验 Turnstile → 检查 IP + 全局每日额度 → 注册云端音色 → 轮询到就绪 → 非流式合成 WAV → 结果存 KV → 返回已完成的任务。
  - `GET /api/jobs/...`、`/api/audio/...`：保持和本地版相同的形状，前端不用改交互。
- 密钥只在 Worker Secret 中，浏览器永远拿不到。
- 合成后立即尝试删除云端音色，减少音色数量占用。

## 限制与风险（必须知道）

- **「每人一次」无法严格保证**：用 `cf-connecting-ip` 哈希存 KV、TTL 30 天；NAT/公司网络会共用名额，换 IP/清 cookie 可以绕过。Cloudflare 官方也不建议用 IP 当严格身份。
- 全局每日 100 次上限用 KV read+write 实现，是**最终一致**的，并发下可能少量超额。要严格计数需要 Durable Object。
- 故事上限 100 字；不逐段合成，所以**没有真实分段进度**，生成期间只显示忙碌状态。
- Workers 上没有 FFmpeg，**只提供 WAV**，没有 MP3 导出。
- 参考音频和故事会经过你的阿里云账号，必须在页面上对用户说明；本试用版已显示提示文案。
- 免费额度：阿里云新用户 1 万字符（90 天）。按 100 次/天 × 100 字计算，满负荷约 1 万字符/天，用完免费额度后约 1.4 元/天。建议在阿里云设置费用告警。
- Cloudflare Workers 免费版 10 万请求/天、KV 1000 写/天；100 次试用约需数百次 KV 写入，够用。

## 本地开发

本地仍可用原来的 FastAPI + Vite 方式（前端会自动忽略不存在的 `/api/config` 和 Turnstile）：

```powershell
scripts\start.ps1
```
