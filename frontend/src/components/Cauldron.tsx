import { useEffect, useRef, useState } from "react";
import type { CauldronState, MaterialId } from "../types";

type Props = {
  state: CauldronState;
  potion: string | null;
  dragActive: boolean;
  acceptsDrop: boolean;
  onDragStateChange: (active: boolean) => void;
  onDropMaterial: (id: MaterialId) => void;
};

const BUBBLES = [
  { cx: 252, cy: 176, r: 6, dx: -14, delay: "0s", dur: "5.2s" },
  { cx: 304, cy: 158, r: 8, dx: 18, delay: "1.1s", dur: "6.4s" },
  { cx: 214, cy: 148, r: 5, dx: -22, delay: "2.2s", dur: "5.8s" },
  { cx: 346, cy: 140, r: 7, dx: 26, delay: ".6s", dur: "7s" },
  { cx: 268, cy: 120, r: 4, dx: -8, delay: "3s", dur: "6.1s" },
  { cx: 322, cy: 110, r: 5, dx: 14, delay: "1.8s", dur: "5.4s" },
  { cx: 236, cy: 196, r: 5, dx: -18, delay: "2.7s", dur: "4.9s" },
  { cx: 330, cy: 190, r: 6, dx: 20, delay: ".3s", dur: "5.1s" },
];

const POTION_COLORS: Record<string, string> = {
  dream: "#B998FA",
  calm: "#8CBEFA",
  joy: "#EFB492",
};

