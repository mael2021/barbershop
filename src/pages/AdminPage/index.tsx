import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router";
import {
  ArrowLeft,
  BarChart3,
  Calendar,
  CalendarCheck,
  CalendarClock,
  Camera,
  Eye,
  EyeOff,
  Lock,
  LogOut,
  QrCode,
  Scissors,
  Shield,
  Users,
} from "lucide-react";
import { toast } from "@pheralb/toast";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { InstallAppButton } from "@/components/InstallAppButton";
import { MasterCutsWordmark } from "@/components/MasterCutsWordmark";
import { GOOGLE_CALENDAR_SCOPES } from "@/lib/google";
import { stampGoal } from "@/lib/visitCard";
import { supabase } from "@/supabase/client";
import { AnalyticsPanel } from "./AnalyticsPanel";
import { CustomersPanel } from "./CustomersPanel";
import { GoogleCalendarPanel } from "./GoogleCalendarPanel";
import { ReservationsPanel } from "./ReservationsPanel";
import { SchedulePanel } from "./SchedulePanel";
import { WalletLookup } from "./WalletLookup";
import {
  adminResponseStatus,
  sortReservations,
  toLocalDateKey,
  type AdminTab,
  type Appointment,
  type CustomerRecord,
  type DateFilterMode,
  type DbReservation,
} from "./types";

const adminSessionKey = "master-cuts:admin-session";

const clearStoredAdminSession = () => {
  try {
    localStorage.removeItem(adminSessionKey);
    sessionStorage.removeItem(adminSessionKey);
  } catch {
    // El panel también puede usar una sesión en memoria.
  }
};

const adminAccessError = (status: number | undefined, unauthorizedMessage: string) => {
  if (status === 401) return unauthorizedMessage;
  if (status === 404) return "La función admin-reservations aún no está desplegada en Supabase.";
  if (status === 503) return "Falta configurar ADMIN_ACCESS_CODE en Supabase.";
  return "No se pudo verificar el acceso. Inténtalo de nuevo.";
};

const parseTime12hTo24 = (timeStr: string) => {
  const match = timeStr.match(/(\d+):(\d+)\s*(AM|PM)/i);
  if (!match) return { hour: 0, minute: 0 };
  const [, hh, mm, period] = match;
  let hour = parseInt(hh, 10);
  const minute = parseInt(mm, 10);
  const p = period.toUpperCase();
  if (p === "AM" && hour === 12) hour = 0;
  if (p === "PM" && hour !== 12) hour += 12;
  return { hour, minute };
};

const buildEventFromReservation = (r: DbReservation) => {
  const [year, month, day] = r.date.split("-").map(Number);
  const { hour, minute } = parseTime12hTo24(r.time);
  const startDateTime = `${year}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}T${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}:00`;
  const end = new Date(year, month - 1, day, hour, minute);
  end.setMinutes(end.getMinutes() + 60);
  const endDateTime = `${end.getFullYear()}-${String(end.getMonth() + 1).padStart(2, "0")}-${String(end.getDate()).padStart(2, "0")}T${String(end.getHours()).padStart(2, "0")}:${String(end.getMinutes()).padStart(2, "0")}:00`;
  const servicesText = Array.isArray(r.services) ? r.services.join(", ") : "";
  return {
    summary: `Cita: ${servicesText}`,
    description: `Cliente: ${r.customer_name}\nTeléfono: ${r.phone || ""}`,
    start: { dateTime: startDateTime, timeZone: "America/Mexico_City" },
    end: { dateTime: endDateTime, timeZone: "America/Mexico_City" },
  };
};

const getDayBounds = (dateStr: string) => {
  const [y, m, d] = dateStr.split("-").map(Number);
  return {
    timeMin: new Date(y, m - 1, d, 0, 0, 0).toISOString(),
    timeMax: new Date(y, m - 1, d, 23, 59, 59).toISOString(),
  };
};

const eventsMatchReservation = (event: Appointment, r: DbReservation) => {
  if (!event?.start?.dateTime || !event?.end?.dateTime) return false;
  const eventStart = new Date(event.start.dateTime);
  const eventEnd = new Date(event.end.dateTime);
  const [y, m, d] = r.date.split("-").map(Number);
  const { hour, minute } = parseTime12hTo24(r.time);
  const rStart = new Date(y, m - 1, d, hour, minute, 0);
  const rEnd = new Date(rStart.getTime());
  rEnd.setMinutes(rEnd.getMinutes() + 60);
  const overlaps = !(eventEnd <= rStart || eventStart >= rEnd);
  const desc = event.description || "";
  const phone = (r.phone || "").toString();
  const hasClient = desc.includes("Cliente:") && (phone === "" || desc.includes(phone));
  const summaryOk = typeof event.summary === "string" && event.summary.startsWith("Cita:");
  return overlaps && (hasClient || summaryOk);
};

