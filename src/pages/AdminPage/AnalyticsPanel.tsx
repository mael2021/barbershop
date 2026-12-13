import { useCallback, useEffect, useMemo, useState } from "react";
import {
  BarChart3,
  Calendar,
  Clock,
  Crown,
  DollarSign,
  Gift,
  RefreshCw,
  Scissors,
  TrendingUp,
  Users,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { services as catalogServices } from "@/consts/services";
import { stampGoal } from "@/lib/visitCard";
import { supabase } from "@/supabase/client";
import { adminResponseStatus, shiftDateKey, timeToMinutes, toLocalDateKey, type CustomerRecord } from "./types";

type AnalyticsPeriod = "30d" | "month" | "all";

type AnalyticsReservation = {
  id: string | number;
  date: string;
  time: string;
  services?: string[];
  status?: string;
  user_id?: string | null;
  attended_at?: string | null;
};

interface AnalyticsPanelProps {
  adminSession: string;
  customers: CustomerRecord[];
  onSessionExpired: () => void;
  onRefreshCustomers: () => Promise<void>;
}

const priceByService = new Map<string, number>(
  catalogServices.map(service => [service.name, typeof service.price === "number" ? service.price : 0]),
);

const currencyFormatter = new Intl.NumberFormat("es-MX", {
  style: "currency",
  currency: "MXN",
  maximumFractionDigits: 0,
});

const shortDayFormatter = new Intl.DateTimeFormat("es-MX", { day: "numeric", month: "short" });

const reservationRevenue = (reservation: AnalyticsReservation) =>
  (reservation.services ?? []).reduce((sum, name) => sum + (priceByService.get(name) ?? 0), 0);

export const AnalyticsPanel = ({
  adminSession,
  customers,
  onSessionExpired,
  onRefreshCustomers,
}: AnalyticsPanelProps) => {
  const [period, setPeriod] = useState<AnalyticsPeriod>("30d");
  const [reservations, setReservations] = useState<AnalyticsReservation[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  const loadAnalytics = useCallback(async () => {
    setIsLoading(true);
    setLoadError("");
    try {
      const { data, error } = await supabase.functions.invoke<{ reservations: AnalyticsReservation[] }>(
        "admin-reservations",
        { body: { action: "analytics", token: adminSession } },
      );
      if (adminResponseStatus(error) === 401) {
        onSessionExpired();
        return;
      }
      if (error || !data) throw error ?? new Error("Respuesta vacía");
      setReservations(Array.isArray(data.reservations) ? data.reservations : []);
    } catch (error) {
      console.error("Error cargando analíticas:", error);
      setLoadError("No se pudieron cargar las analíticas. Inténtalo de nuevo.");
    } finally {
      setIsLoading(false);
    }
  }, [adminSession, onSessionExpired]);

  useEffect(() => {
    void loadAnalytics();
  }, [loadAnalytics]);

  const todayKey = useMemo(() => toLocalDateKey(new Date()), []);
  const monthStartKey = useMemo(() => `${todayKey.slice(0, 7)}-01`, [todayKey]);
  const last30StartKey = useMemo(() => shiftDateKey(todayKey, -29), [todayKey]);

  const filteredReservations = useMemo(() => {
    if (period === "all") return reservations;
    const minDate = period === "month" ? monthStartKey : last30StartKey;
    return reservations.filter(item => item.date >= minDate);
  }, [reservations, period, monthStartKey, last30StartKey]);

  const metrics = useMemo(() => {
    const totalReservations = filteredReservations.length;
    const attendedCount = filteredReservations.filter(item => Boolean(item.attended_at)).length;
    const withAccountCount = filteredReservations.filter(item => Boolean(item.user_id)).length;
    const guestCount = totalReservations - withAccountCount;

    let estimatedRevenue = 0;
    const serviceCounts = new Map<string, { count: number; revenue: number }>();
    const hourCounts = new Map<string, number>();

    for (const item of filteredReservations) {
      estimatedRevenue += reservationRevenue(item);
      for (const serviceName of item.services ?? []) {
        const entry = serviceCounts.get(serviceName) ?? { count: 0, revenue: 0 };
        entry.count += 1;
        entry.revenue += priceByService.get(serviceName) ?? 0;
        serviceCounts.set(serviceName, entry);
      }
      if (item.time) {
        hourCounts.set(item.time, (hourCounts.get(item.time) ?? 0) + 1);
      }
    }

    const topServices = Array.from(serviceCounts.entries())
      .map(([name, stats]) => ({ name, ...stats }))
      .sort((a, b) => b.count - a.count || b.revenue - a.revenue)
      .slice(0, 6);

    const peakHours = Array.from(hourCounts.entries())
      .map(([time, count]) => ({ time, count }))
      .sort((a, b) => b.count - a.count || timeToMinutes(a.time) - timeToMinutes(b.time))
      .slice(0, 6);

    const avgTicket = totalReservations > 0 ? Math.round(estimatedRevenue / totalReservations) : 0;

    // Serie de los últimos 14 días (hasta hoy + próximos días si hay citas futuras, o 14 días centrados en actividad)
    const dayCounts = new Map<string, number>();
    for (const item of reservations) {
      dayCounts.set(item.date, (dayCounts.get(item.date) ?? 0) + 1);
    }
    const last14Days = Array.from({ length: 14 }, (_, idx) => {
      const date = shiftDateKey(todayKey, idx - 13);
      return {
        date,
        label: shortDayFormatter.format(new Date(`${date}T00:00:00`)).replace(".", ""),
        count: dayCounts.get(date) ?? 0,
        isToday: date === todayKey,
      };
    });
    const maxDayCount = Math.max(...last14Days.map(day => day.count), 1);

    // Métricas globales de clientes, sellos y premios
    const totalVisits = customers.reduce((sum, c) => sum + c.visits_count, 0);
    const totalRedemptions = customers.reduce((sum, c) => sum + c.redemptions_count, 0);
    const readyForGift = customers.filter(c => c.balance >= stampGoal).length;
    const almostReady = customers.filter(c => c.balance >= stampGoal - 2 && c.balance < stampGoal).length;
    const totalReferralStamps = customers.reduce((sum, c) => sum + c.referral_stamps, 0);

    const rewardBreakdown = new Map<string, number>();
    for (const customer of customers) {
      for (const reward of customer.rewards_history) {
        rewardBreakdown.set(reward.reward, (rewardBreakdown.get(reward.reward) ?? 0) + 1);
      }
    }

    const topCustomers = [...customers]
      .sort((a, b) => b.visits_count - a.visits_count || b.balance - a.balance)
      .slice(0, 5);

    return {
      totalReservations,
      attendedCount,
      withAccountCount,
      guestCount,
      estimatedRevenue,
      avgTicket,
      topServices,
      peakHours,
      last14Days,
      maxDayCount,
      totalVisits,
      totalRedemptions,
      readyForGift,
      almostReady,
      totalReferralStamps,
      ceraCount: rewardBreakdown.get("Cera") ?? 0,
      freeCutCount: rewardBreakdown.get("Corte gratis") ?? 0,
      topCustomers,
    };
  }, [filteredReservations, reservations, customers, todayKey]);

  const handleRefreshAll = () => {
    void loadAnalytics();
    void onRefreshCustomers();
  };

  return (
    <div className="space-y-4">
      {/* Barra superior: título + filtro de periodo */}
      <div className="flex flex-col gap-3 rounded-2xl border border-white/10 bg-[#1c1c22] p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="flex items-center gap-2 text-base font-bold text-white sm:text-lg">
            <BarChart3 className="size-5 text-spray-orange" />
            Analíticas de Master Cuts
          </h2>
          <p className="mt-0.5 text-xs text-gray-400">
            Resumen de citas, ingresos estimados, servicios más pedidos y fidelidad.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="grid flex-1 grid-cols-3 gap-1 rounded-xl bg-[#121216] p-1 sm:flex-none">
            {[
              { id: "30d" as const, label: "30 días" },
              { id: "month" as const, label: "Este mes" },
              { id: "all" as const, label: "Todo" },
            ].map(option => (
              <button
                key={option.id}
                type="button"
                onClick={() => setPeriod(option.id)}
                className={`min-h-9 cursor-pointer rounded-lg px-3 text-xs font-bold transition-colors ${
                  period === option.id
                    ? "bg-spray-orange text-[#16130f]"
                    : "text-gray-400 hover:text-white"
                }`}
              >
                {option.label}
              </button>
            ))}
          </div>

          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={isLoading}
            onClick={handleRefreshAll}
            className="h-10 cursor-pointer border-white/15 bg-[#121216] text-gray-200 hover:border-spray-orange hover:text-white"
          >
            <RefreshCw className={`size-4 ${isLoading ? "animate-spin" : ""}`} />
            <span className="ml-1.5 hidden sm:inline">Actualizar</span>
          </Button>
        </div>
      </div>

      {loadError && (
        <p role="alert" className="rounded-xl border border-red-500/35 bg-red-500/10 p-3 text-sm text-red-200">
          {loadError}
        </p>
      )}

      {/* 4 KPIs principales */}
      <section aria-label="Indicadores clave" className="grid grid-cols-2 gap-2.5 sm:gap-3 lg:grid-cols-4">
        <div className="rounded-2xl border border-white/10 bg-[#1c1c22] p-3.5 sm:p-4">
          <div className="flex items-center justify-between gap-1 text-[11px] font-semibold text-gray-400 sm:text-xs">
            <span className="truncate">Citas</span>
            <Calendar className="size-4 shrink-0 text-electric-blue" />
          </div>
          <p className="mt-1.5 text-xl font-bold text-white tabular-nums sm:mt-2 sm:text-2xl">
            {metrics.totalReservations}
          </p>
          <p className="mt-0.5 truncate text-[11px] text-gray-400 sm:text-xs">
            {metrics.attendedCount} atendidas · {metrics.totalReservations - metrics.attendedCount} pend.
          </p>
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#1c1c22] p-3.5 sm:p-4">
          <div className="flex items-center justify-between gap-1 text-[11px] font-semibold text-gray-400 sm:text-xs">
            <span className="truncate">Ingresos est.</span>
            <DollarSign className="size-4 shrink-0 text-emerald-400" />
          </div>
          <p className="mt-1.5 text-xl font-bold text-emerald-300 tabular-nums sm:mt-2 sm:text-2xl">
            {currencyFormatter.format(metrics.estimatedRevenue)}
          </p>
          <p className="mt-0.5 truncate text-[11px] text-gray-400 sm:text-xs">
            Ticket prom.: {currencyFormatter.format(metrics.avgTicket)}
          </p>
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#1c1c22] p-3.5 sm:p-4">
          <div className="flex items-center justify-between gap-1 text-[11px] font-semibold text-gray-400 sm:text-xs">
            <span className="truncate">Clientes</span>
            <Users className="size-4 shrink-0 text-spray-orange" />
          </div>
          <p className="mt-1.5 text-xl font-bold text-white tabular-nums sm:mt-2 sm:text-2xl">{customers.length}</p>
          <p className="mt-0.5 truncate text-[11px] text-gray-400 sm:text-xs">
            {metrics.totalVisits} visitas selladas
          </p>
        </div>

        <div className="rounded-2xl border border-white/10 bg-[#1c1c22] p-3.5 sm:p-4">
          <div className="flex items-center justify-between gap-1 text-[11px] font-semibold text-gray-400 sm:text-xs">
            <span className="truncate">Regalos</span>
            <Gift className="size-4 shrink-0 text-neon-green" />
          </div>
          <p className="mt-1.5 text-xl font-bold text-white tabular-nums sm:mt-2 sm:text-2xl">
            {metrics.totalRedemptions}
          </p>
          <p className="mt-0.5 truncate text-[11px] text-neon-green sm:text-xs">
            {metrics.readyForGift > 0
              ? `${metrics.readyForGift} listo(s) para canje`
              : metrics.almostReady > 0
                ? `${metrics.almostReady} cerca (8–9 sellos)`
                : "Cera o corte gratis"}
          </p>
        </div>
      </section>

      {/* Gráfica de actividad de los últimos 14 días */}
      <section aria-label="Citas de los últimos 14 días" className="rounded-2xl border border-white/10 bg-[#1c1c22] p-4 sm:p-5">
        <div className="mb-4 flex items-center justify-between gap-2">
          <h3 className="flex items-center gap-2 text-sm font-bold text-white sm:text-base">
            <TrendingUp className="size-4 text-spray-orange" />
            Actividad de citas (últimos 14 días)
          </h3>
          <span className="text-xs text-gray-400">
            {metrics.last14Days.reduce((sum, day) => sum + day.count, 0)} citas
          </span>
        </div>

        <div className="overflow-x-auto pb-1">
          <div className="grid min-w-[26rem] grid-cols-14 items-end gap-1.5 sm:gap-2">
            {metrics.last14Days.map(day => {
              const heightPct = day.count > 0 ? Math.max(Math.round((day.count / metrics.maxDayCount) * 100), 14) : 6;
              return (
                <div key={day.date} className="flex flex-col items-center gap-1.5">
                  <span className="text-[10px] font-bold text-gray-300 tabular-nums">
                    {day.count > 0 ? day.count : ""}
                  </span>
                  <div className="flex h-24 w-full items-end rounded-lg bg-[#121216] p-1">
                    <div
                      style={{ height: `${heightPct}%` }}
                      className={`w-full rounded-md transition-all ${
                        day.count === 0
                          ? "bg-white/8"
                          : day.isToday
                            ? "bg-gradient-to-t from-urban-purple to-spray-orange"
                            : "bg-spray-orange/80"
                      }`}
                    />
                  </div>
                  <span
                    className={`text-[10px] leading-none whitespace-nowrap ${
                      day.isToday ? "font-bold text-spray-orange" : "text-gray-500"
                    }`}
                  >
                    {day.isToday ? "Hoy" : day.label.split(" ")[0]}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Servicios más pedidos + Horarios pico */}
      <div className="grid gap-4 lg:grid-cols-2">
        <section aria-label="Servicios más pedidos" className="rounded-2xl border border-white/10 bg-[#1c1c22] p-4 sm:p-5">
          <h3 className="mb-4 flex items-center gap-2 text-sm font-bold text-white sm:text-base">
            <Scissors className="size-4 text-spray-orange" />
            Servicios más pedidos
          </h3>
          {metrics.topServices.length === 0 ? (
            <p className="text-xs text-gray-400">Aún no hay citas en este periodo.</p>
          ) : (
            <ul className="space-y-3">
              {metrics.topServices.map(service => {
                const pct = Math.max(Math.round((service.count / metrics.topServices[0].count) * 100), 8);
                return (
                  <li key={service.name} className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs sm:text-sm">
                      <span className="truncate font-semibold text-white">{service.name}</span>
                      <span className="shrink-0 text-gray-300 tabular-nums">
                        <strong className="text-white">{service.count}</strong> ·{" "}
                        <span className="text-spray-orange">{currencyFormatter.format(service.revenue)}</span>
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-[#121216]">
                      <div
                        style={{ width: `${pct}%` }}
                        className="h-full rounded-full bg-gradient-to-r from-urban-purple to-spray-orange"
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>

        <section aria-label="Horarios más reservados" className="rounded-2xl border border-white/10 bg-[#1c1c22] p-4 sm:p-5">
          <h3 className="mb-4 flex items-center gap-2 text-sm font-bold text-white sm:text-base">
            <Clock className="size-4 text-electric-blue" />
            Horarios más solicitados
          </h3>
          {metrics.peakHours.length === 0 ? (
            <p className="text-xs text-gray-400">Aún no hay citas en este periodo.</p>
          ) : (
            <ul className="space-y-3">
              {metrics.peakHours.map(slot => {
                const pct = Math.max(Math.round((slot.count / metrics.peakHours[0].count) * 100), 10);
                return (
                  <li key={slot.time} className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-xs sm:text-sm">
                      <span className="font-mono font-bold text-white">{slot.time}</span>
                      <span className="text-gray-300 tabular-nums">
                        <strong className="text-white">{slot.count}</strong>{" "}
                        {slot.count === 1 ? "cita" : "citas"}
                      </span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-[#121216]">
                      <div
                        style={{ width: `${pct}%` }}
                        className="h-full rounded-full bg-gradient-to-r from-electric-blue to-urban-purple"
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      {/* Top clientes + Desglose de fidelidad */}
      <div className="grid gap-4 lg:grid-cols-2">
        <section aria-label="Clientes más frecuentes" className="rounded-2xl border border-white/10 bg-[#1c1c22] p-4 sm:p-5">
          <h3 className="mb-4 flex items-center gap-2 text-sm font-bold text-white sm:text-base">
            <Crown className="size-4 text-[#ecc978]" />
            Clientes más frecuentes
          </h3>
          {metrics.topCustomers.length === 0 ? (
            <p className="text-xs text-gray-400">Aún no hay clientes registrados.</p>
          ) : (
            <ul className="divide-y divide-white/8">
              {metrics.topCustomers.map((customer, index) => (
                <li key={customer.id} className="flex items-center justify-between gap-3 py-2.5 first:pt-0 last:pb-0">
                  <div className="flex min-w-0 items-center gap-2.5">
                    <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-[#121216] text-xs font-bold text-spray-orange tabular-nums">
                      #{index + 1}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-xs font-bold text-white sm:text-sm">
                        {customer.full_name || customer.email}
                      </p>
                      <p className="font-mono text-[11px] text-gray-400">{customer.card_code}</p>
                    </div>
                  </div>
                  <div className="shrink-0 text-right">
                    <p className="text-xs font-bold text-white tabular-nums">
                      {customer.visits_count} {customer.visits_count === 1 ? "visita" : "visitas"}
                    </p>
                    <p className="text-[11px] text-gray-400 tabular-nums">
                      {customer.balance}/{stampGoal} sellos · {customer.redemptions_count} reg.
                    </p>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section aria-label="Resumen de fidelidad y cuentas" className="rounded-2xl border border-white/10 bg-[#1c1c22] p-4 sm:p-5">
          <h3 className="mb-4 flex items-center gap-2 text-sm font-bold text-white sm:text-base">
            <Gift className="size-4 text-neon-green" />
            Fidelidad y premios
          </h3>
          <div className="grid grid-cols-2 gap-2.5">
            <div className="rounded-xl border border-white/8 bg-[#121216] p-3">
              <p className="text-[11px] text-gray-400">Cera canjeada</p>
              <p className="mt-1 text-lg font-bold text-white tabular-nums">{metrics.ceraCount}</p>
            </div>
            <div className="rounded-xl border border-white/8 bg-[#121216] p-3">
              <p className="text-[11px] text-gray-400">Cortes gratis</p>
              <p className="mt-1 text-lg font-bold text-white tabular-nums">{metrics.freeCutCount}</p>
            </div>
            <div className="rounded-xl border border-white/8 bg-[#121216] p-3">
              <p className="text-[11px] text-gray-400">Citas con cuenta</p>
              <p className="mt-1 text-lg font-bold text-emerald-300 tabular-nums">{metrics.withAccountCount}</p>
              <p className="text-[11px] text-gray-500">{metrics.guestCount} como invitado</p>
            </div>
            <div className="rounded-xl border border-white/8 bg-[#121216] p-3">
              <p className="text-[11px] text-gray-400">Sellos por referidos</p>
              <p className="mt-1 text-lg font-bold text-spray-orange tabular-nums">+{metrics.totalReferralStamps}</p>
              <p className="text-[11px] text-gray-500">{metrics.readyForGift} con premio listo</p>
            </div>
          </div>
        </section>
      </div>
    </div>
  );
};
