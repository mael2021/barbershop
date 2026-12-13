import { useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { Gift, Lock, LogOut, Mail, Phone, QrCode, UserRound } from "lucide-react";
import { AuthPanel, type AuthMode } from "@/components/AuthPanel";
import { signOut } from "@/lib/auth";

export type PendingSignupContact = { email: string; name: string; phone: string };

interface AccountChoiceProps {
  session: Session | null;
  authMode: AuthMode | null;
  holderName?: string;
  holderPhone?: string;
  hasCompleteContact?: boolean;
  onAuthModeChange: (mode: AuthMode | null) => void;
  onBeforeRedirect: () => void;
  onSignedOut: () => void;
  onContinueAsGuestWithContact?: (contact: PendingSignupContact) => void;
}

const getInitials = (name?: string, email?: string) => {
  const parts = (name ?? "").trim().split(/\s+/).filter(Boolean);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (email ?? "MC").slice(0, 2).toUpperCase();
};

export const StampReminderBanner = () => (
  <div
    role="note"
    className="flex items-start gap-3 rounded-2xl border border-spray-orange/25 bg-spray-orange/[0.07] px-3.5 py-3 text-xs leading-relaxed text-gray-200 sm:items-center sm:px-4 sm:text-[13px]"
  >
    <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-spray-orange/15 text-spray-orange">
      <QrCode aria-hidden="true" className="size-4" />
    </span>
    <p>
      <strong className="font-bold text-white">¡No olvides tu sello!</strong> Al finalizar tu cita, pídele a tu barbero
      que <strong className="text-spray-orange">escanee tu QR</strong> o{" "}
      <strong className="text-spray-orange">registre tu visita</strong> para sumar sellos hacia tu regalo sorpresa.
    </p>
  </div>
);

// Encabezado del paso final:
// - Con sesión: tarjeta unificada con titular, correo, teléfono y botón para cerrar sesión.
// - En modo login/registro: muestra únicamente el acceso (sin el formulario de invitado debajo).
// - Sin sesión: ofrece iniciar sesión o crear cuenta antes del formulario de invitado.
export const AccountChoice = ({
  session,
  authMode,
  holderName,
  holderPhone,
  hasCompleteContact = false,
  onAuthModeChange,
  onBeforeRedirect,
  onSignedOut,
  onContinueAsGuestWithContact,
}: AccountChoiceProps) => {
  const [pendingContact, setPendingContact] = useState<PendingSignupContact | null>(null);

  const handleSignOut = async () => {
    await signOut();
    onSignedOut();
  };

  if (session) {
    const email = session.user.email ?? "";
    const displayName = holderName?.trim();

    return (
      <section
        aria-label="Cuenta conectada"
        className="overflow-hidden rounded-2xl border border-white/10 bg-[#18181d]"
      >
        <div className="flex flex-wrap items-center gap-3 px-4 py-3 sm:px-5 sm:py-3.5">
          <span className="grid size-10 shrink-0 place-items-center rounded-full border border-spray-orange/35 bg-spray-orange/12 text-xs font-bold tracking-wider text-spray-orange">
            {displayName ? getInitials(displayName, email) : <UserRound aria-hidden="true" className="size-4" />}
          </span>

          <div className="min-w-0 flex-[1_1_10rem]">
            <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
              <p className="truncate text-sm font-bold text-white sm:text-base">{displayName || email}</p>
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-500/12 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                <span aria-hidden="true" className="size-1.5 rounded-full bg-emerald-400" />
                Sesión activa
              </span>
            </div>
            {!hasCompleteContact && (
              <p className="mt-0.5 truncate text-xs text-gray-400">Tus datos se guardarán en tu cuenta</p>
            )}
          </div>

          <button
            type="button"
            onClick={() => void handleSignOut()}
            className="inline-flex min-h-9 shrink-0 cursor-pointer items-center gap-1.5 rounded-xl border border-white/10 bg-white/[0.04] px-3 text-xs font-semibold text-gray-300 transition-colors hover:border-red-400/40 hover:bg-red-500/15 hover:text-white"
          >
            <LogOut aria-hidden="true" className="size-3.5" />
            Cerrar sesión
          </button>
        </div>

        {hasCompleteContact && (
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-white/8 bg-white/[0.02] px-4 py-2.5 text-xs text-gray-300 sm:px-5">
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 min-w-0">
              {email && (
                <span className="inline-flex min-w-0 items-center gap-1.5">
                  <Mail aria-hidden="true" className="size-3.5 shrink-0 text-gray-400" />
                  <span className="truncate">{email}</span>
                </span>
              )}
              {holderPhone && (
                <span className="inline-flex items-center gap-1.5 tabular-nums">
                  <Phone aria-hidden="true" className="size-3.5 shrink-0 text-gray-400" />
                  <span>{holderPhone}</span>
                </span>
              )}
            </div>
            <span className="inline-flex shrink-0 items-center gap-1 text-[11px] font-medium text-gray-400">
              <Lock aria-hidden="true" className="size-3" />
              Datos de cuenta
            </span>
          </div>
        )}
      </section>
    );
  }

  if (authMode) {
    return (
      <div className="space-y-3 rounded-2xl border border-white/10 bg-[#18181d] p-4 sm:p-5">
        <AuthPanel
          key={authMode}
          initialMode={authMode}
          redirectPath="/"
          onBeforeRedirect={onBeforeRedirect}
          onAuthenticated={() => {
            setPendingContact(null);
            onAuthModeChange(null);
          }}
          onSignupPending={contact => setPendingContact(contact)}
        />
        <button
          type="button"
          onClick={() => {
            if (pendingContact) {
              onContinueAsGuestWithContact?.(pendingContact);
              setPendingContact(null);
            }
            onAuthModeChange(null);
          }}
          className="min-h-10 w-full cursor-pointer rounded-md text-center text-sm font-semibold text-gray-300 underline-offset-4 hover:text-white hover:underline"
        >
          {pendingContact ? "Continuar como invitado con estos datos" : "Continuar como invitado"}
        </button>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-spray-orange/25 bg-spray-orange/[0.06] p-3.5 sm:p-4">
      <div className="flex items-start gap-3">
        <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-spray-orange/15 text-spray-orange">
          <Gift aria-hidden="true" className="size-4" />
        </span>
        <p className="text-xs leading-relaxed text-gray-200 sm:text-sm">
          <span className="font-semibold text-white">Suma sellos con cada visita.</span> Inicia sesión o crea tu cuenta
          para guardar tus datos y ganar un regalo sorpresa, o continúa como invitado.
        </p>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => onAuthModeChange("login")}
          className="min-h-11 cursor-pointer rounded-xl border border-white/15 bg-white/[0.04] px-2 text-sm font-bold text-white transition-colors hover:border-spray-orange hover:text-spray-orange sm:min-h-10"
        >
          Iniciar sesión
        </button>
        <button
          type="button"
          onClick={() => onAuthModeChange("signup")}
          className="min-h-11 cursor-pointer rounded-xl bg-spray-orange px-2 text-sm font-bold text-graffiti-dark transition-opacity hover:opacity-90 sm:min-h-10"
        >
          Crear cuenta
        </button>
      </div>
    </div>
  );
};