export const AdminPage = () => {
  const [isLoadingLink, setIsLoadingLink] = useState(true);
  const [isLinked, setIsLinked] = useState(false);
  const [adminSession, setAdminSession] = useState<string | null>(null);
  const isAuthenticated = Boolean(adminSession);

  const [isCheckingAccess, setIsCheckingAccess] = useState(false);
  const [accessCode, setAccessCode] = useState("");
  const [showCode, setShowCode] = useState(false);
  const [codeError, setCodeError] = useState("");
  const [rememberCode, setRememberCode] = useState(true);

  const [activeTab, setActiveTab] = useState<AdminTab>(() => {
    if (typeof window !== "undefined") {
      const params = new URLSearchParams(window.location.search);
      if (params.get("scan") === "1" || params.get("tab") === "scanner") return "scanner";
    }
    return "reservations";
  });
  const [quickScanTrigger, setQuickScanTrigger] = useState(() => {
    if (typeof window !== "undefined" && new URLSearchParams(window.location.search).get("scan") === "1") {
      return 1;
    }
    return 0;
  });
  const [selectedDate, setSelectedDate] = useState(() => toLocalDateKey(new Date()));
  const [dateMode, setDateMode] = useState<DateFilterMode>("day");

  const [dbReservations, setDbReservations] = useState<DbReservation[]>([]);
  const [loadingDbReservations, setLoadingDbReservations] = useState(false);
  const [deletingDbReservation, setDeletingDbReservation] = useState<string | number | null>(null);
  const [attendingDbReservation, setAttendingDbReservation] = useState<string | number | null>(null);

  const [customers, setCustomers] = useState<CustomerRecord[]>([]);
  const [loadingCustomers, setLoadingCustomers] = useState(false);
  const [customersError, setCustomersError] = useState("");

  const [todayAppointments, setTodayAppointments] = useState<Appointment[]>([]);
  const [loadingAppointments, setLoadingAppointments] = useState(false);
  const [deletingAppointment, setDeletingAppointment] = useState<string | null>(null);
  const [isSyncingDbToGoogle, setIsSyncingDbToGoogle] = useState(false);
  const hasAutoSyncedRef = useRef(false);

  const closeAdminSession = useCallback((expiredMessage?: string) => {
    clearStoredAdminSession();
    setAdminSession(null);
    setDbReservations([]);
    setCustomers([]);
    if (expiredMessage) setCodeError(expiredMessage);
  }, []);

  const handleSessionExpired = useCallback(() => {
    closeAdminSession("Tu sesión venció. Ingresa el código de acceso para volver a intentarlo.");
  }, [closeAdminSession]);

  // Restaurar sesión admin guardada (y renovar el token de 30 días si se guardó en localStorage)
  useEffect(() => {
    let token: string | null = null;
    let fromLocalStorage = false;
    try {
      localStorage.removeItem("adminAccessCode");
      const persisted = localStorage.getItem(adminSessionKey);
      if (persisted) {
        token = persisted;
        fromLocalStorage = true;
      } else {
        token = sessionStorage.getItem(adminSessionKey);
      }
    } catch {
      return;
    }
    if (!token) return;

    let ignore = false;
    setIsCheckingAccess(true);
    void supabase.functions
      .invoke<{ authenticated: boolean; token?: string }>("admin-reservations", {
        body: { action: "session", token, remember: fromLocalStorage },
      })
      .then(({ data, error }) => {
        if (ignore) return;
        if (data?.authenticated) {
          const activeToken = data.token ?? token;
          if (fromLocalStorage && data.token) {
            try {
              localStorage.setItem(adminSessionKey, data.token);
            } catch {
              // Ignorar si el almacenamiento está bloqueado.
            }
          }
          setAdminSession(activeToken);
        } else {
          const status = adminResponseStatus(error);
          if (status === 401) clearStoredAdminSession();
          setCodeError(adminAccessError(status, "Tu sesión venció. Ingresa el código de acceso."));
        }
        setIsCheckingAccess(false);
      });

    return () => {
      ignore = true;
    };
  }, []);

  // Estado de vinculación con Google Calendar
  useEffect(() => {
    const checkExistingLink = async () => {
      try {
        const {
          data: { session },
        } = await supabase.auth.getSession();
        if (!session) {
          setIsLinked(false);
          return;
        }

        const response = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/store-google-token`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${session.access_token}`,
          },
          body: JSON.stringify({ action: "retrieve" }),
        });

        if (response.ok) {
          const result = (await response.json()) as { token?: string };
          setIsLinked(Boolean(result.token));
        } else {
          setIsLinked(false);
        }
      } catch (error) {
        console.error("Error al verificar vinculación con Google:", error);
        setIsLinked(false);
      }
    };

    const handleAuthCallback = async () => {
      try {
        const {
          data: { session },
          error: sessionError,
        } = await supabase.auth.getSession();

        if (sessionError) {
          console.error("Error al obtener sesión:", sessionError);
          setIsLoadingLink(false);
          return;
        }

        if (session?.provider_token && session?.provider_refresh_token) {
          const response = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/store-google-token`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${session.access_token}`,
            },
            body: JSON.stringify({
              action: "store",
              token: session.provider_token,
              refresh_token: session.provider_refresh_token,
            }),
          });

          if (response.ok) {
            setIsLinked(true);
            toast.success({
              text: "¡Cuenta vinculada exitosamente! 🎉",
              description: "Tu cuenta de Google Calendar ha sido vinculada correctamente.",
            });
            window.history.replaceState(null, "", window.location.pathname);
          } else {
            toast.error({
              text: "Error al guardar los tokens",
              description: "Hubo un problema al guardar los tokens de Google Calendar.",
            });
          }
        } else {
          await checkExistingLink();
        }
      } catch (error) {
        console.error("Error en handleAuthCallback:", error);
      } finally {
        setIsLoadingLink(false);
      }
    };

    void handleAuthCallback();

    const {
      data: { subscription },
    } = supabase.auth.onAuthStateChange(async (event, session) => {
      if (event === "SIGNED_IN" && session?.provider_token && session?.provider_refresh_token) {
        try {
          const response = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/store-google-token`, {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${session.access_token}`,
            },
            body: JSON.stringify({
              action: "store",
              token: session.provider_token,
              refresh_token: session.provider_refresh_token,
            }),
          });

          if (response.ok) {
            setIsLinked(true);
            toast.success({
              text: "¡Cuenta vinculada exitosamente! 🎉",
              description: "Tu cuenta de Google Calendar ha sido vinculada correctamente.",
            });
          }
        } catch (error) {
          console.error("Error guardando tokens:", error);
        }
      } else if (event === "SIGNED_OUT") {
        setIsLinked(false);
      }
    });

    return () => {
      subscription.unsubscribe();
    };
  }, []);

  // Verificación periódica del token de Google
  useEffect(() => {
    if (!isAuthenticated || !isLinked) return;

    const checkTokenStatus = async () => {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session) return;

      try {
        const response = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/store-google-token`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${session.access_token}`,
          },
          body: JSON.stringify({ action: "check_token_status" }),
        });
        if (!response.ok) return;

        const data = (await response.json()) as { status?: string };
        if (data.status === "reauth_required") {
          setIsLinked(false);
          toast.error({
            text: "Conexión expirada",
            description: "Tu conexión con Google expiró. Vuelve a vincular tu cuenta.",
          });
        }
      } catch (error) {
        console.error("Error al verificar token de Google:", error);
      }
    };

    void checkTokenStatus();
    const interval = setInterval(() => void checkTokenStatus(), 15 * 60 * 1000);
    return () => clearInterval(interval);
  }, [isAuthenticated, isLinked]);

  // Cargar clientes registrados y sus estadísticas
  const loadCustomers = useCallback(async () => {
    if (!adminSession) return;
    setLoadingCustomers(true);
    setCustomersError("");
    try {
      const { data, error } = await supabase.functions.invoke<{ customers: CustomerRecord[] }>("admin-reservations", {
        body: { action: "customers", token: adminSession },
      });
      if (adminResponseStatus(error) === 401) {
        handleSessionExpired();
        return;
      }
      if (error || !data) throw error ?? new Error("Respuesta vacía");
      setCustomers(Array.isArray(data.customers) ? data.customers : []);
    } catch (error) {
      console.error("Error cargando clientes:", error);
      setCustomersError(
        "No se pudo cargar la lista de usuarios. Asegúrate de aplicar la migración 20261212180000_admin_customers_stamps.sql en Supabase.",
      );
    } finally {
      setLoadingCustomers(false);
    }
  }, [adminSession, handleSessionExpired]);

  // Cargar citas de la base de datos en orden cronológico
  const loadDbReservations = useCallback(
    async (dateOverride?: string, modeOverride?: DateFilterMode) => {
      if (!adminSession) return;
      setLoadingDbReservations(true);
      const targetDate = dateOverride ?? selectedDate;
      const targetMode = modeOverride ?? dateMode;
      try {
        const body =
          targetMode === "upcoming"
            ? { action: "list", token: adminSession, mode: "upcoming", fromDate: toLocalDateKey(new Date()) }
            : { action: "list", token: adminSession, date: targetDate };

        const { data, error } = await supabase.functions.invoke<{ reservations: DbReservation[] }>(
          "admin-reservations",
          { body },
        );
        if (adminResponseStatus(error) === 401) {
          handleSessionExpired();
          return;
        }
        if (!error && data?.reservations) {
          setDbReservations(sortReservations(data.reservations));
          return;
        }

        // Respaldo directo si la función aún no tiene el modo solicitado
        const query = supabase.from("reservations").select("id, services, date, time, customer_name, phone, status");
        const fallback =
          targetMode === "upcoming"
            ? await query.gte("date", toLocalDateKey(new Date())).limit(150)
            : await query.eq("date", targetDate);
        if (fallback.error) throw fallback.error;
        setDbReservations(sortReservations((fallback.data as DbReservation[]) || []));
      } catch (error) {
        console.error("Error al cargar reservas de BD:", error);
        toast.error({
          text: "Error al cargar reservas",
          description: "No se pudieron cargar las reservas de la base de datos.",
        });
      } finally {
        setLoadingDbReservations(false);
      }
    },
    [adminSession, dateMode, handleSessionExpired, selectedDate],
  );

  // Cargar eventos de Google Calendar
  const loadGoogleAppointments = useCallback(
    async (dateToLoad?: string) => {
      if (!isLinked) return;
      setLoadingAppointments(true);
      try {
        const {
          data: { session },
        } = await supabase.auth.getSession();
        if (!session) return;

        const targetDate = dateToLoad || selectedDate;
        const { timeMin, timeMax } = getDayBounds(targetDate);

        const response = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/store-google-token`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${session.access_token}`,
          },
          body: JSON.stringify({
            action: "get_events",
            timeMin,
            timeMax,
            timeZone: "America/Mexico_City",
          }),
        });

        if (!response.ok) {
          const errorData = (await response.json()) as { error?: string | { message?: string } };
          const errorMessage =
            typeof errorData.error === "object"
              ? errorData.error?.message || JSON.stringify(errorData.error)
              : errorData.error;
          if (errorMessage && (errorMessage.includes("ADMIN_REAUTH_REQUIRED") || errorMessage.includes("REAUTH_REQUIRED"))) {
            setIsLinked(false);
            toast.error({
              text: "Conexión expirada",
              description: "Tu conexión con Google expiró. Vuelve a vincular tu cuenta.",
            });
            return;
          }
          throw new Error(errorMessage || "No se pudieron cargar los eventos");
        }

        const data = (await response.json()) as { items?: Appointment[]; events?: Appointment[] };
        setTodayAppointments(data.events ?? data.items ?? []);
      } catch (error) {
        console.error("Error al cargar citas de Google:", error);
      } finally {
        setLoadingAppointments(false);
      }
    },
    [isLinked, selectedDate],
  );

  useEffect(() => {
    if (isAuthenticated) {
      void loadDbReservations();
    }
  }, [isAuthenticated, loadDbReservations]);

  useEffect(() => {
    if (isAuthenticated) {
      void loadCustomers();
    }
  }, [isAuthenticated, loadCustomers]);

  useEffect(() => {
    if (isAuthenticated && isLinked && !isLoadingLink) {
      void loadGoogleAppointments();
    }
  }, [isAuthenticated, isLinked, isLoadingLink, loadGoogleAppointments]);

  const fetchGoogleEventsForDate = async (dateStr: string): Promise<Appointment[]> => {
    const { timeMin, timeMax } = getDayBounds(dateStr);
    const {
      data: { session },
    } = await supabase.auth.getSession();
    const response = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/store-google-token`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${session?.access_token || import.meta.env.VITE_SUPABASE_ANON_KEY}`,
      },
      body: JSON.stringify({ action: "get_events", timeMin, timeMax, timeZone: "America/Mexico_City" }),
    });
    if (!response.ok) {
      const err = (await response.json()) as { error?: string; message?: string };
      throw new Error(typeof err.error === "string" ? err.error : err.message || "Error al obtener eventos");
    }
    const payload = (await response.json()) as { events?: Appointment[]; items?: Appointment[] };
    const list = payload.events ?? payload.items;
    return Array.isArray(list) ? list : [];
  };

  const syncDbReservationsToGoogle = async () => {
    const targetReservations = dbReservations.filter(r => r.date === selectedDate && (r.status || "confirmed") === "confirmed");
    if (targetReservations.length === 0) {
      toast.warning({ text: "Sin reservas", description: "No hay reservas para sincronizar en esta fecha." });
      return;
    }
    setIsSyncingDbToGoogle(true);
    try {
      let googleEvents: Appointment[] = [];
      try {
        googleEvents = await fetchGoogleEventsForDate(selectedDate);
      } catch (err) {
        const msg = err instanceof Error ? err.message : String(err);
        if (msg.includes("ADMIN_REAUTH_REQUIRED") || msg.includes("No hay administrador")) {
          toast.error({ text: "Conecta Google", description: "Vincula una cuenta de Google Calendar en la pestaña Google Calendar." });
          return;
        }
        throw err;
      }

      let created = 0;
      const {
        data: { session },
      } = await supabase.auth.getSession();
      for (const r of targetReservations) {
        if (googleEvents.some(ev => eventsMatchReservation(ev, r))) continue;
        const resp = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/store-google-token`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${session?.access_token || import.meta.env.VITE_SUPABASE_ANON_KEY}`,
          },
          body: JSON.stringify({ action: "create_event", event_data: buildEventFromReservation(r) }),
        });
        if (resp.ok) created += 1;
      }

      toast.success({
        text: "Sincronización completada",
        description: created > 0 ? `Se crearon ${created} evento(s) en Google Calendar.` : "Todo ya estaba sincronizado.",
      });
      if (created > 0) void loadGoogleAppointments();
    } catch (error) {
      console.error("Error al sincronizar BD -> Google:", error);
      toast.error({ text: "Error al sincronizar", description: "Revisa la conexión con Google o intenta más tarde." });
    } finally {
      setIsSyncingDbToGoogle(false);
    }
  };

  // Auto-sincronizar una sola vez al entrar con Google vinculado
  useEffect(() => {
    if (!isAuthenticated || !isLinked || isLoadingLink || hasAutoSyncedRef.current || dbReservations.length === 0) return;
    hasAutoSyncedRef.current = true;
  }, [isAuthenticated, isLinked, isLoadingLink, dbReservations.length]);

  const handleCodeSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (isCheckingAccess) return;

    setCodeError("");
    setIsCheckingAccess(true);
    try {
      const { data, error } = await supabase.functions.invoke<{ token: string }>("admin-reservations", {
        body: { action: "login", accessCode: accessCode.trim(), remember: rememberCode },
      });
      if (error || !data?.token) {
        setCodeError(adminAccessError(adminResponseStatus(error), "Código incorrecto. Inténtalo nuevamente."));
        return;
      }

      clearStoredAdminSession();
      try {
        const storage = rememberCode ? localStorage : sessionStorage;
        storage.setItem(adminSessionKey, data.token);
      } catch {
        // La sesión sigue disponible mientras el panel esté abierto.
      }
      setAdminSession(data.token);
      setAccessCode("");
    } finally {
      setIsCheckingAccess(false);
    }
  };

  const markDbReservationAttended = async (reservation: DbReservation) => {
    if (!adminSession || attendingDbReservation !== null || reservation.attended_at) return;

    setAttendingDbReservation(reservation.id);
    try {
      const { data, error } = await supabase.functions.invoke<{ found: boolean; has_account: boolean; balance: number | null }>(
        "admin-reservations",
        { body: { action: "attend", token: adminSession, reservationId: String(reservation.id) } },
      );
      if (adminResponseStatus(error) === 401) {
        handleSessionExpired();
        return;
      }
      if (error || !data) throw error ?? new Error("Respuesta vacía");
      if (!data.found) {
        toast.warning({ text: "La reserva ya no existe", description: "Actualiza la lista para ver los cambios." });
        return;
      }

      setDbReservations(previous =>
        previous.map(item => (item.id === reservation.id ? { ...item, attended_at: new Date().toISOString() } : item)),
      );
      if (data.has_account) {
        void loadCustomers();
        toast.success({
          text: "Cita atendida · +1 sello",
          description: `${reservation.customer_name} ahora tiene ${data.balance ?? 1} / ${stampGoal} sellos.`,
        });
      } else {
        toast.success({
          text: "Cita marcada como atendida",
          description: "Reserva de invitado: si se registra con este correo, se sumará su sello automáticamente.",
        });
      }
    } catch (error) {
      console.error("Error al marcar cita como atendida:", error);
      toast.error({ text: "Error al marcar asistencia", description: "Inténtalo de nuevo." });
    } finally {
      setAttendingDbReservation(null);
    }
  };

  const deleteDbReservation = async (reservationId: string | number) => {
    if (!adminSession || deletingDbReservation !== null) return;

    setDeletingDbReservation(reservationId);
    try {
      const { data, error } = await supabase.functions.invoke<{ deleted: boolean }>("admin-reservations", {
        body: { action: "delete", token: adminSession, reservationId: String(reservationId) },
      });
      if (adminResponseStatus(error) === 401) {
        handleSessionExpired();
        return;
      }
      if (error || !data) throw error ?? new Error("Respuesta vacía");

      setDbReservations(previous => previous.filter(reservation => reservation.id !== reservationId));
      if (data.deleted) {
        toast.success({ text: "Reserva eliminada", description: "El horario quedó libre en el formulario." });
      } else {
        toast.warning({ text: "La reserva ya no existe", description: "La lista de citas se actualizó." });
      }
    } catch (error) {
      console.error("Error al eliminar reserva:", error);
      toast.error({ text: "Error al eliminar", description: "No se pudo eliminar la reserva. Inténtalo de nuevo." });
    } finally {
      setDeletingDbReservation(null);
    }
  };

  const deleteGoogleAppointment = async (appointmentId: string) => {
    setDeletingAppointment(appointmentId);
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session) throw new Error("No hay sesión activa");

      const deleteResponse = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/store-google-token`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ action: "delete_event", event_id: appointmentId }),
      });

      if (!deleteResponse.ok) {
        const errorData = (await deleteResponse.json()) as { error?: string };
        if (errorData.error === "REAUTH_REQUIRED" || errorData.error === "ADMIN_REAUTH_REQUIRED") {
          setIsLinked(false);
          toast.error({ text: "Conexión expirada", description: "Vuelve a vincular tu cuenta de Google." });
          return;
        }
        throw new Error(errorData.error || `Error ${deleteResponse.status}`);
      }

      setTodayAppointments(prev => prev.filter(apt => apt.id !== appointmentId));
      toast.success({ text: "Evento eliminado", description: "El evento se eliminó de Google Calendar." });
    } catch (error) {
      toast.error({
        text: "Error al eliminar",
        description: error instanceof Error ? error.message : "No se pudo eliminar el evento.",
      });
    } finally {
      setDeletingAppointment(null);
    }
  };

  const handleGoogleLogin = async () => {
    setIsLoadingLink(true);
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: "google",
        options: {
          scopes: GOOGLE_CALENDAR_SCOPES.join(" "),
          queryParams: { access_type: "offline", prompt: "consent" },
          redirectTo: `${window.location.origin}/admin`,
        },
      });
      if (error) {
        toast.error({ text: "Error al conectar con Google", description: error.message });
      }
    } finally {
      setIsLoadingLink(false);
    }
  };

  const handleUnlink = async () => {
    setIsLoadingLink(true);
    try {
      const {
        data: { session },
      } = await supabase.auth.getSession();
      if (!session) throw new Error("No hay una sesión activa");

      const response = await fetch(`${import.meta.env.VITE_SUPABASE_URL}/functions/v1/store-google-token`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${session.access_token}`,
        },
        body: JSON.stringify({ action: "store", token: null, refresh_token: null }),
      });
      if (!response.ok) throw new Error("Error al desvincular");

      setIsLinked(false);
      await supabase.auth.signOut();
      toast.success({ text: "Cuenta desvinculada", description: "Se eliminó la conexión con Google Calendar." });
    } catch (error) {
      toast.error({
        text: "Error al desvincular",
        description: error instanceof Error ? error.message : "Inténtalo de nuevo.",
      });
    } finally {
      setIsLoadingLink(false);
    }
  };

  // Pantalla de acceso con código (sin cambiar el flujo de código existente)
  if (!isAuthenticated) {
    return (
      <div className="relative flex min-h-screen flex-col items-center justify-center overflow-hidden bg-gradient-to-br from-graffiti-dark via-[#141418] to-black p-4">
        <div className="pointer-events-none absolute inset-0 opacity-20">
          <div className="absolute top-20 left-10 h-40 w-40 rounded-full bg-spray-orange blur-3xl" />
          <div className="absolute right-10 bottom-20 h-44 w-44 rounded-full bg-electric-blue blur-3xl" />
        </div>

        <div className="relative z-10 w-full max-w-md space-y-7 rounded-3xl border border-white/10 bg-[#1c1c22]/95 p-7 shadow-2xl backdrop-blur-md sm:p-8">
          <div className="text-center">
            <div className="mx-auto mb-4 grid size-14 place-items-center rounded-2xl bg-gradient-to-br from-spray-orange to-urban-purple shadow-lg">
              <Shield className="size-7 text-white" />
            </div>
            <div className="mb-2 font-anton leading-none uppercase">
              <MasterCutsWordmark masterClassName="text-3xl" cutsClassName="ml-1.5 text-2xl" />
            </div>
            <h1 className="text-xl font-bold text-white">Panel de Administración</h1>
            <p className="mt-1 text-sm text-gray-400">Ingresa el código de acceso para administrar citas y clientes</p>
          </div>

          <form onSubmit={event => void handleCodeSubmit(event)} className="space-y-5">
            <div className="space-y-1.5">
              <Label htmlFor="accessCode" className="text-xs font-bold tracking-wide text-gray-200 uppercase">
                Código de acceso
              </Label>
              <div className="relative">
                <Input
                  id="accessCode"
                  type={showCode ? "text" : "password"}
                  value={accessCode}
                  onChange={event => setAccessCode(event.target.value)}
                  placeholder="Ingresa el código"
                  className="h-11 border-white/10 bg-[#121216] pr-11 text-base text-white placeholder-gray-500 focus-visible:border-spray-orange sm:text-sm"
                  required
                />
                <button
                  type="button"
                  onClick={() => setShowCode(value => !value)}
                  aria-label={showCode ? "Ocultar código" : "Mostrar código"}
                  className="absolute inset-y-0 right-0 grid w-11 cursor-pointer place-items-center text-gray-400 hover:text-white"
                >
                  {showCode ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                </button>
              </div>
              {codeError && (
                <p role="alert" className="text-sm text-red-400">
                  {codeError}
                </p>
              )}
            </div>

            <label className="flex cursor-pointer items-center gap-2.5 text-sm text-gray-300">
              <input
                type="checkbox"
                checked={rememberCode}
                onChange={event => setRememberCode(event.target.checked)}
                className="size-4 cursor-pointer rounded border-white/20 bg-[#121216] accent-spray-orange"
              />
              Recordar mi sesión en este dispositivo (30 días)
            </label>

            <Button
              type="submit"
              disabled={isCheckingAccess}
              className="h-11 w-full cursor-pointer bg-gradient-to-r from-spray-orange to-electric-blue font-bold text-white uppercase hover:opacity-90"
            >
              <Lock className="mr-2 size-4" />
              {isCheckingAccess ? "Verificando acceso…" : "Entrar al panel"}
            </Button>
          </form>

          <div className="space-y-3 border-t border-white/10 pt-4 text-center">
            <InstallAppButton target="admin" variant="subtle" label="Agregar panel Admin al teléfono" className="w-full" />
            <Link to="/" className="inline-flex items-center gap-1.5 text-sm text-gray-400 transition-colors hover:text-white">
              <ArrowLeft className="size-4" />
              Volver al inicio
            </Link>
          </div>
        </div>
      </div>
    );
  }

  const readyForGiftCount = customers.filter(c => c.balance >= stampGoal).length;

  const tabs: { id: AdminTab; label: string; mobileLabel: string; icon: typeof Calendar; badge?: number; highlight?: boolean }[] = [
    { id: "schedule", label: "Horarios", mobileLabel: "Horarios", icon: CalendarClock },
    { id: "reservations", label: "Citas", mobileLabel: "Citas", icon: Calendar, badge: dbReservations.length },
    { id: "scanner", label: "Escáner QR", mobileLabel: "QR", icon: QrCode },
    {
      id: "customers",
      label: "Clientes y Sellos",
      mobileLabel: "Clientes",
      icon: Users,
      badge: customers.length,
      highlight: readyForGiftCount > 0,
    },
    { id: "analytics", label: "Analíticas", mobileLabel: "Analíticas", icon: BarChart3 },
    { id: "calendar", label: "Google Calendar", mobileLabel: "Calendar", icon: CalendarCheck },
  ];

  const openQuickQrCamera = () => {
    setActiveTab("scanner");
    setQuickScanTrigger(previous => previous + 1);
    window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <div className="min-h-dvh overflow-x-clip bg-[#111115] text-white">
      {/* Encabezado superior */}
      <header className="sticky top-0 z-30 border-b border-white/10 bg-[#141419]/95 backdrop-blur-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-2 px-3 py-2.5 sm:px-6 sm:py-3">
          <div className="flex min-w-0 items-center gap-2.5 sm:gap-3">
            <span className="grid size-8 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-urban-purple to-spray-orange sm:size-9">
              <Scissors className="size-4 -rotate-12 text-white" />
            </span>
            <div className="flex min-w-0 items-center gap-1.5 sm:gap-2">
              <span className="truncate font-anton text-lg tracking-wider uppercase sm:text-xl">Master Cuts</span>
              <span className="shrink-0 rounded-full border border-spray-orange/35 bg-spray-orange/15 px-1.5 py-0.5 text-[10px] font-bold tracking-wider text-spray-orange uppercase sm:px-2">
                Admin
              </span>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5 sm:gap-2.5">
            <button
              type="button"
              onClick={() => setActiveTab("calendar")}
              title={isLinked ? "Google Calendar conectado" : "Google Calendar sin vincular"}
              className={`inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 text-xs font-semibold transition-colors sm:h-9 sm:px-3 ${
                isLinked
                  ? "border-neon-green/30 bg-neon-green/10 text-neon-green"
                  : "border-white/15 bg-white/5 text-gray-300 hover:text-white"
              }`}
            >
              <span className={`size-2 shrink-0 rounded-full ${isLinked ? "bg-neon-green" : "bg-gray-500"}`} />
              <span className="sm:hidden">Google</span>
              <span className="hidden sm:inline">{isLinked ? "Google conectado" : "Google sin vincular"}</span>
            </button>

            <Link
              to="/"
              aria-label="Volver al sitio"
              className="inline-flex h-10 items-center gap-1.5 rounded-lg border border-white/10 bg-white/5 px-2.5 text-xs font-semibold text-gray-200 transition-colors hover:border-white/25 hover:text-white sm:h-9 sm:px-3"
            >
              <ArrowLeft className="size-3.5" />
              <span className="hidden min-[400px]:inline">Sitio</span>
            </Link>

            <button
              type="button"
              onClick={() => closeAdminSession()}
              aria-label="Cerrar sesión de administración"
              className="inline-flex h-10 cursor-pointer items-center gap-1.5 rounded-lg border border-red-500/25 bg-red-500/10 px-2.5 text-xs font-semibold text-red-300 transition-colors hover:bg-red-500/20 hover:text-white sm:h-9 sm:px-3"
            >
              <LogOut className="size-3.5" />
              <span className="hidden min-[400px]:inline">Salir</span>
            </button>
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl space-y-4 px-3 pt-4 pb-20 sm:space-y-6 sm:px-6 sm:pt-6">
        {/* Navegación por pestañas (grid 2x3 en móvil, fila en escritorio) */}
        <div
          role="tablist"
          aria-label="Secciones de administración"
          className="grid grid-cols-2 gap-2 border-b border-white/10 pb-3 sm:flex sm:flex-wrap"
        >
          {tabs.map(({ id, label, mobileLabel, icon: Icon, badge, highlight }, index) => {
            const isSelected = activeTab === id;
            const isFullWidthMobile = tabs.length % 2 === 1 && index === tabs.length - 1;
            return (
              <button
                key={id}
                type="button"
                role="tab"
                id={`tab-${id}`}
                aria-selected={isSelected}
                aria-controls={`panel-${id}`}
                onClick={() => setActiveTab(id)}
                className={`inline-flex min-h-11 cursor-pointer items-center justify-center gap-1.5 rounded-xl border px-3 text-xs font-bold transition-all sm:min-h-10 sm:justify-start sm:gap-2 sm:px-4 sm:text-sm ${
                  isFullWidthMobile ? "col-span-2 sm:col-span-1" : ""
                } ${
                  isSelected
                    ? "border-spray-orange/60 bg-gradient-to-r from-spray-orange/20 to-electric-blue/15 text-white shadow-sm"
                    : "border-white/10 bg-[#1c1c22] text-gray-400 hover:border-white/20 hover:text-white"
                }`}
              >
                <Icon className={`size-4 shrink-0 ${isSelected ? "text-spray-orange" : ""}`} />
                <span className="truncate sm:hidden">{mobileLabel}</span>
                <span className="hidden sm:inline">{label}</span>
                {typeof badge === "number" && (
                  <span
                    className={`shrink-0 rounded-full px-1.5 py-0.5 text-[11px] tabular-nums sm:px-2 sm:text-xs ${
                      highlight
                        ? "bg-neon-green/20 text-neon-green"
                        : isSelected
                          ? "bg-white/15 text-white"
                          : "bg-white/5 text-gray-400"
                    }`}
                  >
                    {badge}
                  </span>
                )}
              </button>
            );
          })}
        </div>

        {/* Contenido de la pestaña activa */}
        <div role="tabpanel" id={`panel-${activeTab}`} aria-labelledby={`tab-${activeTab}`}>
          {activeTab === "reservations" && (
            <ReservationsPanel
              selectedDate={selectedDate}
              dateMode={dateMode}
              reservations={dbReservations}
              isLoading={loadingDbReservations}
              isLinked={isLinked}
              isSyncingGoogle={isSyncingDbToGoogle}
              attendingId={attendingDbReservation}
              deletingId={deletingDbReservation}
              onSelectDate={date => setSelectedDate(date)}
              onSelectMode={mode => setDateMode(mode)}
              onRefresh={() => void loadDbReservations()}
              onSyncGoogle={() => void syncDbReservationsToGoogle()}
              onMarkAttended={reservation => void markDbReservationAttended(reservation)}
              onDelete={id => void deleteDbReservation(id)}
            />
          )}

          {activeTab === "customers" && adminSession && (
            <CustomersPanel
              adminSession={adminSession}
              customers={customers}
              isLoading={loadingCustomers}
              loadError={customersError}
              onRefresh={loadCustomers}
              onCustomersChange={setCustomers}
              onSessionExpired={handleSessionExpired}
            />
          )}

          {activeTab === "schedule" && adminSession && (
            <SchedulePanel adminSession={adminSession} onSessionExpired={handleSessionExpired} />
          )}

          {activeTab === "analytics" && adminSession && (
            <AnalyticsPanel
              adminSession={adminSession}
              customers={customers}
              onSessionExpired={handleSessionExpired}
              onRefreshCustomers={loadCustomers}
            />
          )}

          {activeTab === "scanner" && adminSession && (
            <WalletLookup
              adminSession={adminSession}
              onSessionExpired={handleSessionExpired}
              onWalletChanged={() => void loadCustomers()}
              autoStartTrigger={quickScanTrigger}
            />
          )}

          {activeTab === "calendar" && (
            <GoogleCalendarPanel
              isLoadingLink={isLoadingLink}
              isLinked={isLinked}
              selectedDate={selectedDate}
              appointments={todayAppointments}
              loadingAppointments={loadingAppointments}
              deletingAppointmentId={deletingAppointment}
              onSelectDate={date => {
                setSelectedDate(date);
                void loadGoogleAppointments(date);
              }}
              onLinkGoogle={() => void handleGoogleLogin()}
              onUnlinkGoogle={() => void handleUnlink()}
              onRefresh={() => void loadGoogleAppointments()}
              onDeleteAppointment={id => void deleteGoogleAppointment(id)}
            />
          )}
        </div>

        {/* Pie del panel con atajo rápido para instalar MC Admin en el teléfono */}
        <footer className="flex justify-center border-t border-white/10 pt-6 pb-4">
          <InstallAppButton target="admin" variant="subtle" label="Agregar MC Admin al teléfono" />
        </footer>
      </main>

      {/* Atajo flotante compacto de cámara rápida para escanear QR */}
      {activeTab !== "scanner" && (
        <button
          type="button"
          onClick={openQuickQrCamera}
          aria-label="Abrir cámara rápida para escanear código QR"
          className="fixed right-4 bottom-[max(1rem,env(safe-area-inset-bottom))] z-40 inline-flex h-11 cursor-pointer items-center gap-1.5 rounded-full bg-gradient-to-r from-urban-purple to-spray-orange px-4 text-xs font-bold text-white shadow-[0_12px_28px_-8px_rgba(255,158,53,0.6)] ring-1 ring-white/25 transition-all hover:scale-105 hover:brightness-110 active:scale-95 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-spray-orange sm:right-6 sm:bottom-5"
        >
          <Camera aria-hidden="true" className="size-4 shrink-0" />
          <span>Escanear QR</span>
        </button>
      )}
    </div>
  );
};
