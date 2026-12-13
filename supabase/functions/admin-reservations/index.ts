import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { corsHeaders, json } from "../_shared/cors.ts";

const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
const supabase = createClient(Deno.env.get("SUPABASE_URL")!, serviceKey);
const adminCode = Deno.env.get("ADMIN_ACCESS_CODE") ?? "";
const protectedAdminEmails = new Set([
  "christian.24padillajime11@gmail.com",
  ...(Deno.env.get("ADMIN_EMAILS") ?? "")
    .split(",")
    .map(email => email.trim().toLowerCase())
    .filter(Boolean),
]);
const encoder = new TextEncoder();
const signingKey = crypto.subtle.importKey(
  "raw",
  encoder.encode(serviceKey),
  { name: "HMAC", hash: "SHA-256" },
  false,
  ["sign", "verify"],
);
const defaultSessionDuration = 12 * 60 * 60 * 1000;
const rememberedSessionDuration = 30 * 24 * 60 * 60 * 1000;
const minAccessCodeLength = 8;
const cardCodePattern = /^MC-[A-Z0-9]{3,12}$/;
const uuidPattern = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const timeSlotPattern = /^(1[0-2]|[1-9]):[0-5]\d\s*(AM|PM)$/;
const rewards = ["Cera", "Corte gratis"];

const timeToMinutes = (time: string) => {
  const match = /^(\d{1,2}):(\d{2})\s*(AM|PM)$/i.exec(time.trim());
  if (!match) return Number.MAX_SAFE_INTEGER;
  let hours = Number(match[1]);
  const minutes = Number(match[2]);
  const period = match[3].toUpperCase();
  if (period === "AM" && hours === 12) hours = 0;
  if (period === "PM" && hours !== 12) hours += 12;
  return hours * 60 + minutes;
};

const sortReservationsChronologically = <T extends { date: string; time: string }>(rows: T[]) =>
  [...rows].sort((a, b) => a.date.localeCompare(b.date) || timeToMinutes(a.time) - timeToMinutes(b.time));

const parseTime12hTo24 = (timeStr: string) => {
  const match = /^(\d{1,2}):(\d{2})\s*(AM|PM)$/i.exec(timeStr.trim());
  if (!match) return null;
  let hour = Number(match[1]);
  const minute = Number(match[2]);
  const period = match[3].toUpperCase();
  if (period === "AM" && hour === 12) hour = 0;
  if (period === "PM" && hour !== 12) hour += 12;
  return { hour, minute };
};

const shiftIsoDate = (dateStr: string, deltaDays: number) => {
  const [y, m, d] = dateStr.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + deltaDays));
  return dt.toISOString().slice(0, 10);
};

async function getGoogleTokenRecord() {
  const { data: globalTokens } = await supabase
    .from("google_calendar_tokens")
    .select("token, refresh_token")
    .eq("id", 1)
    .maybeSingle();
  if (globalTokens?.token || globalTokens?.refresh_token) {
    return { token: globalTokens.token as string | null, refreshToken: globalTokens.refresh_token as string | null, ownerUserId: null as string | null };
  }

  const { data: latestAdminToken } = await supabase
    .from("google_auth_tokens")
    .select("user_id, token, refresh_token")
    .not("refresh_token", "is", null)
    .order("updated_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (latestAdminToken?.token || latestAdminToken?.refresh_token) {
    return {
      token: latestAdminToken.token as string | null,
      refreshToken: latestAdminToken.refresh_token as string | null,
      ownerUserId: latestAdminToken.user_id as string,
    };
  }
  return null;
}

