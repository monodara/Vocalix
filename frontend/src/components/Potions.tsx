export type PotionId = "dream" | "calm" | "joy";

const POTIONS: Array<{ id: PotionId; label: string; color: string; tint: string; desc: string }> = [
  {
    id: "dream",
    label: "Dream",
    color: "#B998FA",
    tint: "#7A55C9",
    desc: "Soft, dreamy delivery with a slightly slower pace",
  },
  {
    id: "calm",
    label: "Calm",
    color: "#8CBEFA",
    tint: "#4E86C9",
    desc: "Calm, gentle delivery with a steady pace",
  },
  {
    id: "joy",
    label: "Joy",
    color: "#EFB492",
    tint: "#C97B4E",
    desc: "Cheerful, lively delivery with a bright voice",
  },
];

type Props = {
  value: PotionId | null;
  onChange: (potion: PotionId | null) => void;
  disabled?: boolean;
};

function Flask({ id, color, tint }: { id: string; color: string; tint: string }) {
  const body = "M26 10h12v16c9 7 15 15 15 24a21 21 0 0 1-42 0c0-9 6-17 15-24z";
  return (
    <svg viewBox="0 0 64 88" className="flask" aria-hidden="true">
      <defs>
        <clipPath id={`flask-${id}`}>
          <path d={body} />
        </clipPath>
        <linearGradient id={`liquid-${id}`} x1="32" y1="44" x2="32" y2="78" gradientUnits="userSpaceOnUse">
          <stop stopColor={color} />
          <stop offset="1" stopColor={tint} />
        </linearGradient>
      </defs>
      <path d={body} fill="#FFFFFF" fillOpacity=".05" />
      <g clipPath={`url(#flask-${id})`}>
        <rect x="6" y="48" width="52" height="34" fill={`url(#liquid-${id})`} />
        <ellipse cx="32" cy="48" rx="26" ry="3.4" fill="#FFFFFF" fillOpacity=".28" />
      </g>
      <path d={body} fill="none" stroke="#6B5E7E" strokeWidth="1.6" />
      <rect x="27" y="4" width="10" height="8" rx="2.4" fill="#C6B083" />
      <path d="M18 60c2 8 26 8 28 0" fill="none" stroke="#FFFFFF" strokeOpacity=".18" strokeWidth="2" />
    </svg>
  );
}

export default function Potions({ value, onChange, disabled = false }: Props) {
  return (
    <section className="potions" aria-label="Potions">
      <div className="panel__section-head">
        <h2 className="panel__title">Potions</h2>
        <span className="pill pill--active">Emotion</span>
      </div>

      <div className="potions__row">
        {POTIONS.map((potion) => {
          const active = value === potion.id;
          return (
            <button
              key={potion.id}
              type="button"
              className={`potion ${active ? "potion--active" : ""}`}
              disabled={disabled}
              aria-pressed={active}
              title={potion.desc}
              onClick={() => onChange(active ? null : potion.id)}
            >
              <Flask id={potion.id} color={potion.color} tint={potion.tint} />
              <span className="potion__label">{potion.label}</span>
            </button>
          );
        })}
      </div>

      <p className="potions__hint">
        {value
          ? `${POTIONS.find((p) => p.id === value)?.label} · ${POTIONS.find((p) => p.id === value)?.desc} (click again to clear)`
          : "Optional: choose a tone, or leave it unset for the original voice"}
      </p>
    </section>
  );
}
