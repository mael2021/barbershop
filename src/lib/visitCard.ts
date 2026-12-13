export const stampGoal = 10;
export const surpriseRewards = ["Cera", "Corte gratis"] as const;
export const invitationParam = "invitacion";

const referralStorageKey = "master-cuts:referral-code";

// Código de la tarjeta (profiles.card_code): "MC-XXXXX" (5 caracteres después de "MC-").
// También acepta códigos previos mientras se actualiza la BD.
export const isVisitCardCode = (code: unknown): code is string =>
  typeof code === "string" && /^MC-[A-Z0-9]{3,12}$/.test(code);

// Guarda el código de quien invitó para aplicarlo cuando el cliente cree su cuenta.
export const storeReferralCode = (code: string) => {
  try {
    localStorage.setItem(referralStorageKey, code);
  } catch {
    // Sin almacenamiento, la invitación solo se pierde; la reserva funciona igual.
  }
};

export const readReferralCode = () => {
  try {
    const code = localStorage.getItem(referralStorageKey);
    return isVisitCardCode(code) ? code : undefined;
  } catch {
    return undefined;
  }
};

export const clearReferralCode = () => {
  try {
    localStorage.removeItem(referralStorageKey);
  } catch {
    // El almacenamiento puede no estar disponible.
  }
};
