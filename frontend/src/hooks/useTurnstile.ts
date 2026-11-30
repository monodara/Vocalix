import { useEffect, useRef } from "react";

type TurnstileApi = {
  render: (
    container: HTMLElement,
    options: {
      sitekey: string;
      size: string;
      callback: (token: string) => void;
      "error-callback"?: () => void;
    },
  ) => string;
  execute: (sitekey: string, options?: { action?: string }) => void;
  reset: (widgetId?: string) => void;
};

declare global {
  interface Window {
    turnstile?: TurnstileApi;
  }
}

const SCRIPT_SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

/** Invisible Turnstile: returns a fresh token right before each brew. */
export function useTurnstile(siteKey?: string) {
  const tokenRef = useRef("");
  const widgetRef = useRef<string | null>(null);

  useEffect(() => {
    if (!siteKey) return undefined;

    let cancelled = false;
    const container = document.createElement("div");
    container.style.position = "absolute";
    container.style.left = "-9999px";
    document.body.appendChild(container);

    const init = () => {
      if (cancelled || !window.turnstile || widgetRef.current) return;
      widgetRef.current = window.turnstile.render(container, {
        sitekey: siteKey,
        size: "invisible",
        callback: (token: string) => {
          tokenRef.current = token;
        },
        "error-callback": () => {
          tokenRef.current = "";
        },
      });
    };

    if (window.turnstile) {
      init();
    } else {
      const existing = document.querySelector<HTMLScriptElement>(`script[src="${SCRIPT_SRC}"]`);
      if (existing) {
        existing.addEventListener("load", init);
      } else {
        const script = document.createElement("script");
        script.src = SCRIPT_SRC;
        script.async = true;
        script.defer = true;
        script.onload = init;
        document.head.appendChild(script);
      }
    }

    return () => {
      cancelled = true;
      if (widgetRef.current && window.turnstile) window.turnstile.reset(widgetRef.current);
      widgetRef.current = null;
      container.remove();
    };
  }, [siteKey]);

  const getToken = async (): Promise<string | undefined> => {
    if (!siteKey || !window.turnstile) return undefined;
    tokenRef.current = "";
    if (widgetRef.current) window.turnstile.reset(widgetRef.current);
    window.turnstile.execute(siteKey, { action: "brew" });
    for (let attempt = 0; attempt < 80; attempt += 1) {
      if (tokenRef.current) return tokenRef.current;
      await new Promise((resolve) => window.setTimeout(resolve, 100));
    }
    return undefined;
  };

  return { getToken };
}
