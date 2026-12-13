import { useCallback, useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase } from "@/supabase/client";
import { clearReferralCode, readReferralCode } from "@/lib/visitCard";

export type Profile = {
  id: string;
  full_name: string;
  phone: string | null;
  card_code: string;
};

export type SessionValidationResult = {
  session: Session | null;
  wasInvalidated: boolean;
};

// Detecta desde la carga inicial si el cliente llegó desde un correo de recuperación de
// contraseña (hash o evento PASSWORD_RECOVERY) para no perder el evento antes de montar React.
let pendingPasswordRecovery =
  typeof window !== "undefined" &&
  new URLSearchParams(window.location.hash.replace(/^#/, "")).get("type") === "recovery";
const recoveryListeners = new Set<(active: boolean) => void>();

const setPasswordRecovery = (active: boolean) => {
  if (pendingPasswordRecovery === active) return;
  pendingPasswordRecovery = active;
  recoveryListeners.forEach(listener => listener(active));
};

supabase.auth.onAuthStateChange(event => {
  if (event === "PASSWORD_RECOVERY") {
    setPasswordRecovery(true);
  } else if (event === "SIGNED_OUT") {
    setPasswordRecovery(false);
  }
});

export const clearPasswordRecovery = () => setPasswordRecovery(false);

const isInvalidSessionError = (error: unknown): boolean => {
  if (!error || typeof error !== "object") return false;
  const name = "name" in error && typeof error.name === "string" ? error.name : "";
  if (name === "AuthRetryableFetchError") return false;
  if (name === "AuthSessionMissingError") return true;

  const status = "status" in error && typeof error.status === "number" ? error.status : 0;
  if (status === 401 || status === 403 || status === 404) return true;

  const code = "code" in error && typeof error.code === "string" ? error.code : "";
  if (
    [
      "user_not_found",
      "session_not_found",
      "session_expired",
      "bad_jwt",
      "user_banned",
      "refresh_token_not_found",
      "refresh_token_already_used",
    ].includes(code)
  ) {
    return true;
  }

  const message = "message" in error && typeof error.message === "string" ? error.message.toLowerCase() : "";
  return (
    message.includes("user from sub claim in jwt does not exist") ||
    message.includes("invalid jwt") ||
    message.includes("jwt expired") ||
    message.includes("session_not_found") ||
    message.includes("refresh token") ||
    message.includes("auth session missing")
  );
};

let inFlightValidation: Promise<SessionValidationResult> | null = null;

// Comprueba contra el servidor de Supabase Auth que la sesión guardada siga siendo válida
// (por ejemplo, que el usuario no haya sido eliminado ni la sesión revocada).
// Si ya no es válida, limpia la sesión local automáticamente y devuelve wasInvalidated = true.
const runSessionValidation = async (): Promise<SessionValidationResult> => {
  const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
  if (sessionError) {
    if (isInvalidSessionError(sessionError)) {
      await supabase.auth.signOut({ scope: "local" });
      return { session: null, wasInvalidated: true };
    }
    return { session: null, wasInvalidated: false };
  }

  if (!sessionData.session) {
    return { session: null, wasInvalidated: false };
  }

  const { data: userData, error: userError } = await supabase.auth.getUser();
  if (!userError && userData.user) {
    const { data: latest } = await supabase.auth.getSession();
    return { session: latest.session ?? sessionData.session, wasInvalidated: false };
  }

  // Si únicamente venció el access token (401), intenta renovarlo una vez con el refresh token.
  const userStatus =
    userError && typeof userError === "object" && "status" in userError && typeof userError.status === "number"
      ? userError.status
      : 0;
  if (userStatus === 401) {
    const { data: refreshed, error: refreshError } = await supabase.auth.refreshSession();
    if (!refreshError && refreshed.session && refreshed.user) {
      return { session: refreshed.session, wasInvalidated: false };
    }
    if (refreshError && !isInvalidSessionError(refreshError)) {
      return { session: sessionData.session, wasInvalidated: false };
    }
    await supabase.auth.signOut({ scope: "local" });
    return { session: null, wasInvalidated: true };
  }

  if (userError && !isInvalidSessionError(userError)) {
    // Error temporal de red/servidor: no cerramos la sesión por un fallo pasajero.
    return { session: sessionData.session, wasInvalidated: false };
  }

  await supabase.auth.signOut({ scope: "local" });
  return { session: null, wasInvalidated: true };
};

export const validateSession = (): Promise<SessionValidationResult> => {
  if (!inFlightValidation) {
    inFlightValidation = runSessionValidation().finally(() => {
      inFlightValidation = null;
    });
  }
  return inFlightValidation;
};

type UseSessionOptions = {
  verifyOnMount?: boolean;
};

// Sesión del cliente. supabase-js la guarda en el navegador y la renueva sola;
// con verifyOnMount o revalidate() se valida directamente contra el servidor de Supabase Auth.
export const useSession = ({ verifyOnMount = false }: UseSessionOptions = {}) => {
  const [session, setSession] = useState<Session | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [wasInvalidated, setWasInvalidated] = useState(false);
  const [isPasswordRecovery, setIsPasswordRecovery] = useState(pendingPasswordRecovery);

  const revalidate = useCallback(async () => {
    const result = await validateSession();
    setSession(result.session);
    if (result.wasInvalidated) setWasInvalidated(true);
    return result;
  }, []);

  useEffect(() => {
    let active = true;
    const onRecoveryChange = (next: boolean) => setIsPasswordRecovery(next);
    recoveryListeners.add(onRecoveryChange);

    const init = verifyOnMount
      ? validateSession().then(result => {
          if (!active) return;
          setSession(result.session);
          if (result.wasInvalidated) setWasInvalidated(true);
          setIsLoading(false);
        })
      : supabase.auth.getSession().then(({ data }) => {
          if (!active) return;
          setSession(data.session);
          setIsLoading(false);
        });

    void init.catch(() => {
      if (active) setIsLoading(false);
    });

    const { data: { subscription } } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (event === "PASSWORD_RECOVERY") setPasswordRecovery(true);
      if (event === "SIGNED_OUT") setPasswordRecovery(false);
      if (event === "SIGNED_IN") setWasInvalidated(false);
      setSession(nextSession);
      if (!verifyOnMount) setIsLoading(false);
    });

    return () => {
      active = false;
      recoveryListeners.delete(onRecoveryChange);
      subscription.unsubscribe();
    };
  }, [verifyOnMount]);

  return { session, isLoading, wasInvalidated, isPasswordRecovery, revalidate };
};

export const fetchProfile = async (userId: string) => {
  const { data, error } = await supabase
    .from("profiles")
    .select("id, full_name, phone, card_code")
    .eq("id", userId)
    .maybeSingle<Profile>();
  if (error) throw error;
  return data;
};

// Liga reservas hechas como invitado con el mismo correo y aplica la invitación
// pendiente (registros con Google). Ninguno de los dos pasos bloquea la UI.
export const syncAccount = async () => {
  const referralCode = readReferralCode();
  if (referralCode) {
    const { error } = await supabase.rpc("apply_referral_code", { p_code: referralCode });
    if (!error) clearReferralCode();
  }

  const { error } = await supabase.rpc("claim_my_reservations");
  if (error) console.error("No se pudieron ligar las reservas previas:", error);
};

export const signOut = async () => {
  const result = await supabase.auth.signOut();
  if (result.error) {
    await supabase.auth.signOut({ scope: "local" });
  }
  return result;
};
