import { FunctionsHttpError, FunctionsRelayError } from "@supabase/supabase-js";

export interface Appointment {
  id: string;
  summary: string;
  start: {
    dateTime?: string;
    date?: string;
  };
  end: {
    dateTime?: string;
    date?: string;
  };
  description?: string;
}

export interface DbReservation {
  id: string | number;
  date: string;
  time: string;
  customer_name: string;
  phone?: string;
  email?: string;
  services?: string[];
  status?: string;
  user_id?: string | null;
  attended_at?: string | null;
}

export interface CustomerReward {
  id: number;
  reward: string;
  stamps_used: number;
  created_at: string;
}

export interface CustomerRecord {
  id: string;
  email: string;
  full_name: string;
  phone: string | null;
  card_code: string;
  created_at: string;
  last_sign_in_at: string | null;
  visits_count: number;
  referral_stamps: number;
  balance: number;
  redemptions_count: number;
  rewards_history: CustomerReward[];
  last_visit_at: string | null;
  referred_by: string | null;
  referral_awarded: boolean;
  is_protected?: boolean;
}

export type AdminTab = "reservations" | "customers" | "schedule" | "scanner" | "calendar" | "analytics";
export type DateFilterMode = "day" | "upcoming";

export const adminResponseStatus = (error: unknown) =>
  error instanceof FunctionsHttpError || error instanceof FunctionsRelayError ? error.context.status : undefined;

export const toLocalDateKey = (date: Date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

export const shiftDateKey = (dateKey: string, deltaDays: number) => {
  const [y, m, d] = dateKey.split("-").map(Number);
  const next = new Date(y, m - 1, d + deltaDays);
  return toLocalDateKey(next);
};

export const timeToMinutes = (time: string) => {
  const match = /^(\d{1,2}):(\d{2})\s*(AM|PM)$/i.exec(time.trim());
  if (!match) return Number.MAX_SAFE_INTEGER;
  let hours = Number(match[1]);
  const minutes = Number(match[2]);
  const period = match[3].toUpperCase();
  if (period === "AM" && hours === 12) hours = 0;
  if (period === "PM" && hours !== 12) hours += 12;
  return hours * 60 + minutes;
};

export const sortReservations = (rows: DbReservation[]) =>
  [...rows].sort((a, b) => a.date.localeCompare(b.date) || timeToMinutes(a.time) - timeToMinutes(b.time));

export const formatLongDate = (dateKey: string) => {
  const date = new Date(`${dateKey}T00:00:00`);
  const formatted = new Intl.DateTimeFormat("es-MX", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(date);
  return formatted.charAt(0).toUpperCase() + formatted.slice(1);
};

export const formatShortDateTime = (iso: string | null) => {
  if (!iso) return "Sin actividad";
  return new Intl.DateTimeFormat("es-MX", {
    day: "numeric",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  }).format(new Date(iso));
};
