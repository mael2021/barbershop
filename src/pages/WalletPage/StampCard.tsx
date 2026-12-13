import { memo, useState } from "react";
import { Check, CircleCheck, Copy, Gift, QrCode, RotateCw, Wifi } from "lucide-react";
import { QRCodeCanvas } from "qrcode.react";
import { MasterCutsWordmark } from "@/components/MasterCutsWordmark";
import { stampGoal } from "@/lib/visitCard";

const WalletQRCode = memo(QRCodeCanvas);

// Sello de corona acuñada para cada visita completada (reemplaza la tijera)
const CrownSealIcon = () => (
  <svg aria-hidden="true" viewBox="0 0 24 24" className="size-[52%]" fill="currentColor">
    <path d="M3.5 17.5h17a1 1 0 0 1 0 2h-17a1 1 0 0 1 0-2zm-.45-2.1L2 7.8a.9.9 0 0 1 1.48-.8L7.7 10.6 11.2 5a.95.95 0 0 1 1.6 0l3.5 5.6 4.22-3.6a.9.9 0 0 1 1.48.8l-1.05 7.6a1 1 0 0 1-.99.86H4.04a1 1 0 0 1-.99-.86z" />
  </svg>
);

// Chip EMV metálico decorativo estilo tarjeta bancaria premium
const MetallicChip = () => (
  <svg
    aria-hidden="true"
    viewBox="0 0 46 34"
    className="h-6 w-8 shrink-0 rounded-[5px] shadow-[inset_0_1px_1px_rgba(255,255,255,0.45),0_2px_5px_rgba(0,0,0,0.45)] sm:h-8 sm:w-11 sm:rounded-[6px]"
  >
    <defs>
      <linearGradient id="mc-emv-chip" x1="0%" y1="0%" x2="100%" y2="100%">
        <stop offset="0%" stopColor="var(--chip-light)" />
        <stop offset="50%" stopColor="var(--chip-mid)" />
        <stop offset="100%" stopColor="var(--chip-dark)" />
      </linearGradient>
    </defs>
    <rect width="46" height="34" rx="5" fill="url(#mc-emv-chip)" />
    <g stroke="rgba(20,16,10,0.42)" strokeWidth="1.2" fill="none">
      <path d="M0 12h15M0 22h15M31 12h15M31 22h15M15 0v34M31 0v34" />
      <rect x="15" y="9" width="16" height="16" rx="2.5" />
    </g>
  </svg>
);

interface StampCardProps {
  stamps: number;
  cardCode: string;
  holderName?: string;
  isFlipped: boolean;
  onToggleFlip: () => void;
}