async function refreshGoogleAccessToken(refreshToken: string, ownerUserId: string | null): Promise<string | null> {
  const clientId = Deno.env.get("GOOGLE_CLIENT_ID");
  const clientSecret = Deno.env.get("GOOGLE_CLIENT_SECRET");
  if (!clientId || !clientSecret) return null;

  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: clientId,
      client_secret: clientSecret,
      refresh_token: refreshToken,
      grant_type: "refresh_token",
    }),
  });
  if (!response.ok) return null;

  const data = await response.json();
  const accessToken = typeof data?.access_token === "string" ? data.access_token : null;
  if (!accessToken) return null;

  const nowIso = new Date().toISOString();
  if (ownerUserId) {
    await supabase.from("google_auth_tokens").upsert({
      user_id: ownerUserId,
      token: accessToken,
      refresh_token: refreshToken,
      updated_at: nowIso,
    });
  } else {
    await supabase
      .from("google_calendar_tokens")
      .update({ token: accessToken, updated_at: nowIso })
      .eq("id", 1);
  }
  return accessToken;
}

type GoogleEventItem = {
  id?: string;
  summary?: string;
  description?: string;
  start?: { dateTime?: string };
};

async function buildVerifiedGoogleEvent(reservation: {
  date: string;
  time: string;
  services?: string[] | null;
  customer_name?: string | null;
  phone?: string | null;
}) {
  const parsed = parseTime12hTo24(String(reservation.time ?? ""));
  const dateKey = String(reservation.date ?? "").slice(0, 10);
  if (!parsed || !datePattern.test(dateKey)) return null;

  const endHour = (parsed.hour + 1) % 24;
  const servicesList = Array.isArray(reservation.services) ? reservation.services : [];
  return {
    summary: `Cita: ${servicesList.join(", ")}`,
    description: `Cliente: ${reservation.customer_name ?? ""}\nTeléfono: ${reservation.phone ?? ""}`,
    ...(servicesList.includes("Desvanecido + Lavado de Auto") && { colorId: "6" }),
    start: {
      dateTime: `${dateKey}T${String(parsed.hour).padStart(2, "0")}:${String(parsed.minute).padStart(2, "0")}:00`,
      timeZone: "America/Mexico_City",
    },
    end: {
      dateTime: `${dateKey}T${String(endHour).padStart(2, "0")}:${String(parsed.minute).padStart(2, "0")}:00`,
      timeZone: "America/Mexico_City",
    },
  };
}

const isBarbershopCalendarEvent = (ev: GoogleEventItem) => {
  const summary = ev.summary ?? "";
  const desc = ev.description ?? "";
  return summary.startsWith("Cita:") || (desc.includes("Cliente:") && desc.includes("Teléfono:"));
};

const eventMatchesReservation = (
  ev: GoogleEventItem,
  reservation: { date: string; time: string; customer_name?: string | null; phone?: string | null },
) => {
  const parsed = parseTime12hTo24(String(reservation.time ?? ""));
  const dateKey = String(reservation.date ?? "").slice(0, 10);
  if (!parsed || !datePattern.test(dateKey)) return false;

  const startDt = ev.start?.dateTime ?? "";
  const expectedPrefix = `${dateKey}T${String(parsed.hour).padStart(2, "0")}:${String(parsed.minute).padStart(2, "0")}`;
  if (!startDt.startsWith(expectedPrefix)) return false;
  if (!isBarbershopCalendarEvent(ev)) return false;

  const desc = ev.description ?? "";
  const descDigits = desc.replace(/\D/g, "");
  const phoneDigits = String(reservation.phone ?? "").replace(/\D/g, "");
  const nameLower = String(reservation.customer_name ?? "").trim().toLowerCase();

  if (phoneDigits.length >= 7 && descDigits.includes(phoneDigits)) return true;
  if (nameLower.length >= 2 && desc.toLowerCase().includes(nameLower)) return true;
  // Si coincide fecha y hora exacta y el evento no tiene datos de otro cliente, considerarlo igual.
  return phoneDigits.length < 7 && nameLower.length < 2;
};

