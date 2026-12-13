import type { BookingFormData } from "./schema";

// Guarda la reserva en curso en localStorage (con vigencia de 30 min) para retomarla
// en el paso final incluso si el enlace de confirmación o recuperación abre otra pestaña.
const draftKey = "master-cuts:booking-draft";
const draftTtlMs = 30 * 60 * 1000;

export type BookingDraft = Pick<BookingFormData, "services" | "date" | "time">;

export const saveBookingDraft = (draft: BookingDraft) => {
  if (!draft.services.length || !draft.date || !draft.time) return;
  try {
    localStorage.setItem(draftKey, JSON.stringify({ ...draft, savedAt: Date.now() }));
  } catch {
    // Sin almacenamiento, el cliente solo tendrá que volver a elegir servicio y hora.
  }
};

export const clearBookingDraft = () => {
  try {
    localStorage.removeItem(draftKey);
    sessionStorage.removeItem(draftKey);
  } catch {
    // El almacenamiento puede no estar disponible.
  }
};

export const readBookingDraft = (): BookingDraft | undefined => {
  try {
    const raw = localStorage.getItem(draftKey);
    if (!raw) return undefined;
    const stored = JSON.parse(raw);
    const isFresh = typeof stored?.savedAt === "number" && Date.now() - stored.savedAt <= draftTtlMs;
    if (
      isFresh &&
      Array.isArray(stored?.services) &&
      stored.services.length > 0 &&
      stored.services.every((service: unknown) => typeof service === "string") &&
      typeof stored.date === "string" &&
      stored.date.length > 0 &&
      typeof stored.time === "string" &&
      stored.time.length > 0
    ) {
      return { services: stored.services, date: stored.date, time: stored.time };
    }
    clearBookingDraft();
  } catch {
    clearBookingDraft();
  }
};

export const hasBookingDraft = () => Boolean(readBookingDraft());
