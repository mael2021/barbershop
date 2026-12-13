import { format } from "@formkit/tempo";
import { Calendar, Clock, Scissors, Timer } from "lucide-react";
import { services } from "@/consts/services";

interface BookingSummaryProps {
  services: string[];
  date: string;
  time: string;
}

const capitalize = (text: string) => (text ? text[0].toUpperCase() + text.slice(1) : text);

export const BookingSummary = ({ services: selectedServices, date, time }: BookingSummaryProps) => {
  // Calcular el precio total
  const totalPrice = selectedServices.reduce((total, serviceName) => {
    const service = services.find(s => s.name === serviceName);
    return total + (service?.price || 0);
  }, 0);

  // Obtener la duración total estimada (asumiendo que los servicios se hacen secuencialmente)
  const totalDuration = selectedServices.reduce((total, serviceName) => {
    const service = services.find(s => s.name === serviceName);
    if (service?.duration === "1 hora") return total + 60;
    const minutes = parseInt(service?.duration?.match(/\d+/)?.[0] || "0");
    return total + minutes;
  }, 0);

  const formatDuration = (minutes: number) => {
    if (minutes >= 60) {
      const hours = Math.floor(minutes / 60);
      const remainingMinutes = minutes % 60;
      if (remainingMinutes === 0) {
        return `${hours} hora${hours > 1 ? "s" : ""}`;
      }
      return `${hours}h ${remainingMinutes}min`;
    }
    return `${minutes} min`;
  };

  return (
    <section
      aria-labelledby="booking-summary-title"
      className="overflow-hidden rounded-2xl border border-white/10 bg-[#18181d]"
    >
      <div className="flex items-center justify-between border-b border-white/8 px-4 py-2.5 sm:px-5 sm:py-3">
        <h4
          id="booking-summary-title"
          className="flex items-center gap-2 text-xs font-bold tracking-[0.14em] text-gray-300 uppercase"
        >
          <Scissors aria-hidden="true" className="size-3.5 text-spray-orange" />
          Resumen de la cita
        </h4>
        <span className="text-xs font-medium text-gray-400">
          {selectedServices.length} {selectedServices.length === 1 ? "servicio" : "servicios"}
        </span>
      </div>

      <div className="space-y-3.5 px-4 py-3.5 sm:px-5 sm:py-4">
        {/* Lista de servicios y total */}
        <div className="space-y-2">
          {selectedServices.map(serviceName => {
            const service = services.find(s => s.name === serviceName);
            return (
              <div key={serviceName} className="flex items-center justify-between gap-3 text-sm">
                <span className="font-medium text-gray-100">{serviceName}</span>
                <span className="shrink-0 font-semibold text-gray-200 tabular-nums">${service?.price} MXN</span>
              </div>
            );
          })}

          <div className="flex items-baseline justify-between gap-3 border-t border-white/10 pt-2.5">
            <span className="text-sm font-bold text-white">Total a pagar</span>
            <span className="text-base font-extrabold text-spray-orange tabular-nums sm:text-lg">
              ${totalPrice} MXN
            </span>
          </div>
        </div>

        {/* Fecha, hora y duración en bloques limpios */}
        <dl className="grid grid-cols-2 gap-2 border-t border-white/8 pt-3 sm:grid-cols-3">
          <div className="col-span-2 rounded-xl border border-white/8 bg-white/[0.03] px-3 py-2 sm:col-span-1">
            <dt className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-gray-400 uppercase">
              <Calendar aria-hidden="true" className="size-3.5 text-spray-orange" />
              Fecha
            </dt>
            <dd className="mt-0.5 text-xs font-semibold text-white sm:text-[13px]">
              {date ? capitalize(format(date, "ddd, D MMM YYYY", "es")) : "—"}
            </dd>
          </div>

          <div className="rounded-xl border border-white/8 bg-white/[0.03] px-3 py-2">
            <dt className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-gray-400 uppercase">
              <Clock aria-hidden="true" className="size-3.5 text-spray-orange" />
              Hora
            </dt>
            <dd className="mt-0.5 text-xs font-semibold text-white tabular-nums sm:text-[13px]">{time || "—"}</dd>
          </div>

          <div className="rounded-xl border border-white/8 bg-white/[0.03] px-3 py-2">
            <dt className="flex items-center gap-1.5 text-[11px] font-semibold tracking-wide text-gray-400 uppercase">
              <Timer aria-hidden="true" className="size-3.5 text-spray-orange" />
              Duración
            </dt>
            <dd className="mt-0.5 text-xs font-semibold text-white sm:text-[13px]">{formatDuration(totalDuration)}</dd>
          </div>
        </dl>
      </div>
    </section>
  );
};
