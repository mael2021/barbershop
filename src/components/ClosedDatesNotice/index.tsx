import { CalendarX } from "lucide-react";
import { formatClosedDatesGroup } from "@/consts/schedule";

interface ClosedDatesNoticeProps {
  groups?: string[][];
  dates?: string[];
}

const formatCompactGroup = (dates: string[], isMultiple: boolean): string => {
  const formatted = formatClosedDatesGroup(dates);
  if (!isMultiple) return formatted;
  return formatted.replace(/^El\s+/i, "");
};

export const ClosedDatesNotice = ({ groups, dates }: ClosedDatesNoticeProps) => {
  const normalizedGroups = groups ?? (dates && dates.length > 0 ? [dates] : []);
  if (normalizedGroups.length === 0) return null;

  const isMultiple = normalizedGroups.length > 1;

  return (
    <div
      role="status"
      className="inline-flex max-w-full flex-wrap items-center justify-center gap-x-2 gap-y-1.5 rounded-2xl border border-spray-orange/35 bg-[#241e18] px-3 py-1.5 text-center shadow-[0_6px_18px_-8px_rgba(255,158,53,0.4)] sm:rounded-full sm:pr-3.5 sm:pl-2"
    >
      <span className="inline-flex items-center gap-1.5">
        <span className="grid size-6 shrink-0 place-items-center rounded-full bg-spray-orange/15 text-spray-orange">
          <CalendarX aria-hidden="true" className="size-3.5" />
        </span>
        <span className="text-[11px] font-bold tracking-wide text-spray-orange uppercase sm:text-xs">
          {isMultiple ? "Cerrado" : "Cierre temporal"}
        </span>
      </span>

      <div className="flex flex-wrap items-center justify-center gap-1.5">
        {normalizedGroups.map(group => (
          <span
            key={group[0]}
            className="rounded-full border border-white/10 bg-white/[0.06] px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap text-white sm:text-[13px]"
          >
            {formatCompactGroup(group, isMultiple)}
          </span>
        ))}
      </div>
    </div>
  );
};
