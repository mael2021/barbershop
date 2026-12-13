import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CalendarCheck,
  CalendarClock,
  CalendarOff,
  Check,
  ChevronLeft,
  ChevronRight,
  Clock,
  Lock,
  RotateCcw,
  Save,
  Trash2,
} from "lucide-react";
import { toast } from "@pheralb/toast";
import { Button } from "@/components/ui/button";
import {
  getBaseSlotsForDate,
  getSpecialSchedule,
  isDefaultClosedDate,
  isSundayDate,
  toDateKey,
} from "@/consts/schedule";
import {
  isDateClosedWithOverrides,
  toOverridesMap,
  updateScheduleOverridesCache,
  type ScheduleOverride,
  type ScheduleOverridesMap,
} from "@/lib/scheduleOverrides";
import { supabase } from "@/supabase/client";
import { adminResponseStatus, formatLongDate, toLocalDateKey } from "./types";

const monthNames = [
  "Enero",
  "Febrero",
  "Marzo",
  "Abril",
  "Mayo",
  "Junio",
  "Julio",
  "Agosto",
  "Septiembre",
  "Octubre",
  "Noviembre",
  "Diciembre",
];
const dayNames = ["D", "L", "M", "X", "J", "V", "S"];

interface SchedulePanelProps {
  adminSession: string;
  onSessionExpired: () => void;
}

const getMonthGrid = (year: number, month: number): (Date | null)[] => {
  const firstDay = new Date(year, month, 1);
  const lastDay = new Date(year, month + 1, 0);
  const cells: (Date | null)[] = [];
  for (let i = 0; i < firstDay.getDay(); i++) cells.push(null);
  for (let day = 1; day <= lastDay.getDate(); day++) cells.push(new Date(year, month, day));
  return cells;
};

