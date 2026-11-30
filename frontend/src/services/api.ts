/** Typed client for the local Vocalix API. No network calls leave this machine. */

export type ProviderStatus = {
  engine: string;
  provider: string;
  url: string;
  model: string;
  key_configured: boolean;
  available: boolean;
  reason?: string;
};

export type Health = {
  status: string;
  provider: ProviderStatus;
  engine: {
    engine: string;
    provider: string;
    model: string;
    languages: string[];
    voice_cloning: boolean;
    reference_text_required: boolean;
    max_story_chars: number;
    chunk_chars: Record<string, number>;
    network_required: boolean;
    voice_data_leaves_machine: boolean;
    emotion_control: boolean;
    potions: string[];
  };
  model: string;
  ffmpeg: boolean;
  limits: {
    max_story_chars: number;
    soft_story_chars: number;
    min_reference_seconds: number;
    max_reference_seconds: number;
  };
  audio: { sample_rate: number; format: string; mp3: boolean };
};

export type VoiceInfo = {
  voice_id: string;
  name: string;
  duration: number;
  created_at: string;
};

export type JobStatus = "queued" | "processing" | "completed" | "failed";

export type JobInfo = {
  job_id: string;
  status: JobStatus;
  stage: string | null;
  progress: number | null;
  chunks_done: number;
  chunks_total: number;
  audio_id: string | null;
  error: string | null;
  title: string;
  language: string;
  potion: string | null;
  chars: number;
  elapsed: number | null;
  queue_position: number;
};

export type AudioInfo = {
  audio_id: string;
  title: string;
  duration: number;
  language: string;
  chunks: number;
  wav_url: string;
  mp3_url: string | null;
  potion: string | null;
  created_at: string;
};

export type StoryExtract = {
  text: string;
  chars: number;
  format: string;
  truncated: boolean;
};

export type PublicConfig = {
  local?: boolean;
  turnstileSiteKey: string;
  trialChars: number;
  dailyLimit: number;
  mp3: boolean;
};

const BASE = import.meta.env.VITE_API_BASE ?? "";

export class ApiError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = "ApiError";
    this.status = status;
  }
}

const ERROR_TRANSLATIONS: Record<string, string> = {
  "请在 backend/.env 中设置 DASHSCOPE_API_KEY": "Set DASHSCOPE_API_KEY in backend/.env",
  "找不到这个参考声音，请重新上传。": "Reference voice not found. Please upload it again.",
  "找不到这个参考声音": "Reference voice not found",
  "故事文本是空的。": "The story text is empty.",
  "故事文本是空的": "The story text is empty",
  "只支持中文或英文。": "Only Chinese and English are supported.",
  "不支持这种语言。": "Unsupported language.",
  "不支持这种语言": "Unsupported language",
  "不支持这种药水。": "Unsupported potion.",
  "不支持这种药水": "Unsupported potion",
  "生成失败。": "Generation failed.",
  "生成失败": "Generation failed",
  "查询任务失败。": "Could not check the job status.",
  "每个 IP 仅限试用一次（尽力而为，无法严格识别设备）": "Only one trial per IP (best-effort; devices cannot be strictly identified)",
  "今日试用名额已用完，请明天再来": "Today's trial quota is used up. Please try again tomorrow.",
  "请先完成人机验证": "Please complete the human check",
  "人机验证失败，请重试": "Human check failed. Please try again.",
  "阿里云接口失败：": "Alibaba Cloud request failed: ",
  "声音复刻服务没有返回音色 ID": "Voice enrollment did not return a voice ID",
  "声音复刻失败，请更换参考音频": "Voice enrollment failed. Try another reference clip.",
  "声音复刻超时，请稍后重试": "Voice enrollment timed out. Please try again later.",
  "合成服务没有返回音频": "Synthesis returned no audio",
  "下载音频失败（HTTP": "Failed to download audio (HTTP",
  "生成的音频无效": "Generated audio is invalid",
  "参考声音无效": "Invalid reference voice",
  "故事最多 500 字，请分段生成。": "Stories are limited to 500 characters.",
  "请求格式错误": "Invalid request format",
  "请选择参考音频文件": "Please choose a reference audio file",
  "文件是空的": "The file is empty",
  "参考音频文件过大。": "The reference audio file is too large.",
  "服务端错误": "Server error",
};

/** Backend/worker messages are Chinese; keep the UI English. */
export function englishMessage(message: string): string {
  if (!message) return message;
  let result = message;
  if (ERROR_TRANSLATIONS[result]) result = ERROR_TRANSLATIONS[result];
  else {
    for (const [source, target] of Object.entries(ERROR_TRANSLATIONS)) {
      if (result.startsWith(source)) {
        result = target + result.slice(source.length);
        break;
      }
    }
  }
  result = result.replace(/）/g, ")").replace(/（/g, "(");
  if (/[\u3400-\u9fff]/.test(result)) {
    return "The service returned an error. Check the backend logs for details.";
  }
  return result;
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${BASE}${path}`, {
      ...init,
      cache: init?.cache ?? "no-store",
    });
  } catch {
    throw new ApiError("Could not connect to the local service. Is the backend running?", 0);
  }

  if (!response.ok) {
    let detail = `Request failed (HTTP ${response.status})`;
    try {
      const payload = await response.json();
      if (typeof payload?.detail === "string") detail = payload.detail;
    } catch {
      /* keep the generic message */
    }
    throw new ApiError(englishMessage(detail), response.status);
  }

  if (response.status === 204) return undefined as T;
  return (await response.json()) as T;
}

export const api = {
  base: BASE,

  health: () => request<Health>("/api/health"),

  config: () => request<PublicConfig>("/api/config"),

  uploadVoice: (file: File) => {
    const body = new FormData();
    body.append("file", file);
    return request<VoiceInfo>("/api/voices", { method: "POST", body });
  },

  deleteVoice: (voiceId: string) =>
    request<void>(`/api/voices/${voiceId}`, { method: "DELETE" }),

  extractStory: (file: File) => {
    const body = new FormData();
    body.append("file", file);
    return request<StoryExtract>("/api/story/extract", { method: "POST", body });
  },

  brew: (
    story: string,
    voiceId: string,
    language?: string,
    potion?: string | null,
    turnstileToken?: string,
  ) =>
    request<JobInfo>("/api/brew", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        story,
        voice_id: voiceId,
        language: language ?? null,
        potion: potion ?? null,
        turnstile_token: turnstileToken ?? null,
      }),
    }),

  job: (jobId: string) => request<JobInfo>(`/api/jobs/${jobId}`),

  audio: (audioId: string) => request<AudioInfo>(`/api/audio/${audioId}`),

  fileUrl: (path: string) => `${BASE}${path}`,

  downloadUrl: (audioId: string, format: "wav" | "mp3") =>
    `${BASE}/api/audio/${audioId}/download?format=${format}`,
};
