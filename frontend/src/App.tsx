import { useCallback, useEffect, useState } from "react";
import Header from "./components/Header";
import StoryScroll from "./components/StoryScroll";
import VoiceEssence from "./components/VoiceEssence";
import Cauldron from "./components/Cauldron";
import Potions, { type PotionId } from "./components/Potions";
import Crystal from "./components/Crystal";
import { api, ApiError, englishMessage, type AudioInfo, type Health, type JobInfo, type PublicConfig, type VoiceInfo } from "./services/api";
import { useTurnstile } from "./hooks/useTurnstile";
import type { CauldronState, MaterialId } from "./types";
import "./App.css";

const STAGES: Record<string, string> = {
  loading_model: "Waking up the model",
  preparing_voice: "Extracting the voice",
  synthesizing: "Synthesizing",
  merging_audio: "Merging audio",
  exporting: "Exporting files",
};

type Phase = "idle" | "brewing" | "error";

export default function App() {
  const [health, setHealth] = useState<Health | null>(null);
  const [healthError, setHealthError] = useState("");
  const [config, setConfig] = useState<PublicConfig | null>(null);

  const [story, setStory] = useState("");
  const [voice, setVoice] = useState<VoiceInfo | null>(null);
  const [voiceUrl, setVoiceUrl] = useState<string | undefined>();

  const [added, setAdded] = useState<Record<MaterialId, boolean>>({ story: false, voice: false });
  const [dragActive, setDragActive] = useState(false);

  const [storyOpen, setStoryOpen] = useState(false);
  const [voiceOpen, setVoiceOpen] = useState(false);
  const [potion, setPotion] = useState<PotionId | null>(null);
  const [language, setLanguage] = useState("auto");

  const [phase, setPhase] = useState<Phase>("idle");
  const [job, setJob] = useState<JobInfo | null>(null);
  const [audio, setAudio] = useState<AudioInfo | null>(null);
  const [error, setError] = useState("");

  const maxChars = config?.trialChars ?? health?.limits.max_story_chars ?? 500;
  const softChars = config?.trialChars ?? health?.limits.soft_story_chars ?? 300;
  const { getToken } = useTurnstile(config?.turnstileSiteKey);

  // --- health --------------------------------------------------------------
  const refreshHealth = useCallback(async () => {
    try {
      setHealth(await api.health());
      setHealthError("");
    } catch (err) {
      setHealth(null);
      setHealthError(err instanceof Error ? err.message : "Could not connect to the backend");
    }
  }, []);

  useEffect(() => {
    void refreshHealth();
    api.config()
      .then(setConfig)
      .catch(() => setConfig(null));
  }, [refreshHealth]);

  // --- voice ---------------------------------------------------------------
  const handleVoiceChange = (next: VoiceInfo | null, previewUrl?: string) => {
    if (voiceUrl) URL.revokeObjectURL(voiceUrl);
    setVoice(next);
    setVoiceUrl(previewUrl);
    setAdded((current) => ({
      ...current,
      voice: next ? current.voice : false,
    }));
  };

  const handleStoryChange = (next: string) => {
    setStory(next);
    if (!next.trim()) setAdded((current) => ({ ...current, story: false }));
  };

  // --- cauldron ------------------------------------------------------------
  const available = (id: MaterialId) => (id === "story" ? story.trim().length > 0 : voice !== null);
  const addedCount = Number(added.story) + Number(added.voice);
  const bothAdded = added.story && added.voice;
  const providerReady = health?.provider?.available === true;

  const addMaterial = (id: MaterialId) => {
    if (!available(id) || phase === "brewing") return;
    setAdded((current) => ({ ...current, [id]: true }));
  };

  const removeMaterial = (id: MaterialId) => {
    if (phase === "brewing") return;
    setAdded((current) => ({ ...current, [id]: false }));
  };

  const state: CauldronState =
    phase === "brewing"
      ? job?.stage === "merging_audio" || job?.stage === "exporting"
        ? "crystallizing"
        : "brewing"
      : phase === "error"
        ? "error"
        : audio
          ? "completed"
          : bothAdded
            ? "ready"
            : addedCount > 0
              ? "partial"
              : "empty";

  // --- brewing -------------------------------------------------------------
  useEffect(() => {
    if (!job || (job.status !== "queued" && job.status !== "processing")) return;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const next = await api.job(job.job_id);
        if (cancelled) return;
        if (next.status === "completed" && next.audio_id) {
          const info = await api.audio(next.audio_id);
          if (cancelled) return;
          setAudio(info);
          setJob(null);
          setPhase("idle");
          setAdded({ story: false, voice: false });
          return;
        }
        if (next.status === "failed") {
          setError(englishMessage(next.error || "Generation failed."));
          setJob(null);
          setPhase("error");
          return;
        }
        setJob(next);
      } catch (err) {
        if (cancelled) return;
        setError(err instanceof ApiError ? err.message : "Could not check the job status.");
        setJob(null);
        setPhase("error");
      }
    }, 1200);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [job]);

  const startBrew = async () => {
    if (!bothAdded || !voice || phase === "brewing") return;
    setPhase("brewing");
    setError("");
    setAudio(null);
    try {
      const token = await getToken();
      const created = await api.brew(
        story,
        voice.voice_id,
        language === "auto" ? undefined : language,
        potion,
        token,
      );
      setJob(created);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not start generation.");
      setPhase("error");
    }
  };

  // --- status text ---------------------------------------------------------
  let statusText = "Add a story and a voice to begin";
  if (state === "partial") statusText = "One ingredient remains";
  if (state === "ready") statusText = "Two ingredients · ready to brew";
  if (state === "brewing") {
    statusText = job?.stage ? STAGES[job.stage] ?? "Brewing…" : "Brewing…";
    if (job?.stage === "synthesizing" && job.chunks_total > 1) {
      statusText = `Synthesizing chunk ${Math.min(job.chunks_done + 1, job.chunks_total)}/${job.chunks_total}`;
    }
  }
  if (state === "crystallizing") statusText = "The crystal is forming…";
  if (state === "completed") statusText = "Your voice crystal is ready";
  if (state === "error") statusText = "Alchemy failed — check the ingredients";

  const canBrew = bothAdded && providerReady && phase !== "brewing";

  return (
    <div className="app">
      <Header health={health} healthError={healthError} />

      {health && !health.provider?.available ? (
        <div className="banner" role="status">
          <strong>Voice service not configured</strong>
          <span>{englishMessage(health.provider?.reason || "Set DASHSCOPE_API_KEY in backend/.env and restart the backend.")}</span>
          <button type="button" className="btn btn--ghost btn--small" onClick={() => void refreshHealth()}>
            Recheck
          </button>
        </div>
      ) : null}

      <main className="lab">
        <aside className="panel panel--ingredients" aria-label="Ingredients">
          <h2 className="panel__title">Ingredients</h2>

          <div className="ingredients">
            <StoryScroll
              text={story}
              open={storyOpen}
              onOpen={() => setStoryOpen(true)}
              onClose={() => setStoryOpen(false)}
              onChange={handleStoryChange}
              softLimit={softChars}
              maxLimit={maxChars}
              draggable={story.trim().length > 0}
              language={language}
              onLanguageChange={setLanguage}
            />
            <VoiceEssence
              voice={voice}
              previewUrl={voiceUrl}
              open={voiceOpen}
              onOpen={() => setVoiceOpen(true)}
              onClose={() => setVoiceOpen(false)}
              onChange={handleVoiceChange}
              minSeconds={health?.limits.min_reference_seconds ?? 6}
              maxSeconds={health?.limits.max_reference_seconds ?? 30}
              draggable={voice !== null}
            />
          </div>

          <div className="ingredients__actions">
            <button
              type="button"
              className="chip"
              disabled={!available("story") || added.story || phase === "brewing"}
              onClick={() => addMaterial("story")}
            >
              {added.story ? "Story added" : "+ Add story"}
            </button>
            <button
              type="button"
              className="chip"
              disabled={!available("voice") || added.voice || phase === "brewing"}
              onClick={() => addMaterial("voice")}
            >
              {added.voice ? "Voice added" : "+ Add voice"}
            </button>
          </div>

          <p className="panel__hint">Drag into the cauldron, or use the buttons</p>
        </aside>

        <section className="lab__center" aria-label="The Alchemy Lab">
          <header className="lab__head">
            <h1 className="lab__title">The Alchemy Lab</h1>
            <p className="lab__subtitle">Combine. Stir. Transform.</p>
          </header>

          <Cauldron
            state={state}
            potion={potion}
            dragActive={dragActive}
            onDragStateChange={setDragActive}
            onDropMaterial={addMaterial}
            acceptsDrop={phase !== "brewing"}
          />

          <p className="lab__status" aria-live="polite">
            {statusText}
          </p>

          {state === "brewing" || state === "crystallizing" ? (
            <div className="progress" role="status" aria-live="polite">
              <div className="progress__track">
                <div
                  className="progress__fill"
                  style={{ width: `${job?.progress ?? 0}%` }}
                />
              </div>
              <span className="progress__label">
                {job?.status === "queued"
                  ? `Queued${job.queue_position ? ` · position ${job.queue_position}` : ""}`
                  : `${STAGES[job?.stage ?? ""] ?? "Processing"}${
                      job && job.chunks_total > 1 ? ` · ${job.chunks_done}/${job.chunks_total} chunks` : ""
                    }`}
              </span>
            </div>
          ) : null}

          {error ? (
            <div className="error-box" role="alert">
              <span>{error}</span>
              <button type="button" className="btn btn--ghost btn--small" onClick={() => setPhase("idle")}>
                Dismiss
              </button>
            </div>
          ) : null}

          <button
            className="brew"
            type="button"
            disabled={!canBrew}
            onClick={() => void startBrew()}
          >
            <span>{phase === "brewing" ? "Alchemy in progress" : "Begin Alchemy"}</span>
            <small>
              {phase === "brewing"
                ? `${job?.progress ?? 0}%`
                : bothAdded
                  ? `${story.trim().length} chars · about ${Math.max(1, Math.round((story.trim().length / 5.8) * 3.2 / 60))} min${potion ? ` · ${potion[0].toUpperCase()}${potion.slice(1)}` : ""}`
                  : "Begin alchemy"}
            </small>
          </button>

          {config && !config.local ? (
            <p className="trial-note">
              Public trial · up to {config.trialChars} chars · once per IP · {config.dailyLimit} uses per day
            </p>
          ) : null}

          {(addedCount > 0 || potion) && phase !== "brewing" ? (
            <div className="cauldron__contents">
              <span>In the cauldron:</span>
              {added.story ? (
                <button type="button" className="chip chip--tiny" onClick={() => removeMaterial("story")}>
                  Story ✕
                </button>
              ) : null}
              {added.voice ? (
                <button type="button" className="chip chip--tiny" onClick={() => removeMaterial("voice")}>
                  Voice ✕
                </button>
              ) : null}
              {potion ? (
                <button type="button" className="chip chip--tiny" onClick={() => setPotion(null)}>
                  {potion} ✕
                </button>
              ) : null}
            </div>
          ) : null}
        </section>

        <aside className="panel panel--results" aria-label="Potions and Crystal">
          <Potions value={potion} onChange={setPotion} disabled={phase === "brewing"} />
          <div className="divider" />
          <Crystal audio={audio} />
        </aside>
      </main>
    </div>
  );
}
