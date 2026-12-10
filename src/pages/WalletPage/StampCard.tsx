import { CircleCheck, Gift, ScanLine, Scissors } from "lucide-react";
import { MasterCutsWordmark } from "@/components/MasterCutsWordmark";
import { stampGoal } from "@/lib/visitCard";

export const StampCard = ({ stamps, color }: { stamps: number; color: string }) => {
  const filled = Math.min(stamps, stampGoal);
  const remaining = stampGoal - filled;
  const extra = stamps - filled;

  return (
    <section
      aria-labelledby="wallet-reward-title"
      className="wallet-stamp-card relative flex flex-col overflow-hidden rounded-[1.75rem] border px-5 py-6 sm:px-8 sm:py-7"
    >
      <span key={color} aria-hidden="true" className="wallet-foil-sheen" />

      <div className="flex items-center justify-between gap-4 border-b border-(--card-border)/55 pb-5 sm:pb-6">
        <div
          className="grid shrink-0 justify-items-center font-anton leading-none uppercase"
          role="img"
          aria-label="Logo de Master Cuts"
        >
          <MasterCutsWordmark
            masterClassName="block text-[clamp(2.15rem,5vw,3.25rem)]"
            cutsClassName="block pt-1 text-[clamp(1.25rem,3vw,1.95rem)] tracking-wide"
          />
        </div>
        <div className="text-right">
          <Gift aria-hidden="true" className="mb-1.5 ml-auto size-4 text-(--wallet-accent) sm:size-5" />
          <h2 id="wallet-reward-title" className="text-sm font-bold text-(--wallet-text) sm:text-lg">
            Corte gratis
          </h2>
          <p className="mt-0.5 text-[0.7rem] text-(--card-muted) sm:text-xs">Al juntar {stampGoal} sellos</p>
        </div>
      </div>

      <div className="mt-4 flex items-center justify-between gap-3 sm:mt-5">
        <p className="text-sm font-semibold text-(--card-muted)">Sellos acumulados</p>
        <p className="shrink-0 font-anton text-2xl leading-none tabular-nums sm:text-3xl" aria-live="polite">
          {filled} <span className="text-base text-(--card-muted) sm:text-lg">/ {stampGoal}</span>
        </p>
      </div>

      <ol
        aria-label="Casillas de sellos"
        className="mt-4 mb-5 grid grid-cols-5 gap-x-1.5 gap-y-3 sm:gap-x-3 sm:gap-y-4"
      >
        {Array.from({ length: stampGoal }, (_, index) => {
          const number = index + 1;
          const earned = number <= filled;
          const reward = number === stampGoal;

          return (
            <li key={number} className="relative flex min-w-0 flex-col items-center gap-1 text-center">
              <span
                aria-hidden="true"
                data-earned={earned}
                data-reward={reward}
                className={`wallet-visit-seal relative grid aspect-square w-full max-w-14 shrink-0 place-items-center rounded-full sm:max-w-16 ${earned ? "wallet-stamp-earned" : ""}`}
              >
                {reward ? (
                  <Gift className="size-[44%]" strokeWidth={1.7} />
                ) : earned ? (
                  <Scissors className="size-[44%] -rotate-12" strokeWidth={1.7} />
                ) : (
                  <span className="size-1.5 rounded-full bg-current sm:size-2" />
                )}
              </span>
              <span className="sr-only">
                Sello {number}
                {earned ? ", conseguido" : ", pendiente"}
              </span>
              <span
                aria-hidden="true"
                className="font-mono text-[0.65rem] leading-none font-semibold text-(--card-muted) tabular-nums sm:text-xs"
              >
                {String(number).padStart(2, "0")}
              </span>
              {reward && (
                <span className="text-[0.625rem] leading-tight font-bold text-(--wallet-accent) sm:text-[0.7rem]">
                  Corte gratis
                </span>
              )}
            </li>
          );
        })}
      </ol>

      <div className="mt-auto flex flex-wrap items-center justify-between gap-x-3 gap-y-1 border-t border-(--card-border)/55 pt-3">
        <p
          aria-live="polite"
          className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs leading-relaxed font-semibold text-(--card-muted) sm:text-sm"
        >
          {remaining === 0 && (
            <CircleCheck aria-hidden="true" className="wallet-reward-confirmed size-4 text-(--wallet-accent)" />
          )}
          <span>
            {remaining === 0
              ? "Corte gratis desbloqueado"
              : remaining === 1
                ? "Te falta 1 sello."
                : `Te faltan ${remaining} sellos.`}
          </span>
          {extra > 0 && (
            <span>
              · {extra} {extra === 1 ? "sello adicional" : "sellos adicionales"}
            </span>
          )}
        </p>
        <a
          href="#wallet-qr"
          className="-my-1 inline-flex min-h-11 items-center gap-1.5 rounded-md text-xs font-bold text-(--wallet-accent) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--wallet-accent) md:hidden"
        >
          <ScanLine aria-hidden="true" className="size-4" />
          Mostrar QR
        </a>
      </div>
    </section>
  );
};
