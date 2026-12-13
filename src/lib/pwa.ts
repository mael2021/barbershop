import { useEffect, useState } from "react";

export type PwaTarget = "main" | "admin";

export interface BeforeInstallPromptEvent extends Event {
  readonly platforms: string[];
  readonly userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
  prompt: () => Promise<void>;
}

declare global {
  interface Window {
    __pwaPrompt?: BeforeInstallPromptEvent | null;
    __pwaPromptTarget?: PwaTarget | null;
  }
}

type PwaState = {
  promptEvent: BeforeInstallPromptEvent | null;
  promptTarget: PwaTarget | null;
  isStandalone: boolean;
};

const detectStandalone = () => {
  if (typeof window === "undefined") return false;
  const standaloneMedia = window.matchMedia?.("(display-mode: standalone)").matches ?? false;
  const iosStandalone = Boolean((window.navigator as Navigator & { standalone?: boolean }).standalone);
  return standaloneMedia || iosStandalone;
};

const getCurrentTarget = (): PwaTarget =>
  typeof window !== "undefined" && window.location.pathname.startsWith("/admin") ? "admin" : "main";

// Toma el evento beforeinstallprompt si se disparó antes de que cargara el bundle de React.
let state: PwaState = {
  promptEvent: typeof window !== "undefined" ? (window.__pwaPrompt ?? null) : null,
  promptTarget:
    typeof window !== "undefined" && window.__pwaPrompt
      ? (window.__pwaPromptTarget ?? getCurrentTarget())
      : null,
  isStandalone: detectStandalone(),
};

const listeners = new Set<() => void>();
const notify = () => listeners.forEach(listener => listener());

if (typeof window !== "undefined") {
  window.addEventListener("beforeinstallprompt", event => {
    event.preventDefault();
    const promptEvent = event as BeforeInstallPromptEvent;
    const target = getCurrentTarget();
    window.__pwaPrompt = promptEvent;
    window.__pwaPromptTarget = target;
    state = {
      ...state,
      promptEvent,
      promptTarget: target,
    };
    notify();
  });

  window.addEventListener("appinstalled", () => {
    window.__pwaPrompt = null;
    window.__pwaPromptTarget = null;
    state = {
      promptEvent: null,
      promptTarget: null,
      isStandalone: true,
    };
    notify();
  });

  const media = window.matchMedia?.("(display-mode: standalone)");
  media?.addEventListener?.("change", event => {
    state = { ...state, isStandalone: event.matches || detectStandalone() };
    notify();
  });
}

export const registerServiceWorker = () => {
  if (typeof window === "undefined" || !("serviceWorker" in navigator)) return;
  const register = () => {
    void navigator.serviceWorker.register("/sw.js", { scope: "/" }).catch(() => {
      // Silencioso si el navegador bloquea Service Workers (modo privado o iframe).
    });
  };
  if (document.readyState === "complete") {
    register();
  } else {
    window.addEventListener("load", register, { once: true });
  }
};

export const syncPwaHeadMetadata = (target: PwaTarget) => {
  if (typeof document === "undefined") return;
  const isAdmin = target === "admin";
  const expectedManifest = isAdmin ? "/manifest-admin.webmanifest" : "/manifest.webmanifest";
  const currentManifest = document.getElementById("pwa-manifest");

  // Reemplaza el <link rel="manifest"> solo si cambió de app (/ <-> /admin) para que Chrome lo reevalúe.
  if (!currentManifest || currentManifest.getAttribute("href") !== expectedManifest) {
    currentManifest?.remove();
    const nextManifest = document.createElement("link");
    nextManifest.id = "pwa-manifest";
    nextManifest.rel = "manifest";
    nextManifest.href = expectedManifest;
    document.head.appendChild(nextManifest);
  }

  const appleIcon = document.getElementById("pwa-apple-icon");
  const appleTitle = document.getElementById("pwa-apple-title");
  const themeColor = document.getElementById("pwa-theme-color");

  appleIcon?.setAttribute("href", isAdmin ? "/icons/admin-apple-touch-icon.png" : "/icons/apple-touch-icon.png");
  appleTitle?.setAttribute("content", isAdmin ? "MC Admin" : "Master Cuts");
  themeColor?.setAttribute("content", isAdmin ? "#141419" : "#1a1a1d");
  document.title = isAdmin ? "Master Cuts Admin" : "🔥✂️ Master Cuts Barbería | Reservaciones 🔥✂️";
};

export const detectDevicePlatform = () => {
  if (typeof navigator === "undefined") {
    return { isIOS: false, isAndroid: false, isIOSSafari: false };
  }
  const ua = navigator.userAgent || "";
  const isIPadOS = navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;
  const isIOS = /iPhone|iPad|iPod/i.test(ua) || isIPadOS;
  const isAndroid = /Android/i.test(ua);
  const isOtherIOSBrowser = /CriOS|FxiOS|EdgiOS|OPiOS|DuckDuckGo|FBAN|FBAV|Instagram|WhatsApp/i.test(ua);
  const isIOSSafari = isIOS && /Safari/i.test(ua) && !isOtherIOSBrowser;
  return { isIOS, isAndroid, isIOSSafari };
};

export const usePwaInstall = (target: PwaTarget) => {
  const [snapshot, setSnapshot] = useState<PwaState>(state);

  useEffect(() => {
    const sync = () => setSnapshot({ ...state });
    listeners.add(sync);
    sync();
    return () => {
      listeners.delete(sync);
    };
  }, []);

  const canPromptNatively = Boolean(snapshot.promptEvent && snapshot.promptTarget === target);

  const triggerNativeInstall = async (): Promise<"accepted" | "dismissed" | "unavailable"> => {
    if (!state.promptEvent || state.promptTarget !== target) return "unavailable";
    const prompt = state.promptEvent;
    window.__pwaPrompt = null;
    window.__pwaPromptTarget = null;
    state = { ...state, promptEvent: null, promptTarget: null };
    notify();

    try {
      await prompt.prompt();
      const choice = await prompt.userChoice;
      return choice.outcome;
    } catch {
      return "dismissed";
    }
  };

  return {
    isStandalone: snapshot.isStandalone,
    canPromptNatively,
    triggerNativeInstall,
  };
};
