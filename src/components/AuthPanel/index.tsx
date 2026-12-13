import { useId, useState, type KeyboardEvent } from "react";
import { ArrowLeft, Check, Eye, EyeOff, KeyRound, LogIn, Mail, UserPlus } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/supabase/client";
import { googleCustomerAuthEnabled, turnstileSiteKey } from "@/consts/features";
import { TurnstileCaptcha } from "@/components/TurnstileCaptcha";
import { passwordChecks, validateNewPassword } from "@/lib/password";
import { readReferralCode } from "@/lib/visitCard";

export type AuthMode = "login" | "signup";
type PanelMode = AuthMode | "reset";

interface AuthPanelProps {
  initialMode?: AuthMode;
  // Ruta a la que vuelve el navegador tras confirmar el correo o entrar con Google.
  redirectPath: string;
  // Se llama justo antes de salir hacia Google (p. ej. para guardar la reserva en curso).
  onBeforeRedirect?: () => void;
  onAuthenticated?: () => void;
  // Si el registro requiere confirmar correo, entrega los datos capturados para no volver a escribirlos.
  onSignupPending?: (contact: { email: string; name: string; phone: string }) => void;
}

const authErrorMessage = (message: string) => {
  if (/invalid login credentials/i.test(message)) return "Correo o contraseña incorrectos.";
  if (/email not confirmed/i.test(message)) return "Confirma tu correo antes de iniciar sesión. Revisa tu bandeja de entrada.";
  if (/already registered|already been registered/i.test(message)) return "Ya existe una cuenta con este correo. Inicia sesión.";
  if (/password should be at least/i.test(message)) return "La contraseña debe tener al menos 8 caracteres.";
  if (/captcha/i.test(message)) return "Completa la verificación de seguridad e inténtalo de nuevo.";
  if (/rate limit|too many/i.test(message)) return "Demasiados intentos. Espera unos minutos e inténtalo de nuevo.";
  return "No se pudo completar la operación. Inténtalo de nuevo.";
};

const GoogleIcon = () => (
  <svg aria-hidden="true" viewBox="0 0 24 24" className="size-4">
    <path fill="#EA4335" d="M12 10.2v3.9h5.5c-.2 1.3-1.6 3.9-5.5 3.9-3.3 0-6-2.7-6-6.1s2.7-6.1 6-6.1c1.9 0 3.1.8 3.8 1.5l2.6-2.5C16.8 3.3 14.6 2.3 12 2.3 6.6 2.3 2.3 6.6 2.3 12s4.3 9.7 9.7 9.7c5.6 0 9.3-3.9 9.3-9.5 0-.6-.1-1.1-.2-1.6H12z" />
  </svg>
);

