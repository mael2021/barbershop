import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import {
  Check,
  Copy,
  Download,
  MoreVertical,
  PlusSquare,
  Share,
  ShieldCheck,
  Smartphone,
  X,
} from "lucide-react";
import { toast } from "@pheralb/toast";
import { publicSiteUrl, visitCardEnabled } from "@/consts/features";
import { detectDevicePlatform, usePwaInstall, type PwaTarget } from "@/lib/pwa";

type GuideTab = "ios" | "android";

interface InstallAppButtonProps {
  target: PwaTarget;
  label?: string;
  variant?: "hero" | "header" | "subtle";
  className?: string;
}

const appInfo: Record<
  PwaTarget,
  {
    name: string;
    shortName: string;
    subtitle: string;
    path: string;
    sessionNote: string;
    iosSessionNote: string;
  }
> = {
  main: {
    name: "Master Cuts Barbería",
    shortName: "Master Cuts",
    subtitle: visitCardEnabled
      ? "Acceso rápido a tus citas y tarjeta de sellos"
      : "Acceso rápido para reservar tus citas en Master Cuts",
    path: "/",
    sessionNote: visitCardEnabled
      ? "Tu cuenta y tu tarjeta de visitas quedan guardadas al abrir el atajo."
      : "Abre Master Cuts directo desde tu pantalla de inicio para agendar más rápido.",
    iosSessionNote: visitCardEnabled
      ? "En iPhone, inicia sesión una vez al abrir el atajo por primera vez y tu cuenta quedará guardada."
      : "Abre Master Cuts directo desde tu pantalla de inicio en iPhone como si fuera una app.",
  },
  admin: {
    name: "Master Cuts Admin",
    shortName: "MC Admin",
    subtitle: "Acceso rápido directo al panel de administración",
    path: "/admin",
    sessionNote: "Activa «Recordar mi sesión» al entrar para mantener tu acceso guardado hasta por 30 días.",
    iosSessionNote: "Al abrir el atajo en iPhone por primera vez, ingresa el código con «Recordar mi sesión» activado.",
  },
};

