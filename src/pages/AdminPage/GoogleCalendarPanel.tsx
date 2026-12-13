import { useMemo } from "react";
import { Calendar, CheckCircle2, Clock, Link2, RefreshCw, Trash2, Unlink, User } from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatLongDate, type Appointment } from "./types";

interface GoogleCalendarPanelProps {
  isLoadingLink: boolean;
  isLinked: boolean;
  selectedDate: string;
  appointments: Appointment[];
  loadingAppointments: boolean;
  deletingAppointmentId: string | null;
  onSelectDate: (date: string) => void;
  onLinkGoogle: () => void;
  onUnlinkGoogle: () => void;
  onRefresh: () => void;
  onDeleteAppointment: (id: string) => void;
}

export const GoogleCalendarPanel = ({
  isLoadingLink,
  isLinked,
  selectedDate,
  appointments,
  loadingAppointments,
  deletingAppointmentId,
  onSelectDate,
  onLinkGoogle,
  onUnlinkGoogle,
  onRefresh,
  onDeleteAppointment,
}: GoogleCalendarPanelProps) => {
  const orderedAppointments = useMemo(
    () =>
      [...appointments].sort((a, b) =>
        (a.start.dateTime ?? a.start.date ?? "").localeCompare(b.start.dateTime ?? b.start.date ?? ""),
      ),
    [appointments],
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border border-white/10 bg-[#1c1c22] p-5">
        <div className="space-y-1">
          <h3 className="flex items-center gap-2 text-lg font-bold text-white">
            <Calendar className="size-5 text-electric-blue" />
            Sincronización con Google Calendar
          </h3>
          {isLoadingLink ? (
            <p className="text-sm text-gray-400">Verificando estado de vinculación…</p>
          ) : isLinked ? (
            <p className="flex items-center gap-1.5 text-sm text-neon-green">
              <CheckCircle2 className="size-4" />
              Cuenta de Google Calendar vinculada correctamente.
            </p>
          ) : (
            <p className="text-sm text-gray-400">
              Vincula la cuenta de Google del negocio para ver y sincronizar citas en Google Calendar.
            </p>
          )}
        </div>

        {!isLoadingLink &&
          (isLinked ? (
            <Button
              type="button"
              variant="destructive"
              onClick={onUnlinkGoogle}
              className="h-11 w-full cursor-pointer bg-red-600 font-semibold text-white hover:bg-red-500 sm:h-10 sm:w-auto"
            >
              <Unlink className="mr-2 size-4" />
              Desvincular cuenta
            </Button>
          ) : (
            <Button
              type="button"
              onClick={onLinkGoogle}
              className="h-11 w-full cursor-pointer bg-gradient-to-r from-spray-orange to-electric-blue font-bold text-white hover:opacity-90 sm:h-10 sm:w-auto"
            >
              <Link2 className="mr-2 size-4" />
              Vincular Google Calendar
            </Button>
          ))}
      </div>

      {isLinked && (
        <div className="space-y-4 rounded-2xl border border-white/10 bg-[#1c1c22] p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h4 className="text-base font-bold text-white">Eventos en Google Calendar</h4>
              <p className="text-xs text-gray-400">{formatLongDate(selectedDate)}</p>
            </div>
            <div className="flex w-full items-center gap-2 sm:w-auto">
              <label className="sr-only" htmlFor="gcal-date-input">Fecha de Google Calendar</label>
              <input
                id="gcal-date-input"
                type="date"
                value={selectedDate}
                onChange={event => {
                  if (event.target.value) onSelectDate(event.target.value);
                }}
                className="h-10 min-w-0 flex-1 cursor-pointer rounded-lg border border-white/10 bg-[#121216] px-2.5 text-base font-semibold text-white [color-scheme:dark] focus:border-electric-blue focus:outline-none sm:h-9 sm:flex-none sm:text-sm"
              />
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={onRefresh}
                disabled={loadingAppointments}
                className="h-10 w-10 shrink-0 cursor-pointer border-white/10 bg-[#121216] text-gray-200 hover:border-electric-blue hover:text-electric-blue sm:h-9 sm:w-auto sm:px-3"
              >
                <RefreshCw className={`size-4 ${loadingAppointments ? "animate-spin" : ""}`} />
              </Button>
            </div>
          </div>

          {loadingAppointments ? (
            <p className="py-8 text-center text-sm text-gray-400">Cargando eventos…</p>
          ) : orderedAppointments.length === 0 ? (
            <div className="py-8 text-center text-gray-400">
              <Calendar className="mx-auto mb-2 size-9 opacity-40" />
              <p className="text-sm">No hay eventos en Google Calendar para esta fecha.</p>
            </div>
          ) : (
            <div className="grid gap-2.5">
              {orderedAppointments.map(appointment => {
                const startTime = appointment.start.dateTime
                  ? new Date(appointment.start.dateTime).toLocaleTimeString("es-MX", {
                      hour: "numeric",
                      minute: "2-digit",
                    })
                  : "Todo el día";
                const clientInfo =
                  appointment.description
                    ?.split("\n")
                    .find(line => line.includes("Cliente:"))
                    ?.replace("Cliente: ", "") || "Cliente no especificado";

                return (
                  <div
                    key={appointment.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-white/10 bg-[#121216] p-4"
                  >
                    <div className="min-w-0 space-y-1">
                      <div className="flex items-center gap-2">
                        <Clock className="size-4 text-electric-blue" />
                        <span className="font-bold text-white tabular-nums">{startTime}</span>
                      </div>
                      <div className="flex items-center gap-2 text-sm text-gray-300">
                        <User className="size-4 text-neon-green" />
                        <span>{clientInfo}</span>
                      </div>
                      <p className="text-xs text-gray-400">
                        {appointment.summary?.replace("Cita: ", "") || "Sin servicios especificados"}
                      </p>
                    </div>
                    <Button
                      type="button"
                      onClick={() => onDeleteAppointment(appointment.id)}
                      disabled={deletingAppointmentId === appointment.id}
                      size="sm"
                      variant="outline"
                      aria-label={`Eliminar evento de ${clientInfo}`}
                      className="h-9 cursor-pointer border-red-500/30 bg-red-500/10 text-red-300 hover:border-red-400 hover:bg-red-500/20 hover:text-white"
                    >
                      {deletingAppointmentId === appointment.id ? (
                        <RefreshCw className="size-4 animate-spin" />
                      ) : (
                        <Trash2 className="size-4" />
                      )}
                    </Button>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
};