async function syncDateRangeWithGoogleCalendar(
  fromDate: string,
  toDate: string,
): Promise<{ linked: boolean; created: number; deleted: number; error?: string }> {
  const record = await getGoogleTokenRecord();
  if (!record) return { linked: false, created: 0, deleted: 0 };

  let accessToken = record.token;
  if (!accessToken && record.refreshToken) {
    accessToken = await refreshGoogleAccessToken(record.refreshToken, record.ownerUserId);
  }
  if (!accessToken) {
    return { linked: false, created: 0, deleted: 0, error: "ADMIN_REAUTH_REQUIRED" };
  }

  const fetchWithRefresh = async (url: string, init: RequestInit) => {
    let res = await fetch(url, {
      ...init,
      headers: { ...(init.headers ?? {}), Authorization: `Bearer ${accessToken}` },
    });
    if (res.status === 401 && record.refreshToken) {
      const refreshed = await refreshGoogleAccessToken(record.refreshToken, record.ownerUserId);
      if (refreshed) {
        accessToken = refreshed;
        res = await fetch(url, {
          ...init,
          headers: { ...(init.headers ?? {}), Authorization: `Bearer ${accessToken}` },
        });
      }
    }
    return res;
  };

  const { data: dbRows, error: dbError } = await supabase
    .from("reservations")
    .select("id, date, time, services, customer_name, phone, status")
    .gte("date", fromDate)
    .lte("date", toDate)
    .eq("status", "confirmed");
  if (dbError) throw dbError;

  const reservations = (dbRows ?? []) as {
    id: number;
    date: string;
    time: string;
    services: string[] | null;
    customer_name: string | null;
    phone: string | null;
  }[];

  const listUrl = new URL("https://www.googleapis.com/calendar/v3/calendars/primary/events");
  listUrl.searchParams.set("timeMin", `${shiftIsoDate(fromDate, -1)}T00:00:00Z`);
  listUrl.searchParams.set("timeMax", `${shiftIsoDate(toDate, 1)}T23:59:59Z`);
  listUrl.searchParams.set("singleEvents", "true");
  listUrl.searchParams.set("maxResults", "500");
  listUrl.searchParams.set("timeZone", "America/Mexico_City");

  const listRes = await fetchWithRefresh(listUrl.toString(), { method: "GET" });
  if (!listRes.ok) {
    if (listRes.status === 401) {
      return { linked: false, created: 0, deleted: 0, error: "ADMIN_REAUTH_REQUIRED" };
    }
    return { linked: true, created: 0, deleted: 0, error: `LIST_${listRes.status}` };
  }

  const listJson = await listRes.json();
  const rawItems: GoogleEventItem[] = Array.isArray(listJson?.items) ? listJson.items : [];

  // Filtra solo eventos de citas de la barbería cuya fecha local caiga en [fromDate, toDate].
  const barberEvents = rawItems.filter(ev => {
    const startDate = ev.start?.dateTime?.slice(0, 10) ?? "";
    return startDate >= fromDate && startDate <= toDate && isBarbershopCalendarEvent(ev);
  });

  const matchedEventIds = new Set<string>();
  let created = 0;
  let deleted = 0;

  // 1) Empareja reservas confirmadas con eventos existentes; crea las faltantes.
  for (const r of reservations) {
    const match = barberEvents.find(ev => ev.id && !matchedEventIds.has(ev.id) && eventMatchesReservation(ev, r));
    if (match?.id) {
      matchedEventIds.add(match.id);
      continue;
    }

    const eventPayload = await buildVerifiedGoogleEvent(r);
    if (!eventPayload) continue;
    const createRes = await fetchWithRefresh("https://www.googleapis.com/calendar/v3/calendars/primary/events", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(eventPayload),
    });
    if (createRes.ok) created += 1;
  }

  // 2) Elimina de Google Calendar eventos de citas que ya no existen en la BD (incluyendo cuando quedan 0 citas).
  for (const ev of barberEvents) {
    if (!ev.id || matchedEventIds.has(ev.id)) continue;
    const delRes = await fetchWithRefresh(
      `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(ev.id)}`,
      { method: "DELETE" },
    );
    if (delRes.ok || delRes.status === 404 || delRes.status === 410) {
      deleted += 1;
    }
  }

  return { linked: true, created, deleted };
}

