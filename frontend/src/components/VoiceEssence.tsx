import { useEffect, useRef, useState } from "react";
import Modal from "./Modal";
import { api, ApiError, englishMessage, type VoiceInfo } from "../services/api";

type Props = {
  voice: VoiceInfo | null;
  previewUrl?: string;
  open: boolean;
  onOpen: () => void;
  onClose: () => void;
  onChange: (voice: VoiceInfo | null, previewUrl?: string) => void;
  minSeconds: number;
  maxSeconds: number;
  draggable: boolean;
};

type Picked = {
  file: File;
  url: string;
  duration: number;
};

const ACCEPT = ".wav,.mp3,.m4a,.flac,.ogg,audio/wav,audio/mpeg,audio/mp4,audio/flac";

function BottleIcon() {
  return (
    <svg viewBox="0 0 40 40" aria-hidden="true" className="icon icon--bottle">
      <defs>
        <linearGradient id="bottleGlow" x1="10" y1="12" x2="30" y2="36" gradientUnits="userSpaceOnUse">
          <stop stopColor="#EDE4F5" stopOpacity=".8" />
          <stop offset="1" stopColor="#8CBEFA" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d="M16 12h8v4l8 11c3 5 .4 9-5.5 9h-13C7.6 36 5 32 8 27l8-11z" fill="#7B72C9" />
      <path
        d="M16 12h8v4l8 11c3 5 .4 9-5.5 9h-13C7.6 36 5 32 8 27l8-11z"
        fill="url(#bottleGlow)"
        opacity=".55"
      />
      <path d="M9.5 31h21c.4 2.8-2.2 5-6 5h-13c-3.8 0-6.4-2.2-6-5z" fill="#9C93E8" opacity=".55" />
      <rect x="15" y="6" width="10" height="7" rx="2" fill="#8E86C9" />
      <rect x="14.5" y="3.5" width="11" height="4" rx="1.6" fill="#C6B083" />
      <path d="M19 17v6" stroke="#EDE4F5" strokeOpacity=".45" strokeWidth="1.4" strokeLinecap="round" />
    </svg>
  );
}

