import { memo, useEffect, useState } from "react";
import { ArrowLeft, Check, Clock3, Gift, ScanLine, Scissors, Stamp, UserRoundPlus } from "lucide-react";
import { QRCodeCanvas } from "qrcode.react";
import { Link } from "react-router";
import {
  cardStorageKey,
  countStamps,
  createVisitCard,
  readVisitCard,
  stampGoal,
  storeVisitCard,
} from "@/lib/visitCard";
import { InviteFriend } from "./InviteFriend";
import { StampCard } from "./StampCard";
import "./wallet.css";

const formatVisit = new Intl.DateTimeFormat("es-MX", { dateStyle: "medium", timeStyle: "short" });
const WalletQRCode = memo(QRCodeCanvas);
const colorStorageKey = "master-cuts:visit-card-color";
const colors = [
  { value: "brand", name: "Master Cuts", swatch: "wallet-brand-swatch" },
  { value: "green", name: "Verde lima", swatch: "bg-[#d7fa76]" },
  { value: "blue", name: "Azul eléctrico", swatch: "bg-electric-blue" },
] as const;
type CardColor = (typeof colors)[number]["value"];

const readColor = (): CardColor => {
  try {
    const stored = localStorage.getItem(colorStorageKey);
    return colors.find(option => option.value === stored)?.value ?? "brand";
  } catch {
    return "brand";
  }
};

const steps = [
  {
    icon: ScanLine,
    title: "Escanea tu QR",
    description: "Cada corte registrado suma 1 sello.",
  },
  {
    icon: UserRoundPlus,
    title: "Invita a un amigo",
    description: "Gana 2 sellos con su primera visita.",
  },
  {
    icon: Gift,
    title: "Canjea tu corte gratis",
    description: `Al reunir ${stampGoal} sellos, muestra tu tarjeta en caja.`,
  },
];