async function deleteMatchingGoogleCalendarEvent(reservation: {
  date: string;
  time: string;
  customer_name?: string | null;
  phone?: string | null;
}): Promise<{ calendarDeleted: boolean; calendarSkipped?: boolean; calendarError?: string }> {
  const parsed = parseTime12hTo24(String(reservation.time ?? ""));
  const dateKey = String(reservation.date ?? "").slice(0, 10);
  if (!parsed || !datePattern.test(dateKey)) {
    return { calendarDeleted: false, calendarSkipped: true };
  }

  const record = await getGoogleTokenRecord();
  if (!record) {
    return { calendarDeleted: false, calendarSkipped: true };
  }

  let accessToken = record.token;
  if (!accessToken && record.refreshToken) {
    accessToken = await refreshGoogleAccessToken(record.refreshToken, record.ownerUserId);
  }
  if (!accessToken) {
    return { calendarDeleted: false, calendarError: "GOOGLE_TOKEN_UNAVAILABLE" };
  }

  const listUrl = new URL("https://www.googleapis.com/calendar/v3/calendars/primary/events");
  listUrl.searchParams.set("timeMin", `${shiftIsoDate(dateKey, -1)}T00:00:00Z`);
  listUrl.searchParams.set("timeMax", `${shiftIsoDate(dateKey, 1)}T23:59:59Z`);
  listUrl.searchParams.set("singleEvents", "true");
  listUrl.searchParams.set("timeZone", "America/Mexico_City");

  const fetchWithRefresh = async (url: string, init: RequestInit) => {
    let res = await fetch(url, {
      ...init,
      headers: { ...(init.headers ?? {}), Authorization: `Bearer ${accessToken}` },
    });
    if (res.status === 401 && record.refreshToken) {
      const refreshed = await refreshGoogleAccessToken(record.refreshToken, record.ownerUserId);
      if (refreshed) {
        accessToken = refreshed;
        res = await fetch(url, {
          ...init,
          headers: { ...(init.headers ?? {}), Authorization: `Bearer ${accessToken}` },
        });
      }
    }
    return res;
  };

  try {
    const listRes = await fetchWithRefresh(listUrl.toString(), { method: "GET" });
    if (!listRes.ok) {
      return { calendarDeleted: false, calendarError: `LIST_${listRes.status}` };
    }
    const listJson = await listRes.json();
    const items: GoogleEventItem[] = Array.isArray(listJson?.items) ? listJson.items : [];

    const expectedPrefix = `${dateKey}T${String(parsed.hour).padStart(2, "0")}:${String(parsed.minute).padStart(2, "0")}`;
    const phoneDigits = String(reservation.phone ?? "").replace(/\D/g, "");
    const customerNameLower = String(reservation.customer_name ?? "").trim().toLowerCase();

    const sameSlotBarberEvents = items.filter(ev => {
      const startDt = ev.start?.dateTime ?? "";
      if (!startDt.startsWith(expectedPrefix)) return false;
      const summary = ev.summary ?? "";
      const desc = ev.description ?? "";
      return summary.startsWith("Cita:") || desc.includes("Cliente:");
    });

    if (sameSlotBarberEvents.length === 0) {
      return { calendarDeleted: false, calendarSkipped: true };
    }

    const exactMatches = sameSlotBarberEvents.filter(ev => {
      const desc = ev.description ?? "";
      const descDigits = desc.replace(/\D/g, "");
      const phoneMatch = phoneDigits.length >= 7 && descDigits.includes(phoneDigits);
      const nameMatch = customerNameLower.length >= 2 && desc.toLowerCase().includes(customerNameLower);
      return phoneMatch || nameMatch;
    });

    const targets = exactMatches.length > 0 ? exactMatches : sameSlotBarberEvents;
    let deletedCount = 0;

    for (const ev of targets) {
      if (!ev.id) continue;
      const delRes = await fetchWithRefresh(
        `https://www.googleapis.com/calendar/v3/calendars/primary/events/${encodeURIComponent(ev.id)}`,
        { method: "DELETE" },
      );
      if (delRes.ok || delRes.status === 404 || delRes.status === 410) {
        deletedCount += 1;
      }
    }

    return deletedCount > 0
      ? { calendarDeleted: true }
      : { calendarDeleted: false, calendarError: "DELETE_FAILED" };
  } catch (err) {
    console.error("Error borrando evento en Google Calendar:", err);
    return { calendarDeleted: false, calendarError: "CALENDAR_EXCEPTION" };
  }
}