export default function VoiceEssence({
  voice,
  previewUrl,
  open,
  onOpen,
  onClose,
  onChange,
  minSeconds,
  maxSeconds,
  draggable,
}: Props) {
  const [picked, setPicked] = useState<Picked | null>(null);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const ownedUrl = useRef<string | null>(null);

  const release = () => {
    if (ownedUrl.current) {
      URL.revokeObjectURL(ownedUrl.current);
      ownedUrl.current = null;
    }
  };

  useEffect(() => release, []);

  useEffect(() => {
    if (!open) return;
    release();
    setPicked(null);
    setConsent(false);
    setError("");
    setBusy(false);
  }, [open]);

  const pickFile = (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;

    release();
    setError("");
    const url = URL.createObjectURL(file);
    ownedUrl.current = url;

    const audio = new Audio();
    audio.preload = "metadata";
    audio.src = url;
    audio.onloadedmetadata = () => {
      const duration = Number.isFinite(audio.duration) ? audio.duration : 0;
      if (duration <= 0) {
        setError("Could not read the audio duration. Try another file.");
        release();
        return;
      }
      if (duration < minSeconds) {
        setError(`The clip is shorter than ${minSeconds} seconds and cannot be cloned.`);
      }
      setPicked({ file, url, duration });
    };
    audio.onerror = () => {
      setError("Could not parse this audio. Use WAV / MP3 / M4A / FLAC.");
      release();
      setPicked(null);
    };
  };

  const duration = picked?.duration ?? voice?.duration ?? 0;
  const tooShort = picked !== null && picked.duration < minSeconds;
  const tooLong = picked !== null && picked.duration > maxSeconds;
  const canSave = picked !== null && consent && !tooShort && !tooLong && !busy;

  const save = async () => {
    if (!picked) return;
    setBusy(true);
    setError("");
    try {
      const uploaded = await api.uploadVoice(picked.file);
      const url = picked.url;
      ownedUrl.current = null; // ownership moves to App
      onChange(uploaded, url);
      setPicked(null);
      setConsent(false);
      onClose();
    } catch (err) {
      setError(englishMessage(err instanceof ApiError ? err.message : "Upload failed. Please try again."));
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (voice) {
      try {
        await api.deleteVoice(voice.voice_id);
      } catch {
        /* the file may already be gone; removing the UI state is enough */
      }
    }
    release();
    onChange(null);
    onClose();
  };

  const playable = picked?.url ?? previewUrl;

  return (
    <>
      <div
        className={`material ${voice ? "material--ready" : "material--empty"}`}
        role="button"
        tabIndex={0}
        aria-haspopup="dialog"
        onClick={onOpen}
        onKeyDown={(event) => {
          if (event.key === "Enter" || event.key === " ") {
            event.preventDefault();
            onOpen();
          }
        }}
        draggable={draggable}
        onDragStart={(event) => {
          event.dataTransfer.setData("application/x-vocalix", "voice");
          event.dataTransfer.effectAllowed = "copy";
        }}
      >
        <span className="material__icon material__icon--violet">
          <BottleIcon />
        </span>
        <span className="material__body">
          <span className="material__title">Voice Essence</span>
          <span className="material__sub">
            {voice ? `${voice.duration.toFixed(1)} s · Ready` : "Voice essence · click to add"}
          </span>
        </span>
        <span className={`material__state ${voice ? "is-ready" : ""}`} aria-hidden="true" />
      </div>

      <Modal
        title="Voice Essence"
        subtitle="Upload a clear voice clip. It is sent to Alibaba Cloud for voice cloning."
        open={open}
        onClose={onClose}
        footer={
          <>
            {voice ? (
              <button type="button" className="btn btn--ghost btn--danger" onClick={() => void remove()}>
                Remove
              </button>
            ) : null}
            <span className="modal__spacer" />
            <button type="button" className="btn btn--ghost" onClick={onClose}>
              Cancel
            </button>
            <button
              type="button"
              className="btn btn--primary"
              onClick={() => void save()}
              disabled={!canSave}
            >
              {busy ? "Uploading…" : "Use this voice"}
            </button>
          </>
        }
      >
        {voice && !picked ? (
          <p className="modal__note">
            Current voice: <strong>{voice.name}</strong> ({voice.duration.toFixed(1)} s). Choose a new file to replace it.
          </p>
        ) : null}

        <label className={`dropzone ${picked ? "dropzone--filled" : ""}`}>
          <input type="file" accept={ACCEPT} onChange={pickFile} hidden />
          <span className="dropzone__title">{picked ? picked.file.name : "Choose a reference audio file"}</span>
          <span className="dropzone__hint">
            {picked
              ? `${duration.toFixed(1)} s · click to replace`
              : `WAV / MP3 / M4A · ${minSeconds}–${maxSeconds} s, ideally 10–20 s`}
          </span>
        </label>

        {playable ? (
          <audio className="voice-preview" src={playable} controls preload="metadata" />
        ) : null}

        {tooLong ? (
          <p className="notice notice--warn">
            Clips over {maxSeconds} s do not improve similarity and only slow things down.
          </p>
        ) : null}
        {error ? <p className="notice notice--error">{error}</p> : null}

        <label className="consent">
          <input
            type="checkbox"
            checked={consent}
            onChange={(event) => setConsent(event.target.checked)}
          />
          <span>I confirm this is my own voice, or that I have the owner's explicit permission.</span>
        </label>

        <p className="modal__hint">
          The reference clip is sent to Alibaba Cloud for voice cloning and a cloud voice ID is kept. Do not upload unauthorized voices. The first upload can take a few minutes while the voice is prepared.
        </p>
      </Modal>
    </>
  );
}