export const WalletPage = () => {
  const [card, setCard] = useState(() => readVisitCard() ?? createVisitCard());
  const [color, setColor] = useState(readColor);
  const stamps = countStamps(card);
  const isComplete = stamps >= stampGoal;

  useEffect(() => {
    if (!readVisitCard()) storeVisitCard(card);
  }, [card]);

  useEffect(() => {
    const syncCard = (event: StorageEvent) => {
      if (event.key !== cardStorageKey) return;
      const storedCard = readVisitCard();
      if (storedCard) setCard(storedCard);
    };

    window.addEventListener("storage", syncCard);
    return () => window.removeEventListener("storage", syncCard);
  }, []);

  const simulateVisit = (stamps: 1 | 2) => {
    const current = readVisitCard() ?? card;
    if (countStamps(current) >= stampGoal) return;
    const updatedCard = { ...current, visits: [{ date: new Date().toISOString(), stamps }, ...current.visits] };
    storeVisitCard(updatedCard);
    setCard(updatedCard);
  };

  const chooseColor = (nextColor: CardColor) => {
    setColor(nextColor);
    try {
      localStorage.setItem(colorStorageKey, nextColor);
    } catch {
      // El color se puede cambiar aunque el navegador bloquee el almacenamiento.
    }
  };

  return (
    <div data-color={color} className="wallet min-h-screen bg-(--wallet-background) font-sans text-(--wallet-text)">
      <header className="border-b border-white/10">
        <nav
          aria-label="Navegación de la tarjeta"
          className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-2.5 sm:px-8"
        >
          <Link
            to="/"
            aria-label="Master Cuts, inicio"
            className="inline-flex items-center gap-2.5 rounded-md focus-visible:outline-2 focus-visible:outline-(--wallet-accent)"
          >
            <span className="wallet-fill grid size-9 place-items-center rounded-lg">
              <Scissors aria-hidden="true" className="size-4 -rotate-12" />
            </span>
            <span className="font-anton text-xl tracking-wider uppercase">Master Cuts</span>
          </Link>
          <Link
            to="/"
            className="inline-flex min-h-11 items-center gap-2 rounded-md text-sm font-semibold text-(--wallet-muted) transition-colors hover:text-white focus-visible:outline-2 focus-visible:outline-(--wallet-accent)"
          >
            <ArrowLeft aria-hidden="true" className="size-4" />
            Inicio
          </Link>
        </nav>
      </header>

      <main className="mx-auto max-w-6xl px-4 pt-7 pb-12 sm:px-8 sm:pt-10">
        <div className="mb-5 flex flex-wrap items-end justify-between gap-x-4 gap-y-4 sm:mb-7">
          <h1 className="font-anton text-[clamp(2.1rem,5.2vw,3.5rem)] leading-[1.08] uppercase">
            Mi tarjeta de <span className="text-(--wallet-accent)">visitas</span>
          </h1>
          <fieldset>
            <legend className="mb-1.5 text-xs font-semibold text-(--wallet-muted)">Color de la tarjeta</legend>
            <div className="flex flex-wrap gap-1.5 sm:gap-2">
              {colors.map(option => (
                <label key={option.value} className="relative cursor-pointer">
                  <input
                    type="radio"
                    name="wallet-color"
                    value={option.value}
                    checked={color === option.value}
                    onChange={() => chooseColor(option.value)}
                    className="peer sr-only"
                  />
                  <span className="inline-flex min-h-11 items-center gap-1.5 rounded-full border border-white/15 px-2.5 text-xs font-bold text-(--wallet-muted) transition-colors peer-checked:border-(--wallet-accent)/50 peer-checked:bg-(--wallet-surface) peer-checked:text-(--wallet-text) peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-(--wallet-accent) hover:text-white sm:gap-2 sm:px-3">
                    <span aria-hidden="true" className={`size-2.5 rounded-full ${option.swatch}`} />
                    {option.name}
                  </span>
                </label>
              ))}
            </div>
          </fieldset>
        </div>

        <div className="grid gap-4 md:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] lg:gap-5">
          <StampCard stamps={stamps} color={color} />

          <section
            id="wallet-qr"
            aria-labelledby="wallet-qr-title"
            tabIndex={-1}
            className="flex scroll-mt-4 flex-col rounded-3xl border border-white/10 bg-(--wallet-surface) p-5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--wallet-accent) sm:p-6"
          >
            <div className="flex items-center gap-3">
              <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-(--wallet-soft) text-(--wallet-accent)">
                <ScanLine aria-hidden="true" className="size-5" />
              </span>
              <div>
                <h2 id="wallet-qr-title" className="text-lg font-bold">
                  Tu código QR
                </h2>
                <p className="mt-1 text-xs leading-snug font-semibold text-(--wallet-muted) sm:text-sm">
                  Pide que lo escaneen en caja después de cada corte.
                </p>
              </div>
            </div>

            <figure className="mt-4 flex flex-1 flex-col items-center justify-center gap-3 rounded-2xl bg-(--wallet-background)/55 px-4 py-4 sm:mt-5 sm:py-6">
              <div className="inline-flex max-w-full rounded-2xl bg-white p-1.5">
                <WalletQRCode
                  value={card.code}
                  size={184}
                  marginSize={4}
                  role="img"
                  aria-label="Código QR de la tarjeta de demostración"
                  className="!h-auto !max-w-full"
                />
              </div>
              <figcaption className="font-mono text-xs tracking-widest break-all text-(--wallet-text)/85">
                {card.code}
              </figcaption>
            </figure>
          </section>

          <section
            aria-labelledby="wallet-steps-title"
            className="rounded-3xl border border-white/10 bg-(--wallet-surface) p-5 sm:p-6"
          >
            <h2 id="wallet-steps-title" className="text-lg font-bold">
              Cómo funciona
            </h2>
            <ol className="mt-3 grid gap-3">
              {steps.map(({ icon: Icon, title, description }) => (
                <li key={title} className="flex items-start gap-3">
                  <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-(--wallet-soft) text-(--wallet-accent)">
                    <Icon aria-hidden="true" className="size-4" />
                  </span>
                  <div>
                    <h3 className="text-sm font-bold">{title}</h3>
                    <p className="mt-0.5 text-xs leading-relaxed text-(--wallet-muted) sm:text-sm">{description}</p>
                  </div>
                </li>
              ))}
            </ol>
          </section>

          <InviteFriend key={card.code} code={card.code} />

          <section
            aria-labelledby="wallet-history-title"
            className="rounded-3xl border border-white/10 bg-(--wallet-surface) p-5 sm:p-6 md:col-span-2"
          >
            <h2 id="wallet-history-title" className="flex items-center gap-2.5 text-base font-bold">
              <Clock3 aria-hidden="true" className="size-4 text-(--wallet-accent)" />
              Historial de visitas
            </h2>
            {card.visits.length === 0 ? (
              <p className="mt-3 text-sm text-(--wallet-muted)">Aún no hay visitas registradas.</p>
            ) : (
              <ul className="mt-3 divide-y divide-white/10">
                {card.visits.map((visit, index) => (
                  <li
                    key={card.visits.length - index}
                    className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3 text-sm last:pb-0"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-semibold">
                        {visit.stamps === 2 ? "Visita de un amigo" : "Visita de prueba"}
                      </span>
                      {visit.stamps === 2 && (
                        <span className="rounded-full bg-(--wallet-accent)/10 px-2 py-1 text-xs font-bold whitespace-nowrap text-(--wallet-accent)">
                          +2 sellos
                        </span>
                      )}
                    </div>
                    <time className="text-xs text-(--wallet-muted) sm:text-sm" dateTime={visit.date}>
                      {formatVisit.format(new Date(visit.date))}
                    </time>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <aside
            aria-labelledby="wallet-demo-title"
            className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-dashed border-white/15 px-4 py-3 sm:px-5 md:col-span-2"
          >
            <div>
              <h2 id="wallet-demo-title" className="text-sm font-bold">
                Modo demo
              </h2>
              <p className="mt-1 text-xs text-(--wallet-muted)">Los sellos de prueba se guardan en este navegador.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => simulateVisit(1)}
                disabled={isComplete}
                className="wallet-demo-button inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/15 px-3 text-xs font-bold sm:text-sm"
              >
                {isComplete ? (
                  <Check aria-hidden="true" className="size-4" />
                ) : (
                  <Stamp aria-hidden="true" className="size-4" />
                )}
                {isComplete ? "Demo completada" : "Simular visita"}
              </button>
              <button
                type="button"
                onClick={() => simulateVisit(2)}
                disabled={isComplete}
                className="wallet-demo-button inline-flex min-h-11 items-center gap-2 rounded-xl border border-white/15 px-3 text-xs font-bold sm:text-sm"
              >
                <UserRoundPlus aria-hidden="true" className="size-4" />
                Simular visita de un amigo
              </button>
            </div>
          </aside>
        </div>
      </main>
    </div>
  );
};
