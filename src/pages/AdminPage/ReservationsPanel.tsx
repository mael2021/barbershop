import { useMemo, useState } from "react";
import {
  Calendar,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Mail,
  Phone,
  RefreshCw,
  Trash2,
  User,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  formatLongDate,
  shiftDateKey,
  sortReservations,
  toLocalDateKey,
  type DateFilterMode,
  type DbReservation,
} from "./types";

type StatusFilter = "all" | "pending" | "attended";

interface ReservationsPanelProps {
  selectedDate: string;
  dateMode: DateFilterMode;
  reservations: DbReservation[];
  isLoading: boolean;
  isLinked: boolean;
  isSyncingGoogle: boolean;
  attendingId: string | number | null;
  deletingId: string | number | null;
  onSelectDate: (date: string) => void;
  onSelectMode: (mode: DateFilterMode) => void;
  onRefresh: () => void;
  onSyncGoogle: () => void;
  onMarkAttended: (reservation: DbReservation) => void;
  onDelete: (reservationId: string | number) => void;
}

export const ReservationsPanel = ({
  selectedDate,
  dateMode,
  reservations,
  isLoading,
  isLinked,
  isSyncingGoogle,
  attendingId,
  deletingId,
  onSelectDate,
  onSelectMode,
  onRefresh,
  onSyncGoogle,
  onMarkAttended,
  onDelete,
}: ReservationsPanelProps) => {
  const [statusFilter, setStatusFilter] = useState<StatusFilter>("all");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | number | null>(null);

  const todayKey = toLocalDateKey(new Date());
  const yesterdayKey = shiftDateKey(todayKey, -1);
  const tomorrowKey = shiftDateKey(todayKey, 1);

  const ordered = useMemo(() => sortReservations(reservations), [reservations]);

  const filtered = useMemo(
    () =>
      ordered.filter(item => {
        if (statusFilter === "pending") return !item.attended_at;
        if (statusFilter === "attended") return Boolean(item.attended_at);
        return true;
      }),
    [ordered, statusFilter],
  );

  // Agrupado por fecha (útil en modo "Próximas", y en modo día siempre es 1 grupo).
  const groupedByDate = useMemo(() => {
    const map = new Map<string, DbReservation[]>();
    for (const item of filtered) {
      const list = map.get(item.date);
      if (list) list.push(item);
      else map.set(item.date, [item]);
    }
    return Array.from(map.entries());
  }, [filtered]);

  const pendingCount = ordered.filter(r => !r.attended_at).length;
  const attendedCount = ordered.filter(r => Boolean(r.attended_at)).length;

  return (
    <div className="space-y-4">
      {/* Barra unificada de filtro de fechas */}
      <div className="rounded-2xl border border-white/10 bg-[#1c1c22] p-3.5 sm:p-4">
        <div className="flex flex-col gap-3 lg:flex-row lg:items-center lg:justify-between">
          {/* Accesos rápidos de fecha */}
          <div className="grid grid-cols-4 gap-1.5 sm:flex sm:flex-wrap sm:items-center">
            {(
              [
                { label: "Ayer", active: dateMode === "day" && selectedDate === yesterdayKey, onClick: () => { onSelectMode("day"); onSelectDate(yesterdayKey); } },
                { label: "Hoy", active: dateMode === "day" && selectedDate === todayKey, onClick: () => { onSelectMode("day"); onSelectDate(todayKey); } },
                { label: "Mañana", active: dateMode === "day" && selectedDate === tomorrowKey, onClick: () => { onSelectMode("day"); onSelectDate(tomorrowKey); } },
                { label: "Próximas", active: dateMode === "upcoming", onClick: () => onSelectMode("upcoming") },
              ] as const
            ).map(preset => (
              <button
                key={preset.label}
                type="button"
                onClick={preset.onClick}
                aria-pressed={preset.active}
                className={`min-h-10 cursor-pointer rounded-lg border px-2 text-xs font-bold transition-colors sm:min-h-9 sm:px-3 ${
                  preset.active
                    ? "border-spray-orange bg-spray-orange text-[#141418]"
                    : "border-white/10 bg-[#121216] text-gray-300 hover:border-white/25 hover:text-white"
                }`}
              >
                {preset.label}
              </button>
            ))}
          </div>

          {/* Navegación día anterior / selector de fecha / día siguiente */}
          <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
            <div className="flex w-full items-center gap-1 rounded-lg border border-white/10 bg-[#121216] p-1 sm:w-auto">
              <button
                type="button"
                aria-label="Día anterior"
                onClick={() => {
                  onSelectMode("day");
                  onSelectDate(shiftDateKey(selectedDate, -1));
                }}
                className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-md text-gray-300 transition-colors hover:bg-white/10 hover:text-white sm:size-8"
              >
                <ChevronLeft className="size-4" />
              </button>
              <label className="sr-only" htmlFor="admin-date-filter">Elegir fecha</label>
              <input
                id="admin-date-filter"
                type="date"
                value={selectedDate}
                onChange={event => {
                  if (!event.target.value) return;
                  onSelectMode("day");
                  onSelectDate(event.target.value);
                }}
                className="h-9 min-w-0 flex-1 cursor-pointer bg-transparent px-2 text-center text-base font-semibold text-white [color-scheme:dark] focus:outline-none sm:h-8 sm:flex-none sm:text-left sm:text-sm"
              />
              <button
                type="button"
                aria-label="Día siguiente"
                onClick={() => {
                  onSelectMode("day");
                  onSelectDate(shiftDateKey(selectedDate, 1));
                }}
                className="grid size-9 shrink-0 cursor-pointer place-items-center rounded-md text-gray-300 transition-colors hover:bg-white/10 hover:text-white sm:size-8"
              >
                <ChevronRight className="size-4" />
              </button>
            </div>

            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={onRefresh}
                disabled={isLoading}
                aria-label="Actualizar citas"
                className="h-10 shrink-0 cursor-pointer border-white/10 bg-[#121216] px-3 text-gray-200 hover:border-electric-blue hover:bg-[#19191f] hover:text-electric-blue"
              >
                <RefreshCw className={`size-4 ${isLoading ? "animate-spin" : ""}`} />
                <span className="ml-1.5 text-xs sm:hidden">Actualizar</span>
              </Button>

              {dateMode === "day" && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={onSyncGoogle}
                  disabled={isSyncingGoogle || !isLinked}
                  title={isLinked ? "Sincronizar citas del día a Google Calendar" : "Vincula Google Calendar en la pestaña Google Calendar"}
                  className="h-10 flex-1 cursor-pointer border-white/10 bg-[#121216] text-xs font-semibold text-gray-200 hover:border-neon-green hover:bg-[#19191f] hover:text-neon-green disabled:opacity-40 sm:flex-none"
                >
                  {isSyncingGoogle ? <RefreshCw className="mr-1.5 size-3.5 animate-spin" /> : null}
                  Sincronizar Google
                </Button>
              )}
            </div>
          </div>
        </div>

        {/* Subtítulo legible de fecha + filtro de estado */}
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3">
          <p className="flex items-center gap-2 text-sm font-semibold text-white">
            <Calendar aria-hidden="true" className="size-4 text-electric-blue" />
            {dateMode === "upcoming" ? "Todas las citas próximas (en orden cronológico)" : formatLongDate(selectedDate)}
          </p>

          <div className="flex flex-wrap gap-1.5">
            {(
              [
                ["all", `Todas (${ordered.length})`],
                ["pending", `Pendientes (${pendingCount})`],
                ["attended", `Atendidas (${attendedCount})`],
              ] as const
            ).map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() => setStatusFilter(value)}
                aria-pressed={statusFilter === value}
                className={`cursor-pointer rounded-full border px-2.5 py-1 text-xs font-semibold transition-colors ${
                  statusFilter === value
                    ? "border-electric-blue/60 bg-electric-blue/15 text-electric-blue"
                    : "border-white/10 bg-[#121216] text-gray-400 hover:text-white"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
      </div>

      {/* Lista ordenada cronológicamente */}
      {isLoading && reservations.length === 0 ? (
        <div className="rounded-2xl border border-white/10 bg-[#1c1c22] py-12 text-center text-sm text-gray-400">
          Cargando citas…
        </div>
      ) : groupedByDate.length === 0 ? (
        <div className="rounded-2xl border border-white/10 bg-[#1c1c22] py-12 text-center text-gray-400">
          <Calendar className="mx-auto mb-3 size-10 opacity-40" />
          <p className="text-sm font-medium text-gray-300">
            No hay citas {statusFilter === "pending" ? "pendientes" : statusFilter === "attended" ? "atendidas" : ""} para mostrar
          </p>
        </div>
      ) : (
        <div className="space-y-5">
          {groupedByDate.map(([dateKey, items]) => (
            <section key={dateKey} className="space-y-2.5">
              {dateMode === "upcoming" && (
                <h3 className="flex items-center gap-2 px-1 text-xs font-bold tracking-wider text-spray-orange uppercase">
                  <span>{formatLongDate(dateKey)}</span>
                  <span className="rounded-full bg-white/10 px-2 py-0.5 text-[11px] text-gray-300">
                    {items.length}
                  </span>
                </h3>
              )}

              <div className="grid gap-2.5">
                {items.map(reservation => {
                  const services = Array.isArray(reservation.services) ? reservation.services : [];
                  const isAttended = Boolean(reservation.attended_at);
                  const isMutating = attendingId !== null || deletingId !== null;
                  const isConfirmingDelete = confirmDeleteId === reservation.id;

                  return (
                    <article
                      key={reservation.id}
                      className={`flex flex-col gap-3 rounded-2xl border p-3.5 transition-colors sm:flex-row sm:items-center sm:justify-between sm:p-4 ${
                        isAttended
                          ? "border-neon-green/25 bg-[#19211b]"
                          : "border-white/10 bg-[#1c1c22] hover:border-white/20"
                      }`}
                    >
                      <div className="flex min-w-0 items-start gap-3">
                        {/* Hora destacada */}
                        <div className="flex shrink-0 flex-col items-center justify-center rounded-xl border border-white/10 bg-[#121216] px-2.5 py-1.5 text-center sm:px-3 sm:py-2">
                          <Clock aria-hidden="true" className="mb-0.5 size-3.5 text-electric-blue" />
                          <span className="text-xs font-bold whitespace-nowrap text-white tabular-nums sm:text-sm">
                            {reservation.time}
                          </span>
                        </div>

                        <div className="min-w-0 flex-1 space-y-1.5">
                          <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                            <span className="inline-flex min-w-0 items-center gap-1.5 text-sm font-bold text-white sm:text-base">
                              <User aria-hidden="true" className="size-4 shrink-0 text-gray-400" />
                              <span className="break-words">{reservation.customer_name}</span>
                            </span>

                            {isAttended ? (
                              <span className="inline-flex items-center gap-1 rounded-full bg-neon-green/15 px-2.5 py-0.5 text-[11px] font-bold text-neon-green">
                                <CheckCircle2 aria-hidden="true" className="size-3" />
                                Atendida
                              </span>
                            ) : (
                              <span className="rounded-full bg-amber-500/15 px-2.5 py-0.5 text-[11px] font-semibold text-amber-300">
                                Pendiente
                              </span>
                            )}

                            {reservation.user_id ? (
                              <span className="rounded-full bg-spray-orange/15 px-2.5 py-0.5 text-[11px] font-bold text-spray-orange">
                                Con cuenta
                              </span>
                            ) : (
                              <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-[11px] font-medium text-gray-400">
                                Invitado
                              </span>
                            )}
                          </div>

                          <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-gray-300">
                            {reservation.phone && (
                              <a
                                href={`tel:+52${reservation.phone}`}
                                className="inline-flex items-center gap-1 text-electric-blue hover:underline"
                              >
                                <Phone aria-hidden="true" className="size-3.5" />
                                {reservation.phone}
                              </a>
                            )}
                            {reservation.email && (
                              <span className="inline-flex max-w-full items-center gap-1 text-gray-400">
                                <Mail aria-hidden="true" className="size-3.5 shrink-0" />
                                <span className="break-all">{reservation.email}</span>
                              </span>
                            )}
                          </div>

                          {services.length > 0 && (
                            <div className="flex flex-wrap gap-1.5">
                              {services.map(service => (
                                <span
                                  key={service}
                                  className="rounded-md border border-white/10 bg-[#121216] px-2 py-0.5 text-xs text-gray-200"
                                >
                                  {service}
                                </span>
                              ))}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Acciones */}
                      <div className="flex shrink-0 flex-wrap items-center gap-2">
                        {!isAttended && (
                          <Button
                            type="button"
                            size="sm"
                            onClick={() => onMarkAttended(reservation)}
                            disabled={isMutating}
                            className="h-11 flex-1 cursor-pointer bg-green-600 px-3 text-xs font-bold text-white hover:bg-green-500 sm:h-9 sm:flex-none"
                          >
                            {attendingId === reservation.id ? (
                              <RefreshCw className="mr-1.5 size-3.5 animate-spin" />
                            ) : (
                              <CheckCircle2 className="mr-1.5 size-3.5" />
                            )}
                            Atendida (+1 sello)
                          </Button>
                        )}

                        {isConfirmingDelete ? (
                          <div className="flex w-full items-center gap-1.5 sm:w-auto">
                            <Button
                              type="button"
                              size="sm"
                              variant="destructive"
                              disabled={isMutating}
                              onClick={() => {
                                setConfirmDeleteId(null);
                                onDelete(reservation.id);
                              }}
                              className="h-11 flex-1 cursor-pointer bg-red-600 px-3 text-xs font-bold text-white hover:bg-red-500 sm:h-9 sm:flex-none"
                            >
                              {deletingId === reservation.id ? (
                                <RefreshCw className="mr-1 size-3.5 animate-spin" />
                              ) : null}
                              Confirmar
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => setConfirmDeleteId(null)}
                              className="h-11 flex-1 cursor-pointer border-white/15 bg-transparent px-2.5 text-xs text-gray-300 hover:bg-white/10 hover:text-white sm:h-9 sm:flex-none"
                            >
                              Cancelar
                            </Button>
                          </div>
                        ) : (
                          <Button
                            type="button"
                            size="sm"
                            variant="outline"
                            disabled={isMutating}
                            onClick={() => setConfirmDeleteId(reservation.id)}
                            aria-label={`Eliminar reserva de ${reservation.customer_name} a las ${reservation.time}`}
                            className="h-11 w-11 shrink-0 cursor-pointer border-red-500/30 bg-red-500/10 text-red-300 hover:border-red-400 hover:bg-red-500/20 hover:text-white sm:h-9 sm:w-auto sm:px-3"
                          >
                            <Trash2 className="size-4" />
                          </Button>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>
          ))}
        </div>
      )}
    </div>
  );
};