export const SchedulePanel = ({ adminSession, onSessionExpired }: SchedulePanelProps) => {
  const todayKey = useMemo(() => toLocalDateKey(new Date()), []);
  const [viewMonth, setViewMonth] = useState(() => {
    const now = new Date();
    return new Date(now.getFullYear(), now.getMonth(), 1);
  });
  const [selectedDate, setSelectedDate] = useState(todayKey);

  const [overridesList, setOverridesList] = useState<ScheduleOverride[]>([]);
  const [missingTable, setMissingTable] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [isResetting, setIsResetting] = useState(false);

  // Estado editable del día seleccionado
  const [draftClosed, setDraftClosed] = useState(false);
  const [draftBlockedTimes, setDraftBlockedTimes] = useState<string[]>([]);

  const overridesMap: ScheduleOverridesMap = useMemo(() => toOverridesMap(overridesList), [overridesList]);

  const loadSchedule = useCallback(async () => {
    setIsLoading(true);
    try {
      const { data, error } = await supabase.functions.invoke<{
        overrides: ScheduleOverride[];
        missingTable?: boolean;
      }>("admin-reservations", {
        body: { action: "list_schedule", token: adminSession },
      });
      if (adminResponseStatus(error) === 401) {
        onSessionExpired();
        return;
      }
      if (error || !data) throw error ?? new Error("Respuesta vacía");
      const list = Array.isArray(data.overrides) ? data.overrides : [];
      setOverridesList(list);
      setMissingTable(Boolean(data.missingTable));
      updateScheduleOverridesCache(list);
    } catch (error) {
      console.error("Error cargando horarios:", error);
      toast.error({ text: "No se pudieron cargar los horarios", description: "Inténtalo de nuevo." });
    } finally {
      setIsLoading(false);
    }
  }, [adminSession, onSessionExpired]);

  useEffect(() => {
    void loadSchedule();
  }, [loadSchedule]);

  // Sincroniza el editor cuando cambia el día seleccionado o la lista guardada
  useEffect(() => {
    const existing = overridesMap[selectedDate];
    if (existing) {
      setDraftClosed(existing.is_closed);
      setDraftBlockedTimes([...existing.blocked_times]);
    } else {
      setDraftClosed(isDefaultClosedDate(selectedDate));
      setDraftBlockedTimes([]);
    }
  }, [selectedDate, overridesMap]);

  const savedOverride = overridesMap[selectedDate];
  const baseSlots = useMemo(() => getBaseSlotsForDate(selectedDate, true), [selectedDate]);
  const specialSchedule = getSpecialSchedule(selectedDate);
  const isSunday = isSundayDate(selectedDate);

  const isDirty = useMemo(() => {
    const baselineClosed = savedOverride ? savedOverride.is_closed : isDefaultClosedDate(selectedDate);
    const baselineTimes = savedOverride ? savedOverride.blocked_times : [];

    if (draftClosed !== baselineClosed) return true;
    if (!draftClosed) {
      if (draftBlockedTimes.length !== baselineTimes.length) return true;
      const baseSet = new Set(baselineTimes);
      return draftBlockedTimes.some(time => !baseSet.has(time));
    }
    return false;
  }, [draftClosed, draftBlockedTimes, savedOverride, selectedDate]);

  const toggleSlot = (slot: string) => {
    setDraftBlockedTimes(previous =>
      previous.includes(slot) ? previous.filter(item => item !== slot) : [...previous, slot],
    );
  };

  const blockFromHour = (fromSlot: string) => {
    const startIndex = baseSlots.indexOf(fromSlot);
    if (startIndex === -1) return;
    setDraftClosed(false);
    setDraftBlockedTimes(previous => {
      const next = new Set(previous);
      for (const slot of baseSlots.slice(startIndex)) next.add(slot);
      return Array.from(next);
    });
  };

  const saveDay = async () => {
    if (isSaving) return;
    setIsSaving(true);
    try {
      const { data, error } = await supabase.functions.invoke<{ override: ScheduleOverride; error?: string }>(
        "admin-reservations",
        {
          body: {
            action: "save_schedule",
            token: adminSession,
            date: selectedDate,
            isClosed: draftClosed,
            blockedTimes: draftClosed ? [] : draftBlockedTimes,
          },
        },
      );
      if (adminResponseStatus(error) === 401) {
        onSessionExpired();
        return;
      }
      if (error || !data?.override) {
        const message =
          adminResponseStatus(error) === 503
            ? "Ejecuta primero el SQL 20261213120000_schedule_overrides.sql en Supabase."
            : "No se pudo guardar el horario. Inténtalo de nuevo.";
        toast.error({ text: "No se pudo guardar", description: message });
        return;
      }

      setOverridesList(previous => {
        const next = [...previous.filter(item => item.date !== data.override.date), data.override].sort((a, b) =>
          a.date.localeCompare(b.date),
        );
        updateScheduleOverridesCache(next);
        return next;
      });
      setMissingTable(false);

      toast.success({
        text: draftClosed ? "Día marcado como cerrado" : "Horario guardado",
        description: draftClosed
          ? `${formatLongDate(selectedDate)} quedó cerrado para nuevas citas.`
          : draftBlockedTimes.length > 0
            ? `${draftBlockedTimes.length} hora(s) bloqueada(s) el ${formatLongDate(selectedDate)}.`
            : `${formatLongDate(selectedDate)} quedó abierto en horario completo.`,
      });
    } catch (error) {
      console.error("Error guardando horario:", error);
      toast.error({ text: "Error al guardar", description: "Inténtalo de nuevo." });
    } finally {
      setIsSaving(false);
    }
  };

  const resetDay = async (dateToReset = selectedDate) => {
    if (isResetting) return;
    setIsResetting(true);
    try {
      const { error } = await supabase.functions.invoke<{ reset: boolean }>("admin-reservations", {
        body: { action: "reset_schedule", token: adminSession, date: dateToReset },
      });
      if (adminResponseStatus(error) === 401) {
        onSessionExpired();
        return;
      }
      if (error) throw error;

      setOverridesList(previous => {
        const next = previous.filter(item => item.date !== dateToReset);
        updateScheduleOverridesCache(next);
        return next;
      });
      toast.success({
        text: "Día restablecido",
        description: `${formatLongDate(dateToReset)} volvió al horario normal.`,
      });
    } catch (error) {
      console.error("Error restableciendo día:", error);
      toast.error({ text: "Error al restablecer", description: "Inténtalo de nuevo." });
    } finally {
      setIsResetting(false);
    }
  };

  const jumpToDate = (dateKey: string) => {
    setSelectedDate(dateKey);
    const [year, month] = dateKey.split("-").map(Number);
    setViewMonth(new Date(year, month - 1, 1));
  };

  const cells = useMemo(() => getMonthGrid(viewMonth.getFullYear(), viewMonth.getMonth()), [viewMonth]);
  const upcomingOverrides = useMemo(
    () => overridesList.filter(item => item.date >= todayKey),
    [overridesList, todayKey],
  );

  return (
    <div className="space-y-4">
      {missingTable && (
        <div
          role="alert"
          className="flex items-start gap-3 rounded-2xl border border-amber-400/35 bg-amber-500/10 p-4 text-xs leading-relaxed text-amber-100 sm:text-sm"
        >
          <AlertTriangle className="mt-0.5 size-5 shrink-0 text-amber-300" />
          <div>
            <p className="font-bold text-white">Falta crear la tabla de horarios en Supabase</p>
            <p className="mt-0.5 text-amber-200/90">
              Ejecuta <code className="rounded bg-black/35 px-1.5 py-0.5 font-mono">20261213120000_schedule_overrides.sql</code>{" "}
              en el SQL Editor de Supabase para guardar días cerrados y bloqueos de horas.
            </p>
          </div>
        </div>
      )}

      <div className="grid gap-4 lg:grid-cols-[minmax(0,22rem)_1fr]">
        {/* ======================== CALENDARIO MENSUAL ======================== */}
        <section
          aria-label="Calendario de días"
          className="rounded-2xl border border-white/10 bg-[#1c1c22] p-4 sm:p-5"
        >
          <div className="mb-4 flex items-center justify-between gap-2">
            <button
              type="button"
              aria-label="Mes anterior"
              onClick={() => setViewMonth(prev => new Date(prev.getFullYear(), prev.getMonth() - 1, 1))}
              className="grid size-9 cursor-pointer place-items-center rounded-xl border border-white/10 bg-[#121216] text-gray-300 transition-colors hover:border-spray-orange hover:text-white"
            >
              <ChevronLeft className="size-4" />
            </button>

            <div className="text-center">
              <h3 className="text-sm font-bold text-white sm:text-base">
                {monthNames[viewMonth.getMonth()]} {viewMonth.getFullYear()}
              </h3>
              <button
                type="button"
                onClick={() => jumpToDate(todayKey)}
                className="mt-0.5 cursor-pointer text-[11px] font-semibold text-spray-orange hover:underline"
              >
                Ir a hoy
              </button>
            </div>

            <button
              type="button"
              aria-label="Mes siguiente"
              onClick={() => setViewMonth(prev => new Date(prev.getFullYear(), prev.getMonth() + 1, 1))}
              className="grid size-9 cursor-pointer place-items-center rounded-xl border border-white/10 bg-[#121216] text-gray-300 transition-colors hover:border-spray-orange hover:text-white"
            >
              <ChevronRight className="size-4" />
            </button>
          </div>

          <div className="mb-2 grid grid-cols-7 gap-1 text-center">
            {dayNames.map((day, idx) => (
              <div
                key={day}
                className={`rounded-lg py-1 text-[11px] font-bold ${
                  idx === 0 ? "bg-red-500/10 text-red-300" : "bg-white/5 text-gray-400"
                }`}
              >
                {day}
              </div>
            ))}
          </div>

          <div className="grid grid-cols-7 gap-1">
            {cells.map((dateObj, idx) => {
              if (!dateObj) return <div key={`empty-${idx}`} className="aspect-square" />;

              const key = toDateKey(dateObj);
              const isPast = key < todayKey;
              const isToday = key === todayKey;
              const isSelected = key === selectedDate;
              const override = overridesMap[key];
              const isClosed = isDateClosedWithOverrides(key, overridesMap);
              const hasBlockedHours = Boolean(override && !override.is_closed && override.blocked_times.length > 0);
              const isCustomOpen = Boolean(override && !override.is_closed && isDefaultClosedDate(key));

              return (
                <button
                  key={key}
                  type="button"
                  disabled={isPast}
                  onClick={() => setSelectedDate(key)}
                  aria-label={`${formatLongDate(key)}${isClosed ? ", cerrado" : hasBlockedHours ? ", con horas bloqueadas" : ""}`}
                  aria-pressed={isSelected}
                  className={`relative flex aspect-square flex-col items-center justify-center rounded-xl border text-xs font-bold transition-all sm:text-sm ${
                    isPast
                      ? "cursor-not-allowed border-transparent text-gray-600 opacity-35"
                      : isSelected
                        ? "cursor-pointer border-spray-orange bg-gradient-to-br from-urban-purple to-spray-orange text-white shadow-md"
                        : isClosed
                          ? "cursor-pointer border-red-500/25 bg-red-500/12 text-red-200 hover:border-red-400/50"
                          : hasBlockedHours
                            ? "cursor-pointer border-amber-400/35 bg-amber-500/12 text-amber-100 hover:border-amber-300"
                            : isCustomOpen
                              ? "cursor-pointer border-emerald-400/35 bg-emerald-500/12 text-emerald-100 hover:border-emerald-300"
                              : "cursor-pointer border-white/8 bg-[#121216] text-gray-200 hover:border-white/25 hover:text-white"
                  } ${isToday && !isSelected ? "ring-1 ring-white/50" : ""}`}
                >
                  <span className="tabular-nums">{dateObj.getDate()}</span>
                  {!isPast && (isClosed || hasBlockedHours || isCustomOpen) && (
                    <span
                      aria-hidden="true"
                      className={`mt-0.5 size-1.5 rounded-full ${
                        isSelected
                          ? "bg-white"
                          : isClosed
                            ? "bg-red-400"
                            : hasBlockedHours
                              ? "bg-amber-400"
                              : "bg-emerald-400"
                      }`}
                    />
                  )}
                </button>
              );
            })}
          </div>

          {/* Leyenda */}
          <div className="mt-4 flex flex-wrap items-center justify-center gap-x-3.5 gap-y-1.5 border-t border-white/10 pt-3 text-[11px] text-gray-400">
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2 rounded-full bg-red-400" />
              Cerrado
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2 rounded-full bg-amber-400" />
              Horas bloqueadas
            </span>
            <span className="inline-flex items-center gap-1.5">
              <span className="size-2 rounded-full bg-emerald-400" />
              Abierto especial
            </span>
          </div>
        </section>

        {/* ======================== CONFIGURACIÓN DEL DÍA SELECCIONADO ======================== */}
        <section
          aria-label="Configurar día seleccionado"
          className="flex flex-col justify-between rounded-2xl border border-white/10 bg-[#1c1c22] p-4 sm:p-6"
        >
          <div className="space-y-5">
            {/* Encabezado del día */}
            <div className="flex flex-wrap items-start justify-between gap-2 border-b border-white/10 pb-4">
              <div>
                <p className="flex items-center gap-1.5 text-xs font-bold tracking-wider text-spray-orange uppercase">
                  <CalendarClock className="size-3.5" />
                  Configurar disponibilidad
                </p>
                <h3 className="mt-1 text-base font-bold text-white sm:text-lg">{formatLongDate(selectedDate)}</h3>
                {specialSchedule && (
                  <p className="mt-0.5 text-xs text-emerald-300">Horario especial base: {specialSchedule.hours}</p>
                )}
                {isSunday && !specialSchedule && !savedOverride && (
                  <p className="mt-0.5 text-xs text-gray-400">Los domingos están cerrados por defecto (puedes abrir este día si lo deseas).</p>
                )}
              </div>

              <span
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-bold ${
                  draftClosed
                    ? "border-red-500/35 bg-red-500/15 text-red-200"
                    : draftBlockedTimes.length > 0
                      ? "border-amber-400/35 bg-amber-500/15 text-amber-200"
                      : "border-emerald-400/35 bg-emerald-500/15 text-emerald-200"
                }`}
              >
                {draftClosed
                  ? "Día cerrado"
                  : draftBlockedTimes.length > 0
                    ? `Abierto · ${draftBlockedTimes.length} bloq.`
                    : "Abierto"}
              </span>
            </div>

            {/* Toggle Abierto / Cerrado */}
            <div className="space-y-2">
              <p className="text-xs font-bold tracking-wide text-gray-300 uppercase">¿Se abre este día?</p>
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setDraftClosed(false)}
                  className={`flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl border px-3 text-xs font-bold transition-all sm:text-sm ${
                    !draftClosed
                      ? "border-emerald-400/60 bg-emerald-500/15 text-white shadow-sm"
                      : "border-white/10 bg-[#121216] text-gray-400 hover:border-white/25 hover:text-white"
                  }`}
                >
                  <CalendarCheck className={`size-4 ${!draftClosed ? "text-emerald-400" : ""}`} />
                  Sí, abrir
                </button>
                <button
                  type="button"
                  onClick={() => setDraftClosed(true)}
                  className={`flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl border px-3 text-xs font-bold transition-all sm:text-sm ${
                    draftClosed
                      ? "border-red-400/60 bg-red-500/20 text-white shadow-sm"
                      : "border-white/10 bg-[#121216] text-gray-400 hover:border-white/25 hover:text-white"
                  }`}
                >
                  <CalendarOff className={`size-4 ${draftClosed ? "text-red-400" : ""}`} />
                  No abrir (cerrado)
                </button>
              </div>
            </div>

            {draftClosed ? (
              <div className="rounded-xl border border-red-500/25 bg-red-500/10 p-3.5 text-xs leading-relaxed text-red-100 sm:text-sm">
                <p className="font-semibold text-white">Todo el día quedará bloqueado</p>
                <p className="mt-1 text-red-200/90">
                  Los clientes verán este día deshabilitado en el calendario y aparecerá en el aviso de cierre temporal.
                </p>
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="flex items-center gap-1.5 text-xs font-bold tracking-wide text-gray-300 uppercase">
                      <Clock className="size-3.5 text-spray-orange" />
                      Bloquear horas específicas
                    </p>
                    <p className="mt-0.5 text-xs text-gray-400">
                      Toca las horas que quieras cerrar para que no puedan agendar.
                    </p>
                  </div>
                </div>

                {/* Atajos rápidos */}
                <div className="flex flex-wrap gap-1.5">
                  {baseSlots.includes("5:00 PM") && (
                    <button
                      type="button"
                      onClick={() => blockFromHour("5:00 PM")}
                      className="cursor-pointer rounded-lg border border-white/10 bg-[#121216] px-2.5 py-1.5 text-[11px] font-semibold text-gray-300 transition-colors hover:border-amber-400/50 hover:text-amber-200"
                    >
                      Cerrar desde 5:00 PM
                    </button>
                  )}
                  {baseSlots.includes("6:00 PM") && (
                    <button
                      type="button"
                      onClick={() => blockFromHour("6:00 PM")}
                      className="cursor-pointer rounded-lg border border-white/10 bg-[#121216] px-2.5 py-1.5 text-[11px] font-semibold text-gray-300 transition-colors hover:border-amber-400/50 hover:text-amber-200"
                    >
                      Cerrar desde 6:00 PM
                    </button>
                  )}
                  {draftBlockedTimes.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setDraftBlockedTimes([])}
                      className="cursor-pointer rounded-lg border border-emerald-400/30 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-200 transition-colors hover:bg-emerald-500/20"
                    >
                      Desbloquear todas
                    </button>
                  )}
                </div>

                {/* Grid de horas */}
                <div className="grid grid-cols-2 gap-2 min-[420px]:grid-cols-3 sm:grid-cols-4">
                  {baseSlots.map(slot => {
                    const isBlocked = draftBlockedTimes.includes(slot);
                    return (
                      <button
                        key={slot}
                        type="button"
                        aria-pressed={isBlocked}
                        onClick={() => toggleSlot(slot)}
                        className={`flex min-h-11 cursor-pointer items-center justify-between gap-1.5 rounded-xl border px-3 text-xs font-bold transition-all ${
                          isBlocked
                            ? "border-red-500/50 bg-red-500/18 text-red-200 hover:bg-red-500/25"
                            : "border-white/10 bg-[#121216] text-gray-100 hover:border-spray-orange/60 hover:text-white"
                        }`}
                      >
                        <span className={isBlocked ? "line-through opacity-85" : ""}>{slot}</span>
                        {isBlocked ? (
                          <Lock aria-hidden="true" className="size-3.5 shrink-0 text-red-300" />
                        ) : (
                          <Check aria-hidden="true" className="size-3.5 shrink-0 text-emerald-400/80" />
                        )}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Botones Guardar / Restablecer */}
          <div className="mt-6 flex flex-col gap-2 border-t border-white/10 pt-4 sm:flex-row sm:items-center sm:justify-between">
            <Button
              type="button"
              disabled={isSaving || isLoading}
              onClick={() => void saveDay()}
              className={`h-11 cursor-pointer font-bold text-white sm:px-6 ${
                isDirty
                  ? "bg-gradient-to-r from-urban-purple to-spray-orange hover:opacity-95"
                  : "bg-spray-orange/85 hover:bg-spray-orange"
              }`}
            >
              <Save className="mr-1.5 size-4" />
              {isSaving ? "Guardando…" : "Guardar cambios"}
            </Button>

            {savedOverride && (
              <Button
                type="button"
                variant="outline"
                disabled={isResetting || isSaving}
                onClick={() => void resetDay(selectedDate)}
                className="h-11 cursor-pointer border-white/15 bg-[#121216] text-gray-300 hover:border-white/30 hover:text-white"
              >
                <RotateCcw className="mr-1.5 size-4" />
                {isResetting ? "Restableciendo…" : "Restablecer día"}
              </Button>
            )}
          </div>
        </section>
      </div>

      {/* ======================== RESUMEN DE CAMBIOS PRÓXIMOS ======================== */}
      <section aria-label="Días personalizados próximos" className="rounded-2xl border border-white/10 bg-[#1c1c22] p-4 sm:p-5">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h3 className="text-sm font-bold text-white sm:text-base">Días modificados próximos</h3>
          <span className="rounded-full bg-white/8 px-2.5 py-0.5 text-xs font-semibold text-gray-300 tabular-nums">
            {upcomingOverrides.length}
          </span>
        </div>

        {isLoading ? (
          <p className="text-xs text-gray-400">Cargando configuración…</p>
        ) : upcomingOverrides.length === 0 ? (
          <p className="text-xs text-gray-400 sm:text-sm">
            No tienes días cerrados ni horas bloqueadas personalizadas. Selecciona cualquier fecha en el calendario de arriba.
          </p>
        ) : (
          <ul className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
            {upcomingOverrides.map(item => (
              <li
                key={item.date}
                className="flex items-center justify-between gap-2 rounded-xl border border-white/10 bg-[#121216] p-3"
              >
                <button
                  type="button"
                  onClick={() => jumpToDate(item.date)}
                  className="min-w-0 flex-1 cursor-pointer text-left"
                >
                  <p className="truncate text-xs font-bold text-white sm:text-sm">{formatLongDate(item.date)}</p>
                  <p
                    className={`mt-0.5 truncate text-xs font-medium ${
                      item.is_closed
                        ? "text-red-300"
                        : item.blocked_times.length > 0
                          ? "text-amber-300"
                          : "text-emerald-300"
                    }`}
                  >
                    {item.is_closed
                      ? "Cerrado todo el día"
                      : item.blocked_times.length > 0
                        ? `Bloqueadas: ${item.blocked_times.join(", ")}`
                        : "Abierto (horario completo)"}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => void resetDay(item.date)}
                  aria-label={`Restablecer ${item.date}`}
                  title="Volver a horario normal"
                  className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-lg border border-white/10 text-gray-400 transition-colors hover:border-red-400/40 hover:bg-red-500/15 hover:text-red-300"
                >
                  <Trash2 className="size-3.5" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
};