const accessCodeInput = (code: string) => encoder.encode(JSON.stringify(["admin-reservations:login", code]));
const sessionInput = (expires: string) => encoder.encode(JSON.stringify(["admin-reservations:session", expires, adminCode]));

const issueSession = async (remember = false) => {
  const duration = remember ? rememberedSessionDuration : defaultSessionDuration;
  const expires = String(Date.now() + duration);
  const signature = await crypto.subtle.sign("HMAC", await signingKey, sessionInput(expires));
  const hex = Array.from(new Uint8Array(signature), byte => byte.toString(16).padStart(2, "0")).join("");
  return `${expires}.${hex}`;
};

const isValidSession = async (token: unknown) => {
  const session = typeof token === "string" && /^(\d{13})\.([a-f0-9]{64})$/.exec(token);
  if (!session || Number(session[1]) <= Date.now()) return false;

  const signature = Uint8Array.from(session[2].match(/../g)!, pair => parseInt(pair, 16));
  return crypto.subtle.verify("HMAC", await signingKey, signature, sessionInput(session[1]));
};

Deno.serve(async request => {
  if (request.method === "OPTIONS") return new Response("ok", { headers: corsHeaders });
  if (request.method !== "POST") return json({ error: "Método no permitido" }, 405);
  if (adminCode.length < minAccessCodeLength) return json({ error: "El acceso de administración no está configurado" }, 503);

  const body = await request.json().catch(() => null);

  try {
    if (body?.action === "login") {
      const code = body.accessCode;
      if (typeof code !== "string" || code.length < minAccessCodeLength || code.length > 256) {
        return json({ error: "Código incorrecto" }, 401);
      }
      const key = await signingKey;
      const expected = await crypto.subtle.sign("HMAC", key, accessCodeInput(adminCode));
      if (!await crypto.subtle.verify("HMAC", key, expected, accessCodeInput(code))) {
        return json({ error: "Código incorrecto" }, 401);
      }

      const response = json({ token: await issueSession(Boolean(body.remember)) });
      response.headers.set("Cache-Control", "no-store");
      return response;
    }

    if (!await isValidSession(body?.token)) return json({ error: "Sesión de administración inválida o vencida" }, 401);
    if (body?.action === "session") {
      if (body.remember === true) {
        const response = json({ authenticated: true, token: await issueSession(true) });
        response.headers.set("Cache-Control", "no-store");
        return response;
      }
      return json({ authenticated: true });
    }

    if (body?.action === "list") {
      if (body.mode === "upcoming") {
        const fromDate = typeof body.fromDate === "string" ? body.fromDate.trim() : "";
        if (!datePattern.test(fromDate)) return json({ error: "Fecha inválida" }, 400);

        const { data, error } = await supabase
          .from("reservations")
          .select("id, services, date, time, customer_name, phone, email, status, user_id, attended_at")
          .gte("date", fromDate)
          .order("date", { ascending: true })
          .limit(150);
        if (error) throw error;
        return json({ reservations: sortReservationsChronologically(data ?? []) });
      }

      const date = typeof body.date === "string" ? body.date.trim() : "";
      if (!datePattern.test(date)) return json({ error: "Fecha inválida" }, 400);

      const { data, error } = await supabase
        .from("reservations")
        .select("id, services, date, time, customer_name, phone, email, status, user_id, attended_at")
        .eq("date", date);
      if (error) throw error;
      return json({ reservations: sortReservationsChronologically(data ?? []) });
    }

    if (body?.action === "customers") {
      const { data, error } = await supabase.rpc("admin_list_customers");
      if (error) throw error;
      const list = Array.isArray(data) ? data : [];
      const customers = list.map((item: { email?: string }) => ({
        ...item,
        is_protected: protectedAdminEmails.has((item.email ?? "").trim().toLowerCase()),
      }));
      return json({ customers });
    }

    if (body?.action === "add_stamp" || body?.action === "remove_stamp") {
      const userId = typeof body.userId === "string" ? body.userId.trim() : "";
      if (!uuidPattern.test(userId)) return json({ error: "Usuario inválido" }, 400);

      const rpcName = body.action === "add_stamp" ? "admin_add_stamp" : "admin_remove_stamp";
      const { data, error } = await supabase.rpc(rpcName, { p_user_id: userId });
      if (error) throw error;
      return json(data);
    }

    if (body?.action === "referral_bonus") {
      const invitedUserId = typeof body.invitedUserId === "string" ? body.invitedUserId.trim() : "";
      const inviterUserId = typeof body.inviterUserId === "string" ? body.inviterUserId.trim() : "";
      if (!uuidPattern.test(invitedUserId) || !uuidPattern.test(inviterUserId) || invitedUserId === inviterUserId) {
        return json({ error: "Selecciona dos usuarios distintos" }, 400);
      }

      const { data, error } = await supabase.rpc("admin_award_referral_both", {
        p_invited_user_id: invitedUserId,
        p_inviter_user_id: inviterUserId,
      });
      if (error) throw error;
      return json(data);
    }

    if (body?.action === "delete_user") {
      const userId = typeof body.userId === "string" ? body.userId.trim() : "";
      if (!uuidPattern.test(userId)) return json({ error: "Usuario inválido" }, 400);

      const { data: userLookup, error: lookupError } = await supabase.auth.admin.getUserById(userId);
      if (lookupError) throw lookupError;
      const targetEmail = (userLookup.user?.email ?? "").trim().toLowerCase();
      if (targetEmail && protectedAdminEmails.has(targetEmail)) {
        return json({ error: "No se puede eliminar una cuenta de administrador" }, 403);
      }

      const { error: deleteError } = await supabase.auth.admin.deleteUser(userId);
      if (deleteError) throw deleteError;
      return json({ deleted: true });
    }

    if (body?.action === "sync_calendar") {
      const mode = body.mode === "upcoming" ? "upcoming" : "day";
      if (mode === "upcoming") {
        const fromDate = typeof body.fromDate === "string" ? body.fromDate.trim() : "";
        if (!datePattern.test(fromDate)) return json({ error: "Fecha inválida" }, 400);
        const toDate = shiftIsoDate(fromDate, 30);
        const result = await syncDateRangeWithGoogleCalendar(fromDate, toDate);
        return json({ ok: true, ...result });
      }

      const date = typeof body.date === "string" ? body.date.trim() : "";
      if (!datePattern.test(date)) return json({ error: "Fecha inválida" }, 400);
      const result = await syncDateRangeWithGoogleCalendar(date, date);
      return json({ ok: true, ...result });
    }

    if (body?.action === "analytics") {
      const { data, error } = await supabase
        .from("reservations")
        .select("id, date, time, services, status, user_id, attended_at")
        .order("date", { ascending: false })
        .limit(1000);
      if (error) throw error;
      return json({ reservations: data ?? [] });
    }

    if (body?.action === "list_schedule") {
      const { data, error } = await supabase
        .from("schedule_overrides")
        .select("date, is_closed, blocked_times, note, updated_at")
        .order("date", { ascending: true });
      if (error) {
        if (error.code === "42P01" || error.code === "PGRST205") {
          return json({ overrides: [], missingTable: true });
        }
        throw error;
      }
      return json({ overrides: data ?? [] });
    }

    if (body?.action === "save_schedule") {
      const date = typeof body.date === "string" ? body.date.trim() : "";
      if (!datePattern.test(date)) return json({ error: "Fecha inválida" }, 400);
      const isClosed = Boolean(body.isClosed);
      const rawTimes = Array.isArray(body.blockedTimes) ? body.blockedTimes : [];
      const blockedTimes = isClosed
        ? []
        : Array.from(
            new Set(
              rawTimes
                .filter((item: unknown): item is string => typeof item === "string")
                .map((item: string) => item.trim().toUpperCase())
                .filter((item: string) => timeSlotPattern.test(item)),
            ),
          );
      const note =
        typeof body.note === "string" && body.note.trim().length > 0 ? body.note.trim().slice(0, 120) : null;

      const { data, error } = await supabase
        .from("schedule_overrides")
        .upsert(
          {
            date,
            is_closed: isClosed,
            blocked_times: blockedTimes,
            note,
            updated_at: new Date().toISOString(),
          },
          { onConflict: "date" },
        )
        .select("date, is_closed, blocked_times, note, updated_at")
        .single();
      if (error) {
        if (error.code === "42P01" || error.code === "PGRST205") {
          return json(
            { error: "Falta ejecutar la migración 20261213120000_schedule_overrides.sql en Supabase." },
            503,
          );
        }
        throw error;
      }
      return json({ override: data });
    }

    if (body?.action === "reset_schedule") {
      const date = typeof body.date === "string" ? body.date.trim() : "";
      if (!datePattern.test(date)) return json({ error: "Fecha inválida" }, 400);

      const { error } = await supabase.from("schedule_overrides").delete().eq("date", date);
      if (error) {
        if (error.code === "42P01" || error.code === "PGRST205") {
          return json(
            { error: "Falta ejecutar la migración 20261213120000_schedule_overrides.sql en Supabase." },
            503,
          );
        }
        throw error;
      }
      return json({ reset: true, date });
    }

    if (body?.action === "wallet" || body?.action === "stamp" || body?.action === "redeem") {
      const cardCode = typeof body.cardCode === "string" ? body.cardCode.trim().toUpperCase() : "";
      if (!cardCodePattern.test(cardCode)) return json({ error: "Código de tarjeta inválido" }, 400);

      if (body.action === "wallet") {
        const { data, error } = await supabase.rpc("wallet_by_card", { p_card_code: cardCode });
        if (error) throw error;
        return json({ wallet: data ?? null });
      }

      if (body.action === "stamp") {
        const { data, error } = await supabase.rpc("award_walkin_stamp", { p_card_code: cardCode });
        if (error) throw error;
        return json(data);
      }

      if (!rewards.includes(body.reward)) return json({ error: "Regalo inválido" }, 400);
      const { data, error } = await supabase.rpc("redeem_reward", { p_card_code: cardCode, p_reward: body.reward });
      if (error) throw error;
      return json(data);
    }

    if (body?.action !== "delete" && body?.action !== "attend") return json({ error: "Acción inválida" }, 400);

    const reservationId = body.reservationId;
    if (typeof reservationId !== "string" || !/^[1-9]\d{0,18}$/.test(reservationId) || BigInt(reservationId) > 9223372036854775807n) {
      return json({ error: "ID de reserva inválido" }, 400);
    }

    if (body.action === "attend") {
      const { data, error } = await supabase.rpc("mark_reservation_attended", { p_reservation_id: reservationId });
      if (error) throw error;
      return json(data);
    }

    const { data, error } = await supabase
      .from("reservations")
      .delete()
      .eq("id", reservationId)
      .select("id, date, time, customer_name, phone");
    if (error) throw error;

    const deletedRow = data?.[0];
    if (!deletedRow) {
      return json({ deleted: false, calendarDeleted: false });
    }

    const calendarResult = await deleteMatchingGoogleCalendarEvent(deletedRow);
    return json({ deleted: true, ...calendarResult });
  } catch (error) {
    console.error("Error administrando reservas:", error);
    return json({ error: "No se pudo completar la operación" }, 500);
  }
});
