// Oculto temporalmente (inicio de sesión, registro y /wallet).
// Para volver a activarlo, cambia a: import.meta.env.VITE_ENABLE_VISIT_CARD === "true"
export const visitCardEnabled: boolean = false;
export const googleCustomerAuthEnabled = import.meta.env.VITE_ENABLE_GOOGLE_AUTH === "true";
export const turnstileSiteKey = (import.meta.env.VITE_TURNSTILE_SITE_KEY ?? "").trim();
export const publicSiteUrl =
  (import.meta.env.VITE_PUBLIC_SITE_URL ?? "").trim().replace(/\/+$/, "") || "https://master-cuts.vercel.app";