export const StampCard = ({
  stamps,
  cardCode,
  holderName,
  isFlipped,
  onToggleFlip,
}: StampCardProps) => {
  const [copiedCode, setCopiedCode] = useState(false);
  const filled = Math.min(stamps, stampGoal);
  const remaining = stampGoal - filled;
  const progress = Math.min((filled / stampGoal) * 100, 100);
  const displayName = (holderName?.trim() || "CLIENTE").toUpperCase();

  const copyCardCode = async (event: React.MouseEvent) => {
    event.stopPropagation();
    try {
      await navigator.clipboard.writeText(cardCode);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 1800);
    } catch {
      // Silencioso si el portapapeles no está disponible.
    }
  };

  return (
    <div className="wallet-card-stage mx-auto w-full max-w-[30.5rem]">
      <div className="wallet-card-inner" data-flipped={isFlipped}>
        {/* ======================== CARA FRONTAL (PROPORCIÓN TARJETA DE CRÉDITO 1.586:1 · ORO NEGRO) ======================== */}
        <section
          aria-labelledby="wallet-reward-title"
          aria-hidden={isFlipped}
          onClick={() => {
            if (!isFlipped) onToggleFlip();
          }}
          className={`wallet-card-face wallet-card-front wallet-credit-card relative flex min-h-[14.5rem] cursor-pointer flex-col justify-between overflow-hidden rounded-[1.45rem] border px-4 py-3.5 text-(--card-text) select-none sm:aspect-[1.586/1] sm:rounded-[1.6rem] sm:px-6 sm:py-5 ${
            isFlipped ? "pointer-events-none" : ""
          }`}
        >
          <span aria-hidden="true" className="wallet-foil-sheen" />

          {/* Fila superior: Chip EMV + Marca + Contactless + Botón QR */}
          <div className="flex items-center justify-between gap-2">
            <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
              <MetallicChip />
              <div
                className="wallet-brand-motion min-w-0 font-anton leading-none uppercase"
                role="img"
                aria-label="Logo de Master Cuts"
              >
                <MasterCutsWordmark
                  masterClassName="animate-gradient-shift bg-size-[300%_300%] text-xl tracking-wide sm:text-2xl"
                  cutsClassName="wallet-metal-text wallet-cuts-shimmer ml-1 text-sm tracking-wider sm:text-base"
                />
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-2">
              <Wifi aria-hidden="true" className="hidden size-4 rotate-90 text-(--card-muted)/70 sm:block" />
              <button
                type="button"
                tabIndex={isFlipped ? -1 : 0}
                onClick={event => {
                  event.stopPropagation();
                  onToggleFlip();
                }}
                aria-label="Voltear tarjeta para ver código QR"
                className="inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-full border border-(--card-accent)/45 bg-black/40 px-2.5 text-[11px] font-bold tracking-wide text-(--card-accent) uppercase backdrop-blur-sm transition-colors hover:bg-(--card-accent)/15 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--card-accent) sm:min-h-9 sm:px-3 sm:text-xs"
              >
                <QrCode aria-hidden="true" className="size-3.5" />
                <span>QR</span>
              </button>
            </div>
          </div>

          {/* Centro: barra de progreso + 10 sellos en 2x5 compactos */}
          <div className="my-2.5 sm:my-3">
            <div className="mb-2 flex items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <h2
                  id="wallet-reward-title"
                  className="text-[0.62rem] font-bold tracking-[0.18em] text-(--card-muted) uppercase sm:text-[0.68rem]"
                >
                  Sellos · Regalo sorpresa
                </h2>
                <div className="hidden h-1.5 w-20 overflow-hidden rounded-full bg-white/10 min-[400px]:block sm:w-24">
                  <div
                    className="wallet-card-fill h-full rounded-full transition-all duration-500"
                    style={{ width: `${progress}%` }}
                  />
                </div>
              </div>
              <p className="shrink-0 font-anton text-lg leading-none tabular-nums sm:text-2xl" aria-live="polite">
                <span className="text-(--card-text)">{filled}</span>
                <span className="text-xs text-(--card-muted) sm:text-sm"> / {stampGoal}</span>
              </p>
            </div>

            <ol aria-label="Casillas de sellos" className="grid grid-cols-5 gap-x-2 gap-y-2 sm:gap-x-3 sm:gap-y-2.5">
              {Array.from({ length: stampGoal }, (_, index) => {
                const number = index + 1;
                const earned = number <= filled;
                const reward = number === stampGoal;

                return (
                  <li key={number} className="flex min-w-0 flex-col items-center justify-center">
                    <span
                      aria-hidden="true"
                      data-earned={earned}
                      data-reward={reward}
                      className={`wallet-visit-seal relative grid size-9 shrink-0 place-items-center rounded-full sm:size-11 ${
                        earned ? "wallet-stamp-earned" : ""
                      }`}
                    >
                      {reward ? (
                        <Gift className="size-[44%]" strokeWidth={1.8} />
                      ) : earned ? (
                        <CrownSealIcon />
                      ) : (
                        <span className="font-mono text-[0.62rem] font-semibold opacity-75 tabular-nums sm:text-[0.7rem]">
                          {String(number).padStart(2, "0")}
                        </span>
                      )}
                    </span>
                    <span className="sr-only">
                      Sello {number}
                      {earned ? ", conseguido" : ", pendiente"}
                    </span>
                  </li>
                );
              })}
            </ol>
          </div>

          {/* Pie estilo tarjeta bancaria: Titular + Código + Estado */}
          <div className="flex items-end justify-between gap-3 border-t border-white/10 pt-2.5 sm:pt-3">
            <div className="min-w-0">
              <p className="text-[0.54rem] font-semibold tracking-[0.22em] text-(--card-muted)/75 uppercase">
                Titular
              </p>
              <div className="mt-0.5 flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5">
                <p className="wallet-metal-text wallet-holder-motion max-w-full truncate text-xs font-bold tracking-[0.12em] sm:text-sm">
                  {displayName}
                </p>
                <p className="wallet-embossed font-mono text-[0.72rem] font-bold tracking-[0.2em] text-(--card-accent) sm:text-xs">
                  {cardCode}
                </p>
              </div>
            </div>

            <div className="flex shrink-0 flex-col items-end text-right">
              <p
                aria-live="polite"
                className="inline-flex items-center gap-1 text-[0.72rem] leading-tight font-semibold text-(--card-text) sm:text-xs"
              >
                {remaining === 0 && (
                  <CircleCheck aria-hidden="true" className="wallet-reward-confirmed size-3.5 text-(--card-accent)" />
                )}
                <span>
                  {remaining === 0
                    ? "¡Premio listo!"
                    : remaining === 1
                      ? "Falta 1 sello"
                      : `Faltan ${remaining} sellos`}
                </span>
              </p>
              {remaining === 0 ? (
                <span className="mt-0.5 text-[0.65rem] font-semibold text-(--card-accent)">Escanea tu QR en caja</span>
              ) : (
                <span className="mt-0.5 inline-flex items-center gap-1 text-[0.65rem] text-(--card-muted)/80">
                  <RotateCw aria-hidden="true" className="size-2.5" />
                  Toca para voltear
                </span>
              )}
            </div>
          </div>
        </section>

        {/* ======================== REVERSO (BANDA MAGNÉTICA + QR · ORO NEGRO) ======================== */}
        <section
          aria-labelledby="wallet-qr-back-title"
          aria-hidden={!isFlipped}
          onClick={() => {
            if (isFlipped) onToggleFlip();
          }}
          className={`wallet-card-face wallet-card-back wallet-credit-card relative flex min-h-[14.5rem] cursor-pointer flex-col justify-between overflow-hidden rounded-[1.45rem] border pb-3.5 text-(--card-text) select-none sm:aspect-[1.586/1] sm:rounded-[1.6rem] sm:pb-5 ${
            !isFlipped ? "pointer-events-none" : ""
          }`}
        >
          {/* Banda magnética superior */}
          <div>
            <div className="wallet-magstripe mt-3.5 h-7 w-full sm:mt-4 sm:h-9" aria-hidden="true" />
            <div className="flex items-center justify-between px-4 pt-1.5 text-[0.54rem] font-semibold tracking-[0.22em] text-(--card-muted)/65 uppercase sm:px-6">
              <span>Master Cuts Barbería</span>
            </div>
          </div>

          {/* Cuerpo horizontal compacto: QR a la izquierda, datos a la derecha */}
          <div className="flex items-center gap-3.5 px-4 py-2 sm:gap-5 sm:px-6">
            <div
              onClick={event => event.stopPropagation()}
              className="shrink-0 rounded-xl bg-white p-2 shadow-[0_12px_26px_-8px_rgba(0,0,0,0.8)] ring-1 ring-white/40 sm:rounded-2xl sm:p-2.5"
            >
              <WalletQRCode
                value={cardCode}
                size={128}
                marginSize={2}
                role="img"
                aria-label={`Código QR de tu tarjeta ${cardCode}`}
                className="!size-24 sm:!size-28"
              />
            </div>

            <div className="flex min-w-0 flex-1 flex-col items-start text-left">
              <h2 id="wallet-qr-back-title" className="text-sm font-bold text-(--card-text) sm:text-base">
                Código QR
              </h2>
              <p className="mt-0.5 text-[0.7rem] leading-snug text-(--card-muted) sm:text-xs">
                Muéstralo a tu barbero para registrar tu visita o canjear tu regalo.
              </p>

              <div className="mt-2.5 flex items-center gap-1.5">
                <span className="wallet-embossed rounded-md border border-white/15 bg-black/45 px-2.5 py-1 font-mono text-xs font-bold tracking-[0.22em] text-(--card-accent) sm:text-sm">
                  {cardCode}
                </span>
                <button
                  type="button"
                  tabIndex={isFlipped ? 0 : -1}
                  onClick={event => void copyCardCode(event)}
                  aria-label="Copiar código de tarjeta"
                  className="inline-flex size-8 cursor-pointer items-center justify-center rounded-md border border-white/15 bg-black/35 text-(--card-text) transition-colors hover:border-(--card-accent) hover:text-(--card-accent)"
                >
                  {copiedCode ? <Check className="size-3.5 text-(--card-accent)" /> : <Copy className="size-3.5" />}
                </button>
              </div>
            </div>
          </div>

          {/* Pie del reverso */}
          <div className="flex items-center justify-between gap-2 border-t border-white/10 px-4 pt-2 sm:px-6 sm:pt-2.5">
            <span className="wallet-metal-text wallet-holder-motion max-w-full truncate text-[0.62rem] font-bold tracking-[0.14em] uppercase">
              {displayName}
            </span>
            <button
              type="button"
              tabIndex={isFlipped ? 0 : -1}
              onClick={event => {
                event.stopPropagation();
                onToggleFlip();
              }}
              className="inline-flex min-h-8 shrink-0 cursor-pointer items-center gap-1.5 rounded-full border border-white/15 bg-black/35 px-3 text-[11px] font-bold text-(--card-text) transition-colors hover:border-(--card-accent) hover:text-(--card-accent) sm:text-xs"
            >
              <RotateCw aria-hidden="true" className="size-3" />
              Ver sellos
            </button>
          </div>
        </section>
      </div>
    </div>
  );
};
