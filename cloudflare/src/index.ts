/**
 * Vocalix edge API — Cloudflare Worker.
 *
 * The Python backend cannot run on Workers, so this implements the same
 * browser-facing API with `fetch` against Alibaba Cloud's HTTP endpoints:
 * voice enrollment, status polling and non-streaming WAV synthesis.
 *
 * The API key stays in a Worker Secret. Trial quota is best-effort: one trial
 * per hashed client IP (30 days) plus a global daily cap, protected by an
 * invisible Turnstile widget. Without login this cannot strictly identify a
 * person — shared NAT or VPN/cookie changes can bypass it.
 */

interface Env {
  ASSETS: Fetcher;
  TRIAL_KV: KVNamespace;
  DASHSCOPE_API_KEY: string;
  TURNSTILE_SECRET?: string;
  TURNSTILE_SITE_KEY?: string;
  VOCALIX_WORKSPACE: string;
  VOCALIX_REGION: string;
  VOCALIX_TTS_MODEL: string;
  VOCALIX_VOICE_PREFIX: string;
  TRIAL_CHARS: string;
  DAILY_LIMIT: string;
  TRIAL_TTL_DAYS: string;
}

const LANGUAGE_NAMES: Record<string, string> = {
  zh: "中文", en: "English", ja: "日本語", ko: "한국어", fr: "Français",
  de: "Deutsch", es: "Español", pt: "Português", ru: "Русский", th: "ไทย",
  id: "Indonesia", vi: "Tiếng Việt", it: "Italiano", ms: "Bahasa Melayu",
  fil: "Filipino", ar: "العربية",
};

const POTION_STYLES: Record<string, { zh: string; other: string }> = {
  dream: { zh: "轻柔、梦幻的语气，语速稍慢，声音柔和明亮", other: "a soft, dreamy tone and a slightly slower pace" },
  calm: { zh: "平静、温和的语气，语速稍慢，情绪安稳", other: "a calm, gentle tone and a slightly slower pace" },
  joy: { zh: "开心、轻快的语气，语气明亮有活力", other: "a cheerful, lively tone and a bright voice" },
};

function potionInstruction(potion: string | null | undefined, language: string): string | undefined {
  if (!potion || !POTION_STYLES[potion]) return undefined;
  const style = POTION_STYLES[potion];
  if (language === "zh") return `请用中文，以${style.zh}的方式朗读。`;
  return `Please read in ${LANGUAGE_NAMES[language] ?? language} with ${style.other}.`;
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8" },
  });
}

function fail(message: string, status: number): Response {
  return json({ detail: message }, status);
}

function base(env: Env): string {
  return `https://${env.VOCALIX_WORKSPACE}.${env.VOCALIX_REGION}.maas.aliyuncs.com/api/v1`;
}

function toBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunk = 0x2000;
  for (let i = 0; i < bytes.length; i += chunk) {
    binary += String.fromCharCode(...bytes.subarray(i, i + chunk));
  }
  return btoa(binary);
}

async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

/** Read duration from a PCM WAV header; returns 0 when parsing fails. */
function wavDuration(bytes: Uint8Array): number {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length < 44 || String.fromCharCode(...bytes.subarray(0, 4)) !== "RIFF") return 0;
  let offset = 12;
  let sampleRate = 0;
  let bits = 16;
  let channels = 1;
  let dataSize = 0;
  while (offset + 8 <= bytes.length) {
    const id = String.fromCharCode(...bytes.subarray(offset, offset + 4));
    const size = view.getUint32(offset + 4, true);
    if (id === "fmt ") {
      channels = view.getUint16(offset + 10, true);
      sampleRate = view.getUint32(offset + 12, true);
      bits = view.getUint16(offset + 22, true);
    } else if (id === "data") {
      dataSize = size;
      break;
    }
    offset += 8 + size + (size % 2);
  }
  const rate = sampleRate * channels * (bits / 8);
  return rate > 0 ? Math.round((dataSize / rate) * 100) / 100 : 0;
}

function newId(prefix: string): string {
  return `${prefix}_${crypto.randomUUID().replace(/-/g, "").slice(0, 12)}`;
}

