import { memo, useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import {
  ArrowLeft,
  Calendar,
  Check,
  Clock3,
  Copy,
  Gift,
  LogOut,
  QrCode,
  RotateCw,
  ScanLine,
  Scissors,
  Sparkles,
  UserRoundPlus,
} from "lucide-react";
import { QRCodeCanvas } from "qrcode.react";
import { Link } from "react-router";
import { AuthPanel } from "@/components/AuthPanel";
import { hasBookingDraft } from "@/components/BookingForm/bookingDraft";
import { InstallAppButton } from "@/components/InstallAppButton";
import { fetchProfile, signOut, syncAccount, useSession, type Profile } from "@/lib/auth";
import { stampGoal, surpriseRewards } from "@/lib/visitCard";
import { supabase } from "@/supabase/client";
import { InviteFriend } from "./InviteFriend";
import { StampCard } from "./StampCard";
import "./wallet.css";

const formatVisit = new Intl.DateTimeFormat("es-MX", { dateStyle: "medium", timeStyle: "short" });
const BottomQRCode = memo(QRCodeCanvas);

type Stamp = { id: number; amount: number; source: "visit" | "referral" | "adjustment"; created_at: string };
type Redemption = { id: number; reward: string; stamps_used: number; created_at: string };
type Wallet = { profile: Profile; stamps: Stamp[]; redemptions: Redemption[] };
type HistoryEntry = { key: string; label: string; badge: string; date: string; isReward?: boolean };

const steps = [
  {
    icon: ScanLine,
    title: "Voltea y muestra tu QR",
    description: "Al terminar tu corte, pide a tu barbero que escanee tu QR para sumar 1 sello.",
  },
  {
    icon: UserRoundPlus,
    title: "Invita a un amigo",
    description: "Comparte tu enlace y gana 2 sellos con su primera visita.",
  },
  {
    icon: Gift,
    title: "Canjea tu regalo sorpresa",
    description: `Al llegar a ${stampGoal} sellos, ve a tu cita y escanea tu QR en caja para recibir tu premio (cera o corte gratis); al canjearlo tu tarjeta vuelve a 0.`,
  },
];

const loadWallet = async (userId: string): Promise<Wallet> => {
  await syncAccount();
  const [profile, stamps, redemptions] = await Promise.all([
    fetchProfile(userId),
    supabase.from("stamps").select("id, amount, source, created_at").order("created_at", { ascending: false }),
    supabase.from("redemptions").select("id, reward, stamps_used, created_at").order("created_at", { ascending: false }),
  ]);
  if (stamps.error) throw stamps.error;
  if (redemptions.error) throw redemptions.error;
  if (!profile) throw new Error("Perfil no encontrado");
  return { profile, stamps: stamps.data as Stamp[], redemptions: redemptions.data as Redemption[] };
};

const buildHistory = ({ stamps, redemptions }: Wallet): HistoryEntry[] =>
  [
    ...stamps.map(stamp => ({
      key: `stamp-${stamp.id}`,
      label:
        stamp.source === "referral"
          ? "Bono por invitación de amigo"
          : stamp.source === "adjustment"
            ? "Ajuste en caja"
            : "Visita registrada",
      badge:
        stamp.amount < 0
          ? `−${Math.abs(stamp.amount)} ${Math.abs(stamp.amount) === 1 ? "sello" : "sellos"}`
          : `+${stamp.amount} ${stamp.amount === 1 ? "sello" : "sellos"}`,
      date: stamp.created_at,
    })),
    ...redemptions.map(redemption => ({
      key: `redemption-${redemption.id}`,
      label: `Regalo canjeado: ${redemption.reward}`,
      badge: `−${redemption.stamps_used} sellos`,
      date: redemption.created_at,
      isReward: true,
    })),
  ].sort((a, b) => b.date.localeCompare(a.date));

export const WalletPage = () => {
  const { session, isLoading, wasInvalidated, revalidate } = useSession({ verifyOnMount: true });

  // Si el cliente regresa a la pestaña de /wallet con sesión activa, vuelve a comprobar que siga vigente.
  useEffect(() => {
    if (!session) return;
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        void revalidate();
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => document.removeEventListener("visibilitychange", onVisibilityChange);
  }, [session, revalidate]);

  return (
    <div className="wallet min-h-dvh font-sans text-(--wallet-text)">
      <header className="sticky top-0 z-20 border-b border-white/10 bg-[#1a1a1d]/92 backdrop-blur-md">
        <nav
          aria-label="Navegación de la tarjeta"
          className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-2.5 sm:px-8"
        >
          <Link
            to="/"
            aria-label="Master Cuts, inicio"
            className="inline-flex items-center gap-2.5 rounded-md focus-visible:outline-2 focus-visible:outline-(--wallet-accent)"
          >
            <span className="wallet-fill grid size-9 place-items-center rounded-xl shadow-md">
              <Scissors aria-hidden="true" className="size-4 -rotate-12" />
            </span>
            <span className="font-anton text-xl tracking-wider uppercase">Master Cuts</span>
          </Link>

          <div className="flex items-center gap-2 sm:gap-3">
            <InstallAppButton target="main" variant="header" label="Atajo" />
            {session && (
              <button
                type="button"
                onClick={() => void signOut()}
                className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-3 text-xs font-semibold text-(--wallet-muted) transition-colors hover:border-white/25 hover:text-white focus-visible:outline-2 focus-visible:outline-(--wallet-accent) sm:text-sm"
              >
                <LogOut aria-hidden="true" className="size-4" />
                <span className="hidden sm:inline">Cerrar sesión</span>
              </button>
            )}
            <Link
              to="/"
              className="inline-flex min-h-10 items-center gap-1.5 rounded-lg px-2.5 text-xs font-semibold text-(--wallet-muted) transition-colors hover:text-white focus-visible:outline-2 focus-visible:outline-(--wallet-accent) sm:text-sm"
            >
              <ArrowLeft aria-hidden="true" className="size-4" />
              Inicio
            </Link>
          </div>
        </nav>
      </header>

      <main className="mx-auto max-w-5xl px-4 pt-6 pb-14 sm:px-8 sm:pt-10">
        {isLoading ? (
          <p role="status" className="py-16 text-center text-sm text-(--wallet-muted)">
            Verificando tu sesión…
          </p>
        ) : session ? (
          <WalletContent key={session.user.id} session={session} onRevalidate={revalidate} />
        ) : (
          <SignedOutWallet sessionExpired={wasInvalidated} />
        )}
      </main>
    </div>
  );
};

const StepsList = () => (
  <ol className="grid gap-4">
    {steps.map(({ icon: Icon, title, description }) => (
      <li key={title} className="flex items-start gap-3.5">
        <span className="grid size-9 shrink-0 place-items-center rounded-xl bg-(--wallet-soft) text-(--wallet-accent) ring-1 ring-(--wallet-accent)/20">
          <Icon aria-hidden="true" className="size-4" />
        </span>
        <div>
          <h3 className="text-sm font-bold text-(--wallet-text)">{title}</h3>
          <p className="mt-0.5 text-xs leading-relaxed text-(--wallet-muted) sm:text-sm">{description}</p>
        </div>
      </li>
    ))}
  </ol>
);

const HowItWorks = () => (
  <section
    aria-labelledby="wallet-steps-title"
    className="rounded-3xl border border-white/12 bg-(--wallet-surface) p-5 sm:p-6"
  >
    <h2 id="wallet-steps-title" className="mb-4 text-base font-bold tracking-tight sm:text-lg">
      Cómo funciona
    </h2>
    <StepsList />
  </section>
);

const SignedOutWallet = ({ sessionExpired }: { sessionExpired: boolean }) => (
  <div className="space-y-6">
    {sessionExpired && (
      <p
        role="status"
        className="mx-auto max-w-xl rounded-2xl border border-amber-400/35 bg-amber-500/10 px-4 py-3 text-center text-sm text-amber-200"
      >
        Tu sesión anterior venció o ya no es válida. Inicia sesión de nuevo para ver tu tarjeta.
      </p>
    )}
    <div className="text-center">
      <p className="inline-flex items-center gap-1.5 rounded-full border border-(--wallet-accent)/30 bg-(--wallet-accent)/10 px-3 py-1 text-[11px] font-bold tracking-[0.18em] text-(--wallet-accent) uppercase">
        <Sparkles aria-hidden="true" className="size-3.5" />
        Membresía Digital
      </p>
      <h1 className="mt-3 font-anton text-[clamp(2rem,5.5vw,3.4rem)] leading-[1.06] uppercase">
        Tu tarjeta de <span className="text-(--wallet-accent)">visitas</span>
      </h1>
      <p className="mx-auto mt-2 max-w-md text-sm text-(--wallet-muted)">
        Acumula {stampGoal} sellos en tus cortes y desbloquea un regalo sorpresa: cera o corte gratis.
      </p>
    </div>

    <div className="grid gap-4 md:grid-cols-2 lg:gap-5">
      <section
        aria-labelledby="wallet-auth-title"
        className="rounded-3xl border border-white/12 bg-(--wallet-surface) p-5 sm:p-6"
      >
        <h2 id="wallet-auth-title" className="text-lg font-bold">
          Entra para ver tu tarjeta
        </h2>
        <p className="mt-1 mb-4 text-sm text-(--wallet-muted)">
          Tus sellos se guardan en tu cuenta. Si ya reservaste antes, regístrate con el mismo correo.
        </p>
        <AuthPanel redirectPath="/wallet" />
      </section>
      <HowItWorks />
    </div>
  </div>
);

const WalletContent = ({
  session,
  onRevalidate,
}: {
  session: Session;
  onRevalidate: () => Promise<{ session: Session | null; wasInvalidated: boolean }>;
}) => {
  const [wallet, setWallet] = useState<Wallet | null>(null);
  const [hasError, setHasError] = useState(false);
  const [isFlipped, setIsFlipped] = useState(false);
  const [activeTab, setActiveTab] = useState<"guide" | "history" | "invite">("guide");
  const [copiedBottomCode, setCopiedBottomCode] = useState(false);

  const reloadWallet = () => {
    void loadWallet(session.user.id)
      .then(data => setWallet(data))
      .catch(error => console.error("No se pudo actualizar la tarjeta:", error));
  };

  useEffect(() => {
    let ignore = false;
    loadWallet(session.user.id)
      .then(data => {
        if (!ignore) setWallet(data);
      })
      .catch(async error => {
        console.error("No se pudo cargar la tarjeta:", error);
        const validation = await onRevalidate().catch(() => null);
        if (!ignore && (!validation || validation.session)) {
          setHasError(true);
        }
      });

    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        void loadWallet(session.user.id)
          .then(data => {
            if (!ignore) setWallet(data);
          })
          .catch(() => {});
      }
    };
    document.addEventListener("visibilitychange", onVisibilityChange);

    return () => {
      ignore = true;
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [session.user.id, onRevalidate]);

  if (hasError) {
    return (
      <p role="alert" className="rounded-2xl border border-red-500/30 bg-red-500/10 p-4 text-sm">
        No pudimos cargar tu tarjeta. Inténtalo de nuevo más tarde.
      </p>
    );
  }
  if (!wallet) {
    return (
      <p role="status" className="py-16 text-center text-sm text-(--wallet-muted)">
        Cargando tu tarjeta…
      </p>
    );
  }

  const earned = wallet.stamps.reduce((total, stamp) => total + stamp.amount, 0);
  const spent = wallet.redemptions.reduce((total, redemption) => total + redemption.stamps_used, 0);
  const balance = Math.max(earned - spent, 0);
  const history = buildHistory(wallet);
  const pendingBooking = hasBookingDraft();
  const firstName = wallet.profile.full_name.trim().split(/\s+/)[0];

  const handleToggleFlip = () => {
    setIsFlipped(flipped => {
      // Al regresar del QR a los sellos, recarga el saldo por si el barbero acaba de sellar o canjear.
      if (flipped) reloadWallet();
      return !flipped;
    });
  };

  const rewardReady = balance >= stampGoal;

  return (
    <div className="mx-auto max-w-2xl space-y-9 sm:space-y-11">
      {pendingBooking && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-(--wallet-accent)/40 bg-(--wallet-surface) p-4">
          <div className="flex items-center gap-3">
            <span className="grid size-10 shrink-0 place-items-center rounded-xl bg-(--wallet-soft) text-(--wallet-accent)">
              <Calendar aria-hidden="true" className="size-5" />
            </span>
            <div>
              <p className="text-sm font-bold">Tienes una cita lista para confirmar</p>
              <p className="text-xs text-(--wallet-muted)">Tus servicios, fecha y hora siguen guardados.</p>
            </div>
          </div>
          <Link
            to="/"
            className="wallet-fill inline-flex min-h-10 items-center gap-2 rounded-xl px-4 text-xs font-bold transition-opacity hover:opacity-90 sm:text-sm"
          >
            Continuar con mi cita →
          </Link>
        </div>
      )}

      {/* Encabezado */}
      <div className="flex flex-col items-center gap-2 text-center">
        <p className="text-xs font-bold tracking-[0.22em] text-(--wallet-secondary) uppercase">
          {firstName ? `Hola, ${firstName}` : "Tarjeta Digital"}
        </p>
        <h1 className="font-anton text-[clamp(2rem,5.2vw,3.3rem)] leading-[1.06] uppercase">
          Mi tarjeta de <span className="text-(--wallet-accent)">visitas</span>
        </h1>
      </div>

      {/* Escenario principal: Tarjeta de crédito 3D volteable (Oro Negro) */}
      <div className="flex flex-col items-center gap-4">
        <StampCard
          stamps={balance}
          cardCode={wallet.profile.card_code}
          holderName={wallet.profile.full_name}
          isFlipped={isFlipped}
          onToggleFlip={handleToggleFlip}
        />

        {rewardReady && (
          <section
            role="status"
            aria-label="Premio listo para canjear"
            className="w-full max-w-[30.5rem] rounded-2xl border border-[#ecc978]/50 bg-gradient-to-br from-[#2a2217] via-[#241e18] to-[#1e1b18] p-4 text-center shadow-[0_14px_34px_-14px_rgba(236,201,120,0.4)] sm:p-5"
          >
            <div className="mx-auto mb-2 grid size-10 place-items-center rounded-full bg-[#ecc978]/15 text-[#ecc978]">
              <Gift aria-hidden="true" className="size-5" />
            </div>
            <h2 className="text-base font-bold text-white sm:text-lg">¡Llegaste a los {stampGoal} sellos!</h2>
            <p className="mt-1 text-xs leading-relaxed text-(--wallet-muted) sm:text-sm">
              Ve a tu cita y pide que escaneen tu código QR para recibir tu premio sorpresa. Al canjearlo, tu tarjeta se
              reiniciará a <strong className="text-white">0 sellos</strong>.
            </p>
            <div className="mt-3.5 flex flex-wrap items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => setIsFlipped(true)}
                className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-xl bg-(--wallet-accent) px-4 text-xs font-bold text-(--wallet-on-accent) transition-opacity hover:opacity-90 sm:text-sm"
              >
                <QrCode aria-hidden="true" className="size-4" />
                Mostrar mi QR
              </button>
              <Link
                to="/"
                className="inline-flex min-h-10 items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-4 text-xs font-bold text-white transition-colors hover:border-(--wallet-accent) hover:text-(--wallet-accent) sm:text-sm"
              >
                Agendar cita →
              </Link>
            </div>
          </section>
        )}

        {/* Botón principal QR para voltear + recordatorio de premios */}
        <div className="flex flex-col items-center gap-3">
          <button
            type="button"
            onClick={handleToggleFlip}
            className="inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-full border border-(--wallet-accent)/55 bg-(--wallet-surface) px-6 text-xs font-bold tracking-wide text-(--wallet-text) uppercase shadow-lg transition-all hover:border-(--wallet-accent) hover:bg-(--wallet-soft) focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--wallet-accent) sm:text-sm"
          >
            {isFlipped ? (
              <>
                <RotateCw aria-hidden="true" className="size-4 text-(--wallet-accent)" />
                Voltear tarjeta · Ver sellos
              </>
            ) : (
              <>
                <QrCode aria-hidden="true" className="size-4 text-(--wallet-accent)" />
                QR · Voltear tarjeta
              </>
            )}
          </button>

          <div className="flex flex-wrap items-center justify-center gap-1.5 text-xs text-(--wallet-muted)">
            <Gift aria-hidden="true" className="size-3.5 text-(--wallet-secondary)" />
            <span>Regalo sorpresa al sello {stampGoal}:</span>
            {surpriseRewards.map(reward => (
              <span
                key={reward}
                className="rounded-full border border-(--wallet-secondary)/40 bg-(--wallet-secondary)/12 px-2.5 py-0.5 font-bold text-(--wallet-secondary)"
              >
                {reward}
              </span>
            ))}
          </div>
        </div>
      </div>

      {/* Panel organizado por pestañas para evitar bloques repetidos y amontonados */}
      <section aria-label="Detalles de tu tarjeta" className="rounded-3xl border border-white/10 bg-(--wallet-surface) p-5 sm:p-7">
        <div role="tablist" aria-label="Secciones de la tarjeta" className="grid grid-cols-3 gap-1 rounded-2xl bg-black/25 p-1">
          {[
            { id: "guide" as const, label: "Cómo funciona", icon: Sparkles },
            { id: "history" as const, label: "Historial", icon: Clock3 },
            { id: "invite" as const, label: "Invitar +2", icon: UserRoundPlus },
          ].map(({ id, label, icon: Icon }) => {
            const active = activeTab === id;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setActiveTab(id)}
                className={`inline-flex min-h-10 cursor-pointer items-center justify-center gap-1.5 rounded-xl px-2 text-xs font-bold transition-colors sm:text-sm ${
                  active
                    ? "bg-(--wallet-soft) text-(--wallet-accent) shadow-sm ring-1 ring-(--wallet-accent)/30"
                    : "text-(--wallet-muted) hover:text-white"
                }`}
              >
                <Icon aria-hidden="true" className="hidden size-3.5 shrink-0 sm:block" />
                <span className="truncate">{label}</span>
              </button>
            );
          })}
        </div>

        <div className="mt-6">
          {activeTab === "history" && (
            <div>
              {history.length === 0 ? (
                <p className="py-4 text-center text-sm text-(--wallet-muted)">
                  Aún no hay visitas registradas. Al terminar tu próxima cita, muestra tu QR a tu barbero.
                </p>
              ) : (
                <ul className="divide-y divide-white/8">
                  {history.map(entry => (
                    <li
                      key={entry.key}
                      className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 py-3.5 text-sm first:pt-0 last:pb-0"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-(--wallet-text)">{entry.label}</span>
                        <span
                          className={`rounded-full px-2.5 py-0.5 text-xs font-bold whitespace-nowrap ${
                            entry.isReward
                              ? "bg-white/10 text-(--wallet-text)"
                              : "bg-(--wallet-accent)/12 text-(--wallet-accent)"
                          }`}
                        >
                          {entry.badge}
                        </span>
                      </div>
                      <time className="text-xs text-(--wallet-muted)" dateTime={entry.date}>
                        {formatVisit.format(new Date(entry.date))}
                      </time>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {activeTab === "invite" && <InviteFriend key={wallet.profile.card_code} code={wallet.profile.card_code} />}

          {activeTab === "guide" && <StepsList />}
        </div>
      </section>

      {/* Código QR limpio y siempre accesible hasta abajo */}
      <section
        id="wallet-qr"
        aria-labelledby="wallet-bottom-qr-title"
        className="flex flex-col items-center gap-6 rounded-3xl border border-white/10 bg-(--wallet-surface) p-6 text-center sm:flex-row sm:justify-between sm:p-7 sm:text-left"
      >
        <div className="space-y-2.5 sm:max-w-xs">
          <h2 id="wallet-bottom-qr-title" className="text-lg font-bold text-white sm:text-xl">
            Muestra tu QR en caja
          </h2>
          <p className="text-xs leading-relaxed text-(--wallet-muted) sm:text-sm">
            Pídele a tu barbero que lo escanee al terminar tu corte para sumar tu sello o canjear tu regalo.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-2 pt-2 sm:justify-start">
            <span className="rounded-xl border border-white/12 bg-black/35 px-3.5 py-2 font-mono text-sm font-bold tracking-[0.22em] text-(--wallet-accent)">
              {wallet.profile.card_code}
            </span>
            <button
              type="button"
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(wallet.profile.card_code);
                  setCopiedBottomCode(true);
                  setTimeout(() => setCopiedBottomCode(false), 1800);
                } catch {
                  // Silencioso si el portapapeles no está disponible.
                }
              }}
              className="inline-flex min-h-10 cursor-pointer items-center gap-1.5 rounded-xl border border-white/12 bg-white/5 px-3.5 text-xs font-bold text-(--wallet-text) transition-colors hover:border-(--wallet-accent) hover:text-(--wallet-accent)"
            >
              {copiedBottomCode ? <Check className="size-4 text-(--wallet-accent)" /> : <Copy className="size-4" />}
              {copiedBottomCode ? "Copiado" : "Copiar"}
            </button>
          </div>
        </div>

        <figure className="shrink-0">
          <div className="rounded-2xl bg-white p-3.5 shadow-[0_18px_36px_-14px_rgba(0,0,0,0.8)]">
            <BottomQRCode
              value={wallet.profile.card_code}
              size={164}
              marginSize={2}
              role="img"
              aria-label={`Código QR de tu tarjeta ${wallet.profile.card_code}`}
              className="!h-auto !max-w-full"
            />
          </div>
        </figure>
      </section>
    </div>
  );
};
