import { useId, useState } from "react";
import { Check, Eye, EyeOff, KeyRound, Scissors } from "lucide-react";
import { toast } from "@pheralb/toast";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { hasBookingDraft } from "@/components/BookingForm/bookingDraft";
import { clearPasswordRecovery } from "@/lib/auth";
import { passwordChecks, validateNewPassword } from "@/lib/password";
import { supabase } from "@/supabase/client";

const updateErrorMessage = (message: string) => {
  if (/same password|different from the old/i.test(message)) return "La nueva contraseña debe ser distinta a la anterior.";
  if (/password should be at least/i.test(message)) return "La contraseña debe tener al menos 8 caracteres.";
  if (/session|expired|invalid/i.test(message)) return "El enlace de recuperación venció. Solicita uno nuevo desde Iniciar sesión.";
  return "No se pudo actualizar tu contraseña. Inténtalo de nuevo.";
};

export const ResetPasswordView = ({ email }: { email?: string }) => {
  const id = useId();
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState("");

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (isSaving) return;

    const passwordError = validateNewPassword(password);
    if (passwordError) {
      setError(passwordError);
      return;
    }
    if (password !== confirmPassword) {
      setError("Las contraseñas no coinciden.");
      return;
    }

    setError("");
    setIsSaving(true);
    try {
      const { error: updateError } = await supabase.auth.updateUser({ password });
      if (updateError) throw updateError;

      window.history.replaceState(null, "", window.location.pathname);
      clearPasswordRecovery();
      toast.success({
        text: "¡Contraseña actualizada!",
        description: hasBookingDraft()
          ? "Volviendo a tu cita para que puedas confirmarla."
          : "Tu nueva contraseña ya quedó guardada y tu sesión está activa.",
      });
      if (hasBookingDraft() && window.location.pathname !== "/") {
        window.location.assign("/");
      }
    } catch (err) {
      setError(updateErrorMessage(err instanceof Error ? err.message : ""));
    } finally {
      setIsSaving(false);
    }
  };

  const handleCancel = () => {
    window.history.replaceState(null, "", window.location.pathname);
    clearPasswordRecovery();
  };

  return (
    <div className="relative flex min-h-dvh flex-col items-center justify-center overflow-hidden bg-gradient-to-br from-graffiti-dark via-[#141418] to-black p-4">
      <div className="pointer-events-none absolute inset-0 opacity-20">
        <div className="absolute top-20 left-10 h-40 w-40 rounded-full bg-spray-orange blur-3xl" />
        <div className="absolute right-10 bottom-20 h-44 w-44 rounded-full bg-electric-blue blur-3xl" />
      </div>

      <div className="relative z-10 w-full max-w-md space-y-6 rounded-3xl border border-white/10 bg-[#1c1c22]/95 p-6 shadow-2xl backdrop-blur-md sm:p-8">
        <div className="text-center">
          <span className="mx-auto mb-3 grid size-12 place-items-center rounded-2xl bg-gradient-to-br from-urban-purple to-spray-orange shadow-lg">
            <Scissors aria-hidden="true" className="size-6 -rotate-12 text-white" />
          </span>
          <h1 className="font-anton text-2xl tracking-wide text-white uppercase sm:text-3xl">
            Nueva contraseña
          </h1>
          <p className="mt-1 text-sm text-gray-300">
            {email ? `Elige una nueva contraseña para ${email}` : "Elige una nueva contraseña para tu cuenta."}
          </p>
        </div>

        <form onSubmit={event => void handleSubmit(event)} className="space-y-4">
          <div className="space-y-1">
            <Label htmlFor={`${id}-password`} className="text-xs font-bold text-white uppercase sm:text-sm">
              Nueva contraseña
            </Label>
            <div className="relative">
              <Input
                id={`${id}-password`}
                type={showPassword ? "text" : "password"}
                autoComplete="new-password"
                value={password}
                onChange={event => setPassword(event.target.value)}
                placeholder="8+ caracteres, 1 número y 1 símbolo"
                className="h-11 border-white/15 bg-[#121216] pr-11 text-base text-white placeholder-gray-500 focus-visible:border-spray-orange sm:text-sm"
                required
              />
              <button
                type="button"
                onClick={() => setShowPassword(value => !value)}
                aria-label={showPassword ? "Ocultar contraseña" : "Mostrar contraseña"}
                className="absolute inset-y-0 right-0 grid w-11 cursor-pointer place-items-center text-gray-400 hover:text-white"
              >
                {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
              </button>
            </div>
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
          </div>

          <div className="space-y-1">
            <Label htmlFor={`${id}-confirm`} className="text-xs font-bold text-white uppercase sm:text-sm">
              Confirmar contraseña
            </Label>
            <Input
              id={`${id}-confirm`}
              type={showPassword ? "text" : "password"}
              autoComplete="new-password"
              value={confirmPassword}
              onChange={event => setConfirmPassword(event.target.value)}
              placeholder="Repite tu contraseña"
              className="h-11 border-white/15 bg-[#121216] text-base text-white placeholder-gray-500 focus-visible:border-spray-orange sm:text-sm"
              required
            />
          </div>

          {error && (
            <p role="alert" className="text-sm text-red-400">
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={isSaving}
            className="flex min-h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-md bg-gradient-to-r from-spray-orange to-electric-blue px-4 text-sm font-bold text-white uppercase transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-60"
          >
            <KeyRound aria-hidden="true" className="size-4" />
            {isSaving ? "Guardando…" : "Guardar nueva contraseña"}
          </button>

          <button
            type="button"
            onClick={handleCancel}
            className="min-h-10 w-full cursor-pointer text-center text-sm font-semibold text-gray-400 hover:text-white"
          >
            Cancelar
          </button>
        </form>
      </div>
    </div>
  );
};