async function dashscope(env: Env, path: string, body: unknown): Promise<any> {
  const response = await fetch(`${base(env)}${path}`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${env.DASHSCOPE_API_KEY}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify(body),
  });
  const payload: any = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = payload?.message || payload?.error?.message || `HTTP ${response.status}`;
    throw new Error(`Alibaba Cloud request failed: ${String(message).slice(0, 200)}`);
  }
  return payload;
}

async function enrollVoice(env: Env, dataUri: string): Promise<string> {
  const created = await dashscope(env, "/services/audio/tts/customization", {
    model: "voice-enrollment",
    input: {
      action: "create_voice",
      target_model: env.VOCALIX_TTS_MODEL,
      prefix: env.VOCALIX_VOICE_PREFIX,
      audio: dataUri,
      language_hints: ["zh"],
    },
  });
  const voiceId = created?.output?.voice_id;
  if (!voiceId) throw new Error("Voice enrollment did not return a voice ID");

  for (let attempt = 0; attempt < 30; attempt++) {
    const query = await dashscope(env, "/services/audio/tts/customization", {
      model: "voice-enrollment",
      input: { action: "query_voice", voice_id: voiceId },
    });
    const status = query?.output?.status;
    if (status === "OK") return voiceId;
    if (status === "UNDEPLOYED" || status === "FAILED") {
      throw new Error("Voice enrollment failed. Try another reference clip.");
    }
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }
  throw new Error("Voice enrollment timed out. Please try again later.");
}

async function verifyTurnstile(request: Request, env: Env, token: unknown, ip: string): Promise<Response | null> {
  if (!env.TURNSTILE_SECRET) return null;
  if (!token || typeof token !== "string") return fail("Please complete the human check", 403);
  const response = await fetch("https://challenges.cloudflare.com/turnstile/v0/siteverify", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ secret: env.TURNSTILE_SECRET, response: token, remoteip: ip }),
  });
  const result: any = await response.json().catch(() => ({}));
  return result.success === true ? null : fail("Human check failed. Please try again.", 403);
}

async function checkTrial(request: Request, env: Env): Promise<Response | null> {
  const ip = request.headers.get("cf-connecting-ip") || "unknown";
  const ipKey = `trial:${await sha256(ip)}`;
  if (await env.TRIAL_KV.get(ipKey)) {
    return fail("Only one trial per IP (best-effort; devices cannot be strictly identified)", 429);
  }
  const today = new Date().toISOString().slice(0, 10);
  const dayKey = `day:${today}`;
  const used = Number((await env.TRIAL_KV.get(dayKey)) || "0");
  const limit = Number(env.DAILY_LIMIT || "100");
  if (used >= limit) return fail("Today's trial quota is used up. Please try again tomorrow.", 429);

  const ttl = Number(env.TRIAL_TTL_DAYS || "30") * 86400;
  await env.TRIAL_KV.put(ipKey, "1", { expirationTtl: ttl });
  await env.TRIAL_KV.put(dayKey, String(used + 1), { expirationTtl: 172800 });
  return null;
}