export const InstallAppButton = ({ target, label, variant = "subtle", className = "" }: InstallAppButtonProps) => {
  const { isStandalone, canPromptNatively, triggerNativeInstall } = usePwaInstall(target);
  const [isGuideOpen, setIsGuideOpen] = useState(false);
  const [copiedUrl, setCopiedUrl] = useState(false);

  const platform = detectDevicePlatform();
  const [guideTab, setGuideTab] = useState<GuideTab>(() => (platform.isIOS ? "ios" : "android"));

  useEffect(() => {
    if (!isGuideOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setIsGuideOpen(false);
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [isGuideOpen]);

  // Si ya se abrió desde el icono instalado en el teléfono, oculta el botón.
  if (isStandalone) return null;

  const info = appInfo[target];
  const shareUrl = `${publicSiteUrl}${info.path === "/" ? "" : info.path}`;

  const handleClick = async () => {
    if (canPromptNatively) {
      const outcome = await triggerNativeInstall();
      if (outcome === "accepted") {
        toast.success({
          text: `${info.shortName} agregado a tu pantalla`,
          description: "Ya puedes abrirlo directo desde tu teléfono como una app.",
        });
      }
      return;
    }

    setGuideTab(platform.isIOS ? "ios" : "android");
    setIsGuideOpen(true);
  };

  const copyAppUrl = async () => {
    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      // Silencioso si el portapapeles no está disponible.
    }
  };

  const defaultLabel =
    target === "admin"
      ? canPromptNatively
        ? "Instalar Admin"
        : "Atajo Admin"
      : canPromptNatively
        ? "Instalar app"
        : "Añadir atajo al teléfono";

  const buttonStyles =
    variant === "hero"
      ? "inline-flex min-h-9 cursor-pointer items-center gap-1.5 rounded-full border border-white/12 bg-white/[0.04] px-3.5 py-1.5 text-xs font-medium text-gray-300 transition-colors hover:border-white/25 hover:bg-white/[0.08] hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-spray-orange"
      : variant === "header"
        ? "inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-lg border border-spray-orange/35 bg-spray-orange/12 px-2.5 text-xs font-semibold text-spray-orange transition-colors hover:bg-spray-orange/20 hover:text-white focus-visible:outline-2 focus-visible:outline-spray-orange sm:h-9 sm:px-3"
        : "inline-flex min-h-10 cursor-pointer items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/[0.05] px-4 py-2 text-xs font-semibold text-gray-200 transition-colors hover:border-spray-orange/50 hover:text-white focus-visible:outline-2 focus-visible:outline-spray-orange sm:text-sm";

  return (
    <>
      <button
        type="button"
        onClick={() => void handleClick()}
        aria-label={label ?? defaultLabel}
        className={`${buttonStyles} ${className}`.trim()}
      >
        {canPromptNatively ? (
          <Download aria-hidden="true" className="size-3.5 shrink-0" />
        ) : (
          <Smartphone aria-hidden="true" className="size-3.5 shrink-0" />
        )}
        <span className={variant === "header" ? "hidden min-[460px]:inline" : ""}>{label ?? defaultLabel}</span>
      </button>

      {isGuideOpen &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="install-guide-title"
            onClick={() => setIsGuideOpen(false)}
            className="fixed inset-0 z-50 flex items-end justify-center bg-[#101116]/75 p-3 backdrop-blur-sm sm:items-center sm:p-4"
          >
            <div
              onClick={event => event.stopPropagation()}
              className="w-full max-w-md overflow-hidden rounded-3xl border border-white/15 bg-[#1f2027] text-white shadow-2xl"
            >
              {/* Encabezado */}
              <div className="flex items-center justify-between gap-3 border-b border-white/10 px-5 py-4">
                <div className="min-w-0">
                  <h2 id="install-guide-title" className="truncate text-base font-bold text-white">
                    Agregar {info.shortName}
                  </h2>
                  <p className="mt-0.5 text-xs text-gray-400">{info.subtitle}</p>
                </div>
                <button
                  type="button"
                  onClick={() => setIsGuideOpen(false)}
                  aria-label="Cerrar instrucciones"
                  className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-full text-gray-400 transition-colors hover:bg-white/10 hover:text-white"
                >
                  <X className="size-4" />
                </button>
              </div>

              <div className="space-y-4 px-5 py-4">
                {/* Selector iPhone / Android */}
                <div role="tablist" aria-label="Tipo de teléfono" className="grid grid-cols-2 gap-1 rounded-2xl bg-black/30 p-1">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={guideTab === "ios"}
                    onClick={() => setGuideTab("ios")}
                    className={`min-h-9 cursor-pointer rounded-xl text-xs font-bold transition-colors ${
                      guideTab === "ios"
                        ? "bg-spray-orange text-[#1a1612]"
                        : "text-gray-300 hover:text-white"
                    }`}
                  >
                    iPhone / iPad (iOS)
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={guideTab === "android"}
                    onClick={() => setGuideTab("android")}
                    className={`min-h-9 cursor-pointer rounded-xl text-xs font-bold transition-colors ${
                      guideTab === "android"
                        ? "bg-spray-orange text-[#1a1612]"
                        : "text-gray-300 hover:text-white"
                    }`}
                  >
                    Android
                  </button>
                </div>

                {guideTab === "ios" ? (
                  <div className="space-y-3">
                    {platform.isIOS && !platform.isIOSSafari && (
                      <div className="space-y-2 rounded-xl border border-amber-400/35 bg-amber-500/10 p-3 text-xs text-amber-100">
                        <p>
                          En iPhone debes abrir esta página en <strong className="text-white">Safari</strong> para guardarla
                          en tu pantalla de inicio.
                        </p>
                        <button
                          type="button"
                          onClick={() => void copyAppUrl()}
                          className="inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-lg border border-amber-300/35 bg-black/30 px-2.5 text-xs font-bold text-amber-200 hover:text-white"
                        >
                          {copiedUrl ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
                          {copiedUrl ? "Enlace copiado" : "Copiar enlace para abrir en Safari"}
                        </button>
                      </div>
                    )}

                    <ol className="space-y-2.5 text-xs leading-relaxed text-gray-200 sm:text-sm">
                      <li className="flex items-start gap-3">
                        <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-white/8 text-spray-orange">
                          <Share aria-hidden="true" className="size-4" />
                        </span>
                        <p className="pt-0.5">
                          <strong className="text-white">1.</strong> En <strong className="text-white">Safari</strong>, toca el
                          botón <strong className="text-spray-orange">Compartir</strong> (cuadro con flecha hacia arriba).
                        </p>
                      </li>
                      <li className="flex items-start gap-3">
                        <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-white/8 text-spray-orange">
                          <PlusSquare aria-hidden="true" className="size-4" />
                        </span>
                        <p className="pt-0.5">
                          <strong className="text-white">2.</strong> Desliza y elige{" "}
                          <strong className="text-spray-orange">Agregar a inicio</strong> (o{" "}
                          <strong className="text-white">Agregar a pantalla de inicio</strong>).
                        </p>
                      </li>
                      <li className="flex items-start gap-3">
                        <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-white/8 text-spray-orange">
                          <Check aria-hidden="true" className="size-4" />
                        </span>
                        <p className="pt-0.5">
                          <strong className="text-white">3.</strong> Toca <strong className="text-spray-orange">Agregar</strong>{" "}
                          arriba a la derecha. ¡Listo!
                        </p>
                      </li>
                    </ol>
                  </div>
                ) : (
                  <ol className="space-y-2.5 text-xs leading-relaxed text-gray-200 sm:text-sm">
                    <li className="flex items-start gap-3">
                      <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-white/8 text-spray-orange">
                        <MoreVertical aria-hidden="true" className="size-4" />
                      </span>
                      <p className="pt-0.5">
                        <strong className="text-white">1.</strong> Abre esta página en{" "}
                        <strong className="text-white">Chrome</strong> y toca el menú{" "}
                        <strong className="text-spray-orange">⋮</strong> arriba a la derecha.
                      </p>
                    </li>
                    <li className="flex items-start gap-3">
                      <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-white/8 text-spray-orange">
                        <Download aria-hidden="true" className="size-4" />
                      </span>
                      <p className="pt-0.5">
                        <strong className="text-white">2.</strong> Toca{" "}
                        <strong className="text-spray-orange">Instalar app</strong> o{" "}
                        <strong className="text-white">Agregar a la pantalla principal</strong>.
                      </p>
                    </li>
                    <li className="flex items-start gap-3">
                      <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-white/8 text-spray-orange">
                        <Check aria-hidden="true" className="size-4" />
                      </span>
                      <p className="pt-0.5">
                        <strong className="text-white">3.</strong> Confirma en{" "}
                        <strong className="text-spray-orange">Instalar</strong> para ver el icono de{" "}
                        <strong className="text-white">{info.shortName}</strong> en tu teléfono.
                      </p>
                    </li>
                  </ol>
                )}

                {/* Nota sobre sesión guardada */}
                <div className="flex items-start gap-2.5 rounded-xl border border-white/10 bg-black/25 p-3 text-xs leading-relaxed text-gray-300">
                  <ShieldCheck aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-emerald-400" />
                  <p>{guideTab === "ios" ? info.iosSessionNote : info.sessionNote}</p>
                </div>

                {/* Enlace directo útil si están viendo desde computadora u otro navegador */}
                <div className="flex items-center justify-between gap-2 rounded-xl border border-white/8 bg-white/[0.03] px-3 py-2">
                  <span className="truncate font-mono text-[11px] text-gray-300">{shareUrl}</span>
                  <button
                    type="button"
                    onClick={() => void copyAppUrl()}
                    className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-lg border border-white/12 bg-white/5 px-2.5 py-1 text-[11px] font-bold text-gray-200 hover:border-spray-orange hover:text-spray-orange"
                  >
                    {copiedUrl ? <Check className="size-3" /> : <Copy className="size-3" />}
                    {copiedUrl ? "Copiado" : "Copiar"}
                  </button>
                </div>
              </div>

              <div className="border-t border-white/10 px-5 py-3">
                <button
                  type="button"
                  onClick={() => setIsGuideOpen(false)}
                  className="min-h-10 w-full cursor-pointer rounded-xl bg-white/10 text-sm font-bold text-white transition-colors hover:bg-white/15"
                >
                  Entendido
                </button>
              </div>
            </div>
          </div>,
          document.body,
        )}
    </>
  );
};