// No usa <form> porque se muestra dentro del formulario de reservas (los formularios
// anidados no son válidos): Enter se maneja a mano para no enviar la reserva.
export const AuthPanel = ({
  initialMode = "login",
  redirectPath,
  onBeforeRedirect,
  onAuthenticated,
  onSignupPending,
}: AuthPanelProps) => {
  const id = useId();
  const [mode, setMode] = useState<PanelMode>(initialMode);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isWorking, setIsWorking] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [captchaToken, setCaptchaToken] = useState<string | null>(null);
  const [captchaResetKey, setCaptchaResetKey] = useState(0);
  const isSignup = mode === "signup";
  const isReset = mode === "reset";
  const hasCaptcha = Boolean(turnstileSiteKey);
  const redirectTo = `${window.location.origin}${redirectPath}`;
  const resetRedirectTo = `${window.location.origin}/wallet`;

  const resetCaptcha = () => {
    setCaptchaToken(null);
    setCaptchaResetKey(key => key + 1);
  };

  const switchMode = (nextMode: PanelMode) => {
    setMode(nextMode);
    setError("");
    setNotice("");
    resetCaptcha();
  };

  const validate = () => {
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return "Ingresa un correo electrónico válido.";
    if (!isReset) {
      if (isSignup) {
        const passwordError = validateNewPassword(password);
        if (passwordError) return passwordError;
        if (!/^[a-zA-ZÀ-ÿ\s]{2,}$/.test(fullName.trim())) return "Ingresa tu nombre (solo letras y espacios).";
        if (!/^\d{10}$/.test(phone)) return "Ingresa un teléfono de 10 dígitos.";
      } else if (password.length < 1) {
        return "Ingresa tu contraseña.";
      }
    }
    if (hasCaptcha && !captchaToken) return "Completa la verificación de seguridad para continuar.";
    return "";
  };

  const submit = async () => {
    if (isWorking) return;
    const validationError = validate();
    setError(validationError);
    setNotice("");
    if (validationError) return;

    setIsWorking(true);
    const token = captchaToken ?? undefined;
    try {
      const normalizedEmail = email.trim().toLowerCase();
      if (isReset) {
        onBeforeRedirect?.();
        const { error: resetError } = await supabase.auth.resetPasswordForEmail(normalizedEmail, {
          redirectTo: resetRedirectTo,
          ...(token && { captchaToken: token }),
        });
        if (resetError) throw resetError;
        setNotice(
          `Si existe una cuenta con ${normalizedEmail}, te enviamos un correo con el enlace para restablecer tu contraseña. Revisa tu bandeja de entrada o spam.`,
        );
        return;
      }
      if (isSignup) {
        onBeforeRedirect?.();
        const { data, error: signUpError } = await supabase.auth.signUp({
          email: normalizedEmail,
          password,
          options: {
            emailRedirectTo: redirectTo,
            data: { full_name: fullName.trim(), phone, referral_code: readReferralCode() },
            ...(token && { captchaToken: token }),
          },
        });
        if (signUpError) throw signUpError;
        // Supabase no revela si el correo ya existía: devuelve un usuario sin identidades.
        if (data.user && data.user.identities?.length === 0) {
          setError("Ya existe una cuenta con este correo. Inicia sesión.");
          setMode("login");
          return;
        }
        if (!data.session) {
          onSignupPending?.({ email: normalizedEmail, name: fullName.trim(), phone });
          setNotice("Revisa tu correo para activar tu cuenta e iniciar sesión.");
          return;
        }
      } else {
        const { error: signInError } = await supabase.auth.signInWithPassword({
          email: normalizedEmail,
          password,
          ...(token && { options: { captchaToken: token } }),
        });
        if (signInError) throw signInError;
      }
      setPassword("");
      onAuthenticated?.();
    } catch (authError) {
      setError(authErrorMessage(authError instanceof Error ? authError.message : ""));
    } finally {
      if (hasCaptcha) resetCaptcha();
      setIsWorking(false);
    }
  };

  const continueWithGoogle = async () => {
    setError("");
    onBeforeRedirect?.();
    const { error: oauthError } = await supabase.auth.signInWithOAuth({ provider: "google", options: { redirectTo } });
    if (oauthError) setError(authErrorMessage(oauthError.message));
  };

  const submitOnEnter = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key !== "Enter") return;
    event.preventDefault();
    void submit();
  };

  const inputClassName = "h-11 border-gray-600 bg-graffiti-dark px-3 text-base text-white placeholder-gray-400 sm:h-10 sm:text-sm";
  const labelClassName = "text-xs font-bold text-white uppercase sm:text-sm";

  if (isReset) {
    return (
      <div role="group" aria-labelledby={`${id}-reset-title`} className="space-y-3.5">
        <div className="space-y-1">
          <h4 id={`${id}-reset-title`} className="flex items-center gap-2 text-base font-bold text-white">
            <KeyRound aria-hidden="true" className="size-4 text-spray-orange" />
            Recuperar contraseña
          </h4>
          <p className="text-xs leading-relaxed text-gray-300 sm:text-sm">
            Ingresa el correo de tu cuenta y te enviaremos un enlace para elegir una nueva contraseña.
          </p>
        </div>

        <div className="space-y-1">
          <Label htmlFor={`${id}-reset-email`} className={labelClassName}>Correo electrónico</Label>
          <Input
            id={`${id}-reset-email`}
            type="email"
            inputMode="email"
            autoComplete="email"
            value={email}
            onChange={event => setEmail(event.target.value)}
            onKeyDown={submitOnEnter}
            placeholder="tu@correo.com"
            className={inputClassName}
          />
        </div>

        {hasCaptcha && (
          <TurnstileCaptcha siteKey={turnstileSiteKey} resetKey={captchaResetKey} onToken={setCaptchaToken} />
        )}

        {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
        {notice && (
          <p role="status" className="rounded-md border border-neon-green/30 bg-neon-green/10 p-2.5 text-sm leading-relaxed text-neon-green">
            {notice}
          </p>
        )}

        <button
          type="button"
          onClick={() => void submit()}
          disabled={isWorking || (hasCaptcha && !captchaToken)}
          className="flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-md bg-gradient-to-r from-spray-orange to-electric-blue px-3 text-sm font-bold text-white uppercase transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60 sm:min-h-10"
        >
          <Mail aria-hidden="true" className="size-4" />
          {isWorking ? "Enviando…" : "Enviar enlace por correo"}
        </button>

        <button
          type="button"
          onClick={() => switchMode("login")}
          className="inline-flex min-h-10 w-full cursor-pointer items-center justify-center gap-1.5 rounded-md text-xs font-semibold text-gray-300 transition-colors hover:text-white sm:text-sm"
        >
          <ArrowLeft aria-hidden="true" className="size-4" />
          Volver a iniciar sesión
        </button>
      </div>
    );
  }

  return (
    <div role="group" aria-labelledby={`${id}-title`} className="space-y-3">
      <div role="tablist" aria-label="Tipo de acceso" className="grid grid-cols-2 gap-1 rounded-lg bg-black/30 p-1">
        {([["login", "Iniciar sesión"], ["signup", "Crear cuenta"]] as const).map(([value, label]) => (
          <button
            key={value}
            type="button"
            role="tab"
            aria-selected={mode === value}
            onClick={() => switchMode(value)}
            className="min-h-10 cursor-pointer rounded-md text-sm font-bold text-gray-300 transition-colors hover:text-white aria-selected:bg-graffiti-gray aria-selected:text-white"
          >
            {label}
          </button>
        ))}
      </div>

      <h4 id={`${id}-title`} className="sr-only">{isSignup ? "Crear cuenta" : "Iniciar sesión"}</h4>

      {googleCustomerAuthEnabled && (
        <>
          <button
            type="button"
            onClick={continueWithGoogle}
            className="flex min-h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-md bg-white px-3 text-sm font-semibold text-gray-900 transition-colors hover:bg-gray-100 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-electric-blue"
          >
            <GoogleIcon />
            Continuar con Google
          </button>

          <div className="flex items-center gap-3 text-xs text-gray-400" aria-hidden="true">
            <span className="h-px flex-1 bg-gray-600" />o con tu correo<span className="h-px flex-1 bg-gray-600" />
          </div>
        </>
      )}

      {isSignup && (
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor={`${id}-name`} className={labelClassName}>Nombre completo</Label>
            <Input id={`${id}-name`} autoComplete="name" value={fullName} onChange={event => setFullName(event.target.value)} onKeyDown={submitOnEnter} placeholder="Tu nombre" className={inputClassName} />
          </div>
          <div className="space-y-1">
            <Label htmlFor={`${id}-phone`} className={labelClassName}>Teléfono</Label>
            <Input id={`${id}-phone`} type="tel" inputMode="numeric" autoComplete="tel-national" value={phone} onChange={event => setPhone(event.target.value.replace(/\D/g, "").slice(0, 10))} onKeyDown={submitOnEnter} placeholder="10 dígitos" className={inputClassName} />
          </div>
        </div>
      )}

      <div className="space-y-1">
        <Label htmlFor={`${id}-email`} className={labelClassName}>Correo electrónico</Label>
        <Input id={`${id}-email`} type="email" inputMode="email" autoComplete="email" value={email} onChange={event => setEmail(event.target.value)} onKeyDown={submitOnEnter} placeholder="tu@correo.com" className={inputClassName} />
      </div>

      <div className="space-y-1">
        <div className="flex items-center justify-between gap-2">
          <Label htmlFor={`${id}-password`} className={labelClassName}>Contraseña</Label>
          {!isSignup && (
            <button
              type="button"
              onClick={() => switchMode("reset")}
              className="cursor-pointer text-xs font-semibold text-electric-blue underline-offset-4 hover:underline"
            >
              ¿Olvidaste tu contraseña?
            </button>
          )}
        </div>
        <div className="relative">
          <Input
            id={`${id}-password`}
            type={showPassword ? "text" : "password"}
            autoComplete={isSignup ? "new-password" : "current-password"}
            value={password}
            onChange={event => setPassword(event.target.value)}
            onKeyDown={submitOnEnter}
            placeholder={isSignup ? "8+ caracteres, 1 número y 1 símbolo" : "Tu contraseña"}
            className={`${inputClassName} pr-11`}
          />
          <button
            type="button"
            onClick={() => setShowPassword(value => !value)}
            aria-label={showPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
            className="absolute inset-y-0 right-0 grid w-11 cursor-pointer place-items-center text-gray-400 hover:text-white"
          >
            {showPassword ? <EyeOff aria-hidden="true" className="size-4" /> : <Eye aria-hidden="true" className="size-4" />}
          </button>
        </div>
        {isSignup && (
          <ul aria-label="Requisitos de contraseña" className="flex flex-wrap gap-x-3 gap-y-1 pt-1 text-[11px]">
            {passwordChecks.map(check => {
              const ok = check.test(password);
              return (
                <li key={check.id} className={`inline-flex items-center gap-1 ${ok ? "font-semibold text-neon-green" : "text-gray-400"}`}>
                  <Check aria-hidden="true" className={`size-3 ${ok ? "opacity-100" : "opacity-30"}`} />
                  {check.label}
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {hasCaptcha && (
        <TurnstileCaptcha siteKey={turnstileSiteKey} resetKey={captchaResetKey} onToken={setCaptchaToken} />
      )}

      {error && <p role="alert" className="text-sm text-red-400">{error}</p>}
      {notice && <p role="status" className="rounded-md border border-neon-green/30 bg-neon-green/10 p-2 text-sm text-neon-green">{notice}</p>}

      <button
        type="button"
        onClick={() => void submit()}
        disabled={isWorking || (hasCaptcha && !captchaToken)}
        className="flex min-h-10 w-full cursor-pointer items-center justify-center gap-2 rounded-md bg-gradient-to-r from-spray-orange to-electric-blue px-3 text-sm font-bold text-white uppercase transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {isSignup ? <UserPlus aria-hidden="true" className="size-4" /> : <LogIn aria-hidden="true" className="size-4" />}
        {isWorking ? "Un momento…" : isSignup ? "Crear cuenta" : "Iniciar sesión"}
      </button>
    </div>
  );
};