async function handleApi(request: Request, url: URL, env: Env): Promise<Response> {
  const path = url.pathname;
  const method = request.method;

  if (path === "/api/health" && method === "GET") {
    return json({
      status: "ok",
      provider: {
        engine: "cloudflare-qwen-audio",
        provider: "Alibaba Cloud Model Studio",
        available: Boolean(env.DASHSCOPE_API_KEY),
        reason: env.DASHSCOPE_API_KEY ? "Ready" : "DASHSCOPE_API_KEY is not configured on the server",
        model: env.VOCALIX_TTS_MODEL,
        key_configured: Boolean(env.DASHSCOPE_API_KEY),
      },
      engine: {
        engine: "cloudflare-qwen-audio",
        model: env.VOCALIX_TTS_MODEL,
        languages: Object.keys(LANGUAGE_NAMES),
        voice_cloning: true,
        reference_text_required: false,
        max_story_chars: Number(env.TRIAL_CHARS || "100"),
        chunk_chars: { zh: Number(env.TRIAL_CHARS || "100") },
        network_required: true,
        voice_data_leaves_machine: true,
        emotion_control: true,
        potions: Object.keys(POTION_STYLES),
      },
      model: env.VOCALIX_TTS_MODEL,
      ffmpeg: false,
      limits: {
        max_story_chars: Number(env.TRIAL_CHARS || "100"),
        soft_story_chars: Number(env.TRIAL_CHARS || "100"),
        min_reference_seconds: 6,
        max_reference_seconds: 30,
      },
      audio: { sample_rate: 24000, format: "wav", mp3: false },
    });
  }

  if (path === "/api/config" && method === "GET") {
    return json({
      turnstileSiteKey: env.TURNSTILE_SITE_KEY || "",
      trialChars: Number(env.TRIAL_CHARS || "100"),
      dailyLimit: Number(env.DAILY_LIMIT || "100"),
      mp3: false,
    });
  }

  if (path === "/api/voices" && method === "POST") {
    const form = await request.formData().catch(() => null);
    const file = form?.get("file");
    if (!(file instanceof File)) return fail("Please choose a reference audio file", 400);
    if (file.size === 0) return fail("The file is empty", 400);
    if (file.size > 10 * 1024 * 1024) return fail("Reference audio must be 10 MB or smaller", 400);

    const bytes = new Uint8Array(await file.arrayBuffer());
    const id = newId("voice");
    const duration = file.name.toLowerCase().endsWith(".wav") ? wavDuration(bytes) : 0;
    const name = file.name || "voice.wav";
    const lower = name.toLowerCase();
    const mime = lower.endsWith(".wav") ? "audio/wav"
      : lower.endsWith(".m4a") ? "audio/mp4"
        : "audio/mpeg";
    const meta = {
      id, name, duration, mime,
      created_at: new Date().toISOString(),
      provider_voice_id: null as string | null,
    };
    await env.TRIAL_KV.put(`voice:${id}`, JSON.stringify(meta));
    await env.TRIAL_KV.put(`voice:${id}:ref`, toBase64(bytes));
    return json(meta, 201);
  }

  const voiceMatch = path.match(/^\/api\/voices\/(voice_[a-f0-9]{12})$/);
  if (voiceMatch && method === "DELETE") {
    await env.TRIAL_KV.delete(`voice:${voiceMatch[1]}`);
    await env.TRIAL_KV.delete(`voice:${voiceMatch[1]}:ref`);
    return new Response(null, { status: 204 });
  }

  if (path === "/api/brew" && method === "POST") {
    const body: any = await request.json().catch(() => null);
    if (!body) return fail("Invalid request format", 400);

    const ip = request.headers.get("cf-connecting-ip") || "unknown";
    const turnstileError = await verifyTurnstile(
      request, env, body.turnstileToken || body.turnstile_token, ip,
    );
    if (turnstileError) return turnstileError;
    const trialError = await checkTrial(request, env);
    if (trialError) return trialError;

    const story = String(body.story || "").trim();
    const maxChars = Number(env.TRIAL_CHARS || "100");
    if (!story) return fail("The story text is empty", 400);
    if (story.length > maxChars) return fail(`The trial allows up to ${maxChars} characters`, 400);

    const language = body.language || "zh";
    if (!LANGUAGE_NAMES[language]) return fail("Unsupported language", 400);
    if (body.potion && !POTION_STYLES[body.potion]) return fail("Unsupported potion", 400);

    const voiceId = String(body.voice_id || "");
    if (!/^voice_[a-f0-9]{12}$/.test(voiceId)) return fail("Invalid reference voice", 400);
    const voiceMetaRaw = await env.TRIAL_KV.get(`voice:${voiceId}`);
    const voiceRef = await env.TRIAL_KV.get(`voice:${voiceId}:ref`);
    if (!voiceMetaRaw || !voiceRef) return fail("Reference voice not found", 404);

    try {
      const voiceMeta: any = JSON.parse(voiceMetaRaw);
      const mime = voiceMeta.mime || "audio/mpeg";
      const dataUri = `data:${mime};base64,${voiceRef}`;
      const providerVoiceId = await enrollVoice(env, dataUri);

      const synth = await dashscope(env, "/services/audio/tts/SpeechSynthesizer", {
        model: env.VOCALIX_TTS_MODEL,
        input: {
          text: story,
          voice: providerVoiceId,
          format: "wav",
          sample_rate: 24000,
          language_hints: [language],
          ...(potionInstruction(body.potion, language)
            ? { instruction: potionInstruction(body.potion, language) }
            : {}),
        },
      });
      const audioUrl = synth?.output?.audio?.url;
      if (!audioUrl) throw new Error("Synthesis returned no audio");
      const audioResponse = await fetch(audioUrl);
      if (!audioResponse.ok) throw new Error(`Failed to download audio (HTTP ${audioResponse.status})`);
      const wav = new Uint8Array(await audioResponse.arrayBuffer());
      if (wav.length < 44) throw new Error("Generated audio is invalid");

      const audioId = newId("audio");
      const jobId = newId("job");
      const duration = wavDuration(wav);
      const title = story.length > 26 ? `${story.slice(0, 26)}…` : story;

      await env.TRIAL_KV.put(`audio:${audioId}`, toBase64(wav));
      await env.TRIAL_KV.put(`audio:${audioId}:meta`, JSON.stringify({
        id: audioId, title, duration, language, chunks: 1,
        created_at: new Date().toISOString(),
        has_mp3: false, potion: body.potion || null,
      }));
      await env.TRIAL_KV.put(`job:${jobId}`, JSON.stringify({
        job_id: jobId, status: "completed", stage: null, progress: 100,
        chunks_done: 1, chunks_total: 1, audio_id: audioId, error: null,
        title, language, potion: body.potion || null, chars: story.length,
        created_at: new Date().toISOString(), elapsed: null, queue_position: 0,
      }));

      // Best effort: remove the remote voice after the one synthesis.
      void dashscope(env, "/services/audio/tts/customization", {
        model: "voice-enrollment",
        input: { action: "delete_voice", voice_id: providerVoiceId },
      }).catch(() => undefined);

      return json({
        job_id: jobId, status: "completed", stage: null, progress: 100,
        chunks_done: 1, chunks_total: 1, audio_id: audioId, error: null,
        title, language, potion: body.potion || null, chars: story.length,
        elapsed: null, queue_position: 0,
      }, 202);
    } catch (exc) {
      return fail(exc instanceof Error ? exc.message : "Generation failed", 502);
    }
  }

  const jobMatch = path.match(/^\/api\/jobs\/(job_[a-f0-9]{12})$/);
  if (jobMatch && method === "GET") {
    const raw = await env.TRIAL_KV.get(`job:${jobMatch[1]}`);
    return raw ? json(JSON.parse(raw)) : fail("Job not found", 404);
  }

  const audioMatch = path.match(/^\/api\/audio\/(audio_[a-f0-9]{12})(?:\/(file|download))?$/);
  if (audioMatch) {
    const audioId = audioMatch[1];
    const metaRaw = await env.TRIAL_KV.get(`audio:${audioId}:meta`);
    if (!metaRaw) return fail("Audio not found", 404);
    const meta: any = JSON.parse(metaRaw);

    if (method === "DELETE") {
      await env.TRIAL_KV.delete(`audio:${audioId}`);
      await env.TRIAL_KV.delete(`audio:${audioId}:meta`);
      return new Response(null, { status: 204 });
    }
    if (method === "GET" && !audioMatch[2]) {
      return json({
        ...meta,
        wav_url: `/api/audio/${audioId}/file?format=wav`,
        mp3_url: null,
      });
    }
    if (method === "GET" && (audioMatch[2] === "file" || audioMatch[2] === "download")) {
      const raw = await env.TRIAL_KV.get(`audio:${audioId}`);
      if (!raw) return fail("Audio data not found", 404);
      const bytes = Uint8Array.from(atob(raw), (c) => c.charCodeAt(0));
      const name = `${String(meta.title).replace(/[\\/:*?"<>|]/g, "").slice(0, 40) || audioId}.wav`;
      return new Response(bytes, {
        headers: {
          "Content-Type": "audio/wav",
          "Content-Disposition": `${audioMatch[2] === "download" ? "attachment" : "inline"}; filename*=utf-8''${encodeURIComponent(name)}`,
          "Cache-Control": "private, max-age=3600",
        },
      });
    }
  }

  return fail("Endpoint not found", 404);
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);
    if (!url.pathname.startsWith("/api/")) {
      return env.ASSETS.fetch(request);
    }
    try {
      return await handleApi(request, url, env);
    } catch (exc) {
      return fail(exc instanceof Error ? exc.message.slice(0, 200) : "Server error", 500);
    }
  },
} satisfies ExportedHandler<Env>;
