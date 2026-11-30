import type { Health } from "../services/api";

type Props = {
  health: Health | null;
  healthError: string;
};

export default function Header({ health, healthError }: Props) {
  const available = health?.provider?.available === true;
  const tone = healthError ? "down" : health === null ? "warn" : available ? "ok" : "warn";
  const label = healthError
    ? "Backend offline"
    : health === null
      ? "Connecting…"
      : available
        ? "Cloud voice · ready"
        : "Voice service offline";

  return (
    <header className="header">
      <div className="brand">
        <svg className="brand__mark" viewBox="0 0 32 32" aria-hidden="true">
          <path
            d="M16 3.5c.7 6.2 3.3 9.1 9.5 9.8-6.2.7-8.8 3.6-9.5 9.8-.7-6.2-3.3-9.1-9.5-9.8 6.2-.7 8.8-3.6 9.5-9.8Z"
            fill="currentColor"
          />
          <path
            d="M24.5 20.5c.35 3 1.6 4.4 4.6 4.75-3 .35-4.25 1.75-4.6 4.75-.35-3-1.6-4.4-4.6-4.75 3-.35 4.25-1.75 4.6-4.75Z"
            fill="currentColor"
            opacity=".7"
          />
        </svg>
        <span className="brand__name">VOCALIX</span>
      </div>

      <div className="header__meta" title={health?.provider?.url ?? healthError}>
        <span className={`status-dot status-dot--${tone}`} aria-hidden="true" />
        <span className="header__meta-text">{label}</span>
      </div>
    </header>
  );
}
