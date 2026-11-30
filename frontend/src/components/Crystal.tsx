import { useEffect, useRef, useState } from "react";
import { api, type AudioInfo } from "../services/api";

type Props = {
  audio: AudioInfo | null;
};

function formatTime(seconds: number) {
  const total = Math.max(0, Math.floor(seconds));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, "0")}`;
}

export default function Crystal({ audio }: Props) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const [playing, setPlaying] = useState(false);
  const [position, setPosition] = useState(0);
  const [duration, setDuration] = useState(0);
  const [downloadNote, setDownloadNote] = useState("");

  useEffect(() => {
    setPlaying(false);
    setPosition(0);
    setDuration(audio?.duration ?? 0);
    setDownloadNote("");
  }, [audio]);

  const toggle = async () => {
    const element = audioRef.current;
    if (!element) return;
    if (element.paused) {
      try {
        await element.play();
      } catch {
        setPlaying(false);
      }
    } else {
      element.pause();
    }
  };

  const seek = (value: number) => {
    const element = audioRef.current;
    if (!element) return;
    element.currentTime = value;
    setPosition(value);
  };

  const ready = audio !== null;
  const progress = duration > 0 ? (position / duration) * 100 : 0;

  return (
    <section
      className={`crystal ${ready ? "crystal--ready" : "crystal--empty"} ${playing ? "is-playing" : ""}`}
      aria-label="Crystal"
    >
      <h2 className="panel__title">Crystal</h2>

      <svg viewBox="0 0 300 300" className="crystal__svg" aria-hidden="true">
        <defs>
          <radialGradient id="crystalGlow">
            <stop stopColor="#B186FA" stopOpacity=".45" />
            <stop offset=".6" stopColor="#B186FA" stopOpacity=".12" />
            <stop offset="1" stopColor="#B186FA" stopOpacity="0" />
          </radialGradient>
          <linearGradient id="gemTop" x1="150" y1="30" x2="150" y2="120" gradientUnits="userSpaceOnUse">
            <stop stopColor="#E4D6FF" />
            <stop offset="1" stopColor="#B186FA" />
          </linearGradient>
          <linearGradient id="gemLeft" x1="64" y1="100" x2="150" y2="260" gradientUnits="userSpaceOnUse">
            <stop stopColor="#A97DF0" />
            <stop offset="1" stopColor="#6A45A8" />
          </linearGradient>
          <linearGradient id="gemRight" x1="236" y1="100" x2="150" y2="260" gradientUnits="userSpaceOnUse">
            <stop stopColor="#8B5FD0" />
            <stop offset="1" stopColor="#533487" />
          </linearGradient>
          <linearGradient id="gemCore" x1="150" y1="116" x2="150" y2="210" gradientUnits="userSpaceOnUse">
            <stop stopColor="#F0E6FF" />
            <stop offset="1" stopColor="#C9A9FF" />
          </linearGradient>
        </defs>

        <ellipse className="crystal__glow" cx="150" cy="150" rx="140" ry="140" fill="url(#crystalGlow)" />

        <g className="crystal__gem">
          <path d="M150 30 214 86 150 116 86 86Z" fill="url(#gemTop)" />
          <path d="M86 86 150 116 150 272 64 160Z" fill="url(#gemLeft)" />
          <path d="M214 86 150 116 150 272 236 160Z" fill="url(#gemRight)" />
          <path d="M150 116 120 150 150 210 180 150Z" fill="url(#gemCore)" opacity=".8" />
          <path
            d="M150 30 214 86 236 160 150 272 64 160 86 86Z"
            fill="none"
            stroke="#D8C2FF"
            strokeOpacity=".55"
            strokeWidth="1.6"
          />
          <path d="M86 86 214 86M150 116 150 272" stroke="#EDE4F5" strokeOpacity=".25" strokeWidth="1.2" />
        </g>
      </svg>

      <h3 className="crystal__name" title={audio?.title}>
        {ready ? audio.title : "Your story awaits"}
      </h3>
      <p className="crystal__meta">
        {ready
          ? `Voice crystal · ${formatTime(audio.duration)} · ${audio.chunks} chunk${audio.chunks === 1 ? "" : "s"}${audio.potion ? ` · ${audio.potion[0].toUpperCase()}${audio.potion.slice(1)}` : ""}`
          : "Voice crystal · WAV"}
      </p>

      {ready ? (
        <>
          <audio
            ref={audioRef}
            src={api.fileUrl(audio.wav_url)}
            preload="metadata"
            onLoadedMetadata={(event) => setDuration(event.currentTarget.duration)}
            onTimeUpdate={(event) => setPosition(event.currentTarget.currentTime)}
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
            onEnded={() => {
              setPlaying(false);
              setPosition(0);
            }}
          />

          <div className="player">
            <button type="button" className="player__toggle" onClick={() => void toggle()} aria-label={playing ? "Pause" : "Play"}>
              {playing ? (
                <svg viewBox="0 0 16 16" aria-hidden="true">
                  <path d="M4 2.5h3.2v11H4zM8.8 2.5H12v11H8.8z" fill="currentColor" />
                </svg>
              ) : (
                <svg viewBox="0 0 16 16" aria-hidden="true">
                  <path d="M4 2.5v11l9-5.5-9-5.5Z" fill="currentColor" />
                </svg>
              )}
            </button>

            <div className="player__body">
              <input
                className="player__seek"
                type="range"
                min={0}
                max={Math.max(duration, 0.1)}
                step={0.05}
                value={Math.min(position, duration || 0.1)}
                onChange={(event) => seek(Number(event.target.value))}
                style={{ "--seek": `${progress}%` } as React.CSSProperties}
                aria-label="Playback progress"
              />
              <div className="player__time">
                <span>{formatTime(position)}</span>
                <span>{formatTime(duration)}</span>
              </div>
            </div>
          </div>

          <div className="crystal__downloads">
            <a
              className="btn btn--ghost btn--small"
              href={api.downloadUrl(audio.audio_id, "wav")}
              download
              onClick={() => setDownloadNote("WAV download started · check your browser downloads")}
            >
              Export WAV
            </a>
            {audio.mp3_url ? (
              <a
                className="btn btn--ghost btn--small"
                href={api.downloadUrl(audio.audio_id, "mp3")}
                download
                onClick={() => setDownloadNote("MP3 download started · check your browser downloads")}
              >
                MP3
              </a>
            ) : null}
          </div>
          {downloadNote ? <p className="crystal__download-note">{downloadNote}</p> : null}
        </>
      ) : (
        <button type="button" className="crystal__play" disabled>
          <svg viewBox="0 0 16 16" aria-hidden="true">
            <path d="M4 2.5v11l9-5.5-9-5.5Z" fill="currentColor" />
          </svg>
          <span>Preview Audio</span>
        </button>
      )}
    </section>
  );
}
