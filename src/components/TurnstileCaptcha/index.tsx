import { useEffect, useRef } from "react";

type TurnstileApi = {
  render: (
    container: HTMLElement,
    options: {
      sitekey: string;
      theme?: "dark" | "light" | "auto";
      size?: "normal" | "compact" | "flexible";
      language?: string;
      callback?: (token: string) => void;
      "expired-callback"?: () => void;
      "error-callback"?: () => void;
    },
  ) => string;
  reset: (widgetId?: string) => void;
  remove: (widgetId?: string) => void;
};

type WindowWithTurnstile = Window & { turnstile?: TurnstileApi };

const SCRIPT_ID = "cf-turnstile-script";
const SCRIPT_SRC = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";

let scriptPromise: Promise<TurnstileApi | null> | null = null;

const loadTurnstile = (): Promise<TurnstileApi | null> => {
  if (typeof window === "undefined") return Promise.resolve(null);
  const existing = (window as WindowWithTurnstile).turnstile;
  if (existing) return Promise.resolve(existing);

  if (!scriptPromise) {
    scriptPromise = new Promise(resolve => {
      const waitForApi = () => resolve((window as WindowWithTurnstile).turnstile ?? null);
      const scriptTag = document.getElementById(SCRIPT_ID) as HTMLScriptElement | null;
      if (scriptTag) {
        scriptTag.addEventListener("load", waitForApi, { once: true });
        scriptTag.addEventListener("error", () => resolve(null), { once: true });
        return;
      }

      const script = document.createElement("script");
      script.id = SCRIPT_ID;
      script.src = SCRIPT_SRC;
      script.async = true;
      script.defer = true;
      script.onload = waitForApi;
      script.onerror = () => resolve(null);
      document.head.appendChild(script);
    });
  }

  return scriptPromise;
};

interface TurnstileCaptchaProps {
  siteKey: string;
  resetKey: number;
  onToken: (token: string | null) => void;
}

// Widget gratuito de Cloudflare Turnstile (integrado de forma nativa con Supabase Auth).
export const TurnstileCaptcha = ({ siteKey, resetKey, onToken }: TurnstileCaptchaProps) => {
  const containerRef = useRef<HTMLDivElement>(null);
  const widgetIdRef = useRef<string | null>(null);
  const onTokenRef = useRef(onToken);
  onTokenRef.current = onToken;

  useEffect(() => {
    let cancelled = false;

    void loadTurnstile().then(api => {
      if (cancelled || !api || !containerRef.current) return;
      containerRef.current.innerHTML = "";
      widgetIdRef.current = api.render(containerRef.current, {
        sitekey: siteKey,
        theme: "dark",
        size: "flexible",
        language: "es",
        callback: token => onTokenRef.current(token),
        "expired-callback": () => onTokenRef.current(null),
        "error-callback": () => onTokenRef.current(null),
      });
    });

    return () => {
      cancelled = true;
      const api = (window as WindowWithTurnstile).turnstile;
      if (api && widgetIdRef.current) {
        api.remove(widgetIdRef.current);
        widgetIdRef.current = null;
      }
    };
  }, [siteKey]);

  useEffect(() => {
    if (resetKey === 0) return;
    onTokenRef.current(null);
    const api = (window as WindowWithTurnstile).turnstile;
    if (api && widgetIdRef.current) {
      api.reset(widgetIdRef.current);
    }
  }, [resetKey]);

  return <div ref={containerRef} className="min-h-[65px] w-full overflow-hidden rounded-lg" />;
};