export default function Cauldron({
  state,
  potion,
  dragActive,
  acceptsDrop,
  onDragStateChange,
  onDropMaterial,
}: Props) {
  const [pourKey, setPourKey] = useState(0);
  const [pouring, setPouring] = useState(false);
  const previousPotion = useRef<string | null>(null);

  useEffect(() => {
    if (potion && potion !== previousPotion.current) {
      setPourKey((value) => value + 1);
      setPouring(true);
      const timer = window.setTimeout(() => setPouring(false), 1600);
      previousPotion.current = potion;
      return () => window.clearTimeout(timer);
    }
    previousPotion.current = potion;
    return undefined;
  }, [potion]);

  const potionColor = potion ? POTION_COLORS[potion] ?? "#B998FA" : "#82E6B9";

  return (
    <div
      className={`cauldron cauldron--${state} ${potion ? `cauldron--potion-${potion}` : ""} ${
        pourKey > 0 && pouring ? "is-pouring" : ""
      } ${dragActive ? "is-drop" : ""}`}
      onDragOver={(event) => {
        if (!acceptsDrop) return;
        event.preventDefault();
        event.dataTransfer.dropEffect = "copy";
        if (!dragActive) onDragStateChange(true);
      }}
      onDragLeave={(event) => {
        if (event.currentTarget.contains(event.relatedTarget as Node | null)) return;
        onDragStateChange(false);
      }}
      onDrop={(event) => {
        event.preventDefault();
        onDragStateChange(false);
        const tag = event.dataTransfer.getData("application/x-vocalix");
        if (tag === "story" || tag === "voice") onDropMaterial(tag);
      }}
    >
      <svg viewBox="0 0 560 440" className="cauldron__svg" aria-hidden="true">
        <defs>
          <linearGradient id="body" x1="280" y1="210" x2="280" y2="360" gradientUnits="userSpaceOnUse">
            <stop stopColor="#332C42" />
            <stop offset=".55" stopColor="#28222F" />
            <stop offset="1" stopColor="#1D1927" />
          </linearGradient>
          <linearGradient id="rim" x1="120" y1="200" x2="440" y2="240" gradientUnits="userSpaceOnUse">
            <stop stopColor="#4A4058" />
            <stop offset=".5" stopColor="#3A3248" />
            <stop offset="1" stopColor="#4A4058" />
          </linearGradient>
          <radialGradient id="liquid" cx=".5" cy=".45" r=".62">
            <stop stopColor="#B9FFDD" />
            <stop offset=".45" stopColor="#82E6B9" />
            <stop offset="1" stopColor="#2F6E58" />
          </radialGradient>
          <radialGradient id="liquid-dream" cx=".5" cy=".45" r=".62">
            <stop stopColor="#EFE0FF" />
            <stop offset=".45" stopColor="#B998FA" />
            <stop offset="1" stopColor="#563A96" />
          </radialGradient>
          <radialGradient id="liquid-calm" cx=".5" cy=".45" r=".62">
            <stop stopColor="#D9EDFF" />
            <stop offset=".45" stopColor="#8CBEFA" />
            <stop offset="1" stopColor="#375D95" />
          </radialGradient>
          <radialGradient id="liquid-joy" cx=".5" cy=".45" r=".62">
            <stop stopColor="#FFE2C9" />
            <stop offset=".45" stopColor="#EFB492" />
            <stop offset="1" stopColor="#9C5B39" />
          </radialGradient>
          <radialGradient id="glow">
            <stop stopColor="#82E6B9" stopOpacity=".55" />
            <stop offset="1" stopColor="#82E6B9" stopOpacity="0" />
          </radialGradient>
          <radialGradient id="glow-potion">
            <stop stopColor={potionColor} stopOpacity=".55" />
            <stop offset="1" stopColor={potionColor} stopOpacity="0" />
          </radialGradient>
          <linearGradient id="rod" x1="300" y1="230" x2="400" y2="120" gradientUnits="userSpaceOnUse">
            <stop stopColor="#8A7355" />
            <stop offset=".45" stopColor="#C9B089" />
            <stop offset="1" stopColor="#E0CFA9" />
          </linearGradient>
          <filter id="soften" x="-40%" y="-40%" width="180%" height="180%">
            <feGaussianBlur stdDeviation="12" />
          </filter>
        </defs>

        <ellipse
          className="cauldron__glow"
          cx="280"
          cy="292"
          rx="212"
          ry="92"
          fill={potion ? "url(#glow-potion)" : "url(#glow)"}
          filter="url(#soften)"
        />
        <ellipse cx="280" cy="376" rx="152" ry="24" fill="#0C0A12" opacity=".55" />

        <path
          d="M118 234c-40-10-56 18-44 42 10 22 32 26 46 18"
          fill="none"
          stroke="#3B3448"
          strokeWidth="17"
          strokeLinecap="round"
        />
        <path
          d="M442 234c40-10 56 18 44 42-10 22-32 26-46 18"
          fill="none"
          stroke="#3B3448"
          strokeWidth="17"
          strokeLinecap="round"
        />

        <path d="M160 344c-4 14-10 22-18 26h34c4-8 6-16 6-26z" fill="#221D2C" stroke="#3B3448" strokeWidth="3" />
        <path d="M400 344c4 14 10 22 18 26h-34c-4-8-6-16-6-26z" fill="#221D2C" stroke="#3B3448" strokeWidth="3" />

        <path d="M92 216c0 98 58 144 188 144s188-46 188-144z" fill="url(#body)" stroke="#4A4058" strokeWidth="3" />

        <ellipse cx="280" cy="216" rx="188" ry="32" fill="url(#rim)" stroke="#5A4E6B" strokeWidth="3" />
        <ellipse cx="280" cy="218" rx="168" ry="24" fill="#171320" />

        <g className="cauldron__liquid">
          <ellipse cx="280" cy="220" rx="162" ry="22" fill="url(#liquid)" />
          <ellipse cx="280" cy="214" rx="118" ry="9" fill="#E9FFF4" opacity=".22" />
        </g>

        <g className="cauldron__ripples">
          <ellipse cx="280" cy="219" rx="62" ry="9" fill="none" stroke={potionColor} strokeWidth="1.6" />
          <ellipse cx="280" cy="219" rx="62" ry="9" fill="none" stroke={potionColor} strokeWidth="1.2" />
        </g>

        <g className="cauldron__rod">
          <path d="M306 224 392 126" stroke="url(#rod)" strokeWidth="16" strokeLinecap="round" />
          <path d="M312 218 386 133" stroke="#F3E7C8" strokeOpacity=".35" strokeWidth="4" strokeLinecap="round" />
        </g>

        <g key={pourKey} className="cauldron__pour" style={{ "--potion-color": potionColor } as React.CSSProperties}>
          <path
            className="cauldron__pour-stream"
            d="M358 88 C 350 128, 332 166, 314 204"
            fill="none"
            stroke={potionColor}
            strokeWidth="5"
            strokeLinecap="round"
          />
          <circle className="cauldron__pour-drop" cx="356" cy="94" r="5" fill={potionColor} />
          <circle className="cauldron__pour-drop cauldron__pour-drop--2" cx="338" cy="148" r="4" fill={potionColor} />
          <g className="cauldron__pour-flask" transform="translate(386 62) rotate(-128)">
            <path
              d="M-12 -30h24v22c12 9 18 19 18 29a30 30 0 0 1-60 0c0-10 6-20 18-29z"
              fill="rgba(255,255,255,.06)"
              stroke="#6B5E7E"
              strokeWidth="2"
            />
            <path d="M-22 -2h44c2 10-8 16-22 16s-24-6-22-16z" fill={potionColor} opacity=".75" />
            <rect x="-7" y="-42" width="14" height="12" rx="2" fill="#C6B083" />
          </g>
        </g>

        <path
          d="M108 226c22 22 92 38 172 38s150-16 172-38"
          fill="none"
          stroke="#6B5D7E"
          strokeOpacity=".5"
          strokeWidth="3"
        />

        <path
          d="M280 268c2.4 12.6 6.9 17.5 19.5 19.9-12.6 2.4-17.1 7.3-19.5 19.9-2.4-12.6-6.9-17.5-19.5-19.9 12.6-2.4 17.1-7.3 19.5-19.9Z"
          fill="#C6B083"
          opacity=".85"
        />

        <g className="cauldron__bubbles">
          {BUBBLES.map((bubble, index) => (
            <circle
              key={index}
              className="bubble"
              cx={bubble.cx}
              cy={bubble.cy}
              r={bubble.r}
              fill="none"
              stroke={potion ? potionColor : "#B9FFDD"}
              strokeOpacity=".55"
              strokeWidth="2"
              style={
                {
                  animationDelay: bubble.delay,
                  animationDuration: bubble.dur,
                  "--dx": `${bubble.dx}px`,
                } as React.CSSProperties
              }
            />
          ))}
        </g>
      </svg>

      {dragActive && acceptsDrop ? (
        <span className="cauldron__drop" aria-hidden="true">
          Release to add
        </span>
      ) : null}
    </div>
  );
}
