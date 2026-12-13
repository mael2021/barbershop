// Fechas en las que la barbería permanece cerrada (formato YYYY-MM-DD)
export const CLOSED_DATES = [
  "2026-04-03",
  "2026-04-04",
  "2026-11-23",
  "2026-11-24",
  "2026-11-25",
  "2026-11-26",
  "2026-11-27",
  "2026-11-28",
  "2026-12-25",
  "2027-01-01",
];

interface SpecialSchedule {
  hours: string;
  slots: string[];
}

// Horario especial de 8:00 AM a 6:00 PM (citas de 1 hora)
const EXTENDED_MORNING_SLOTS = [
  "8:00 AM",
  "9:00 AM",
  "10:00 AM",
  "11:00 AM",
  "12:00 PM",
  "1:00 PM",
  "2:00 PM",
  "3:00 PM",
  "4:00 PM",
  "5:00 PM",
  "6:00 PM",
];

const EXTENDED_MORNING_SCHEDULE: SpecialSchedule = {
  hours: "8:00 AM - 6:00 PM",
  slots: EXTENDED_MORNING_SLOTS,
};

// Horario especial con apertura temprana de 7:00 AM a 8:00 PM (citas de 1 hora)
const EARLY_OPENING_SLOTS = [
  "7:00 AM",
  "8:00 AM",
  "9:00 AM",
  "10:00 AM",
  "11:00 AM",
  "12:00 PM",
  "1:00 PM",
  "2:00 PM",
  "3:00 PM",
  "4:00 PM",
  "5:00 PM",
  "6:00 PM",
  "7:00 PM",
  "8:00 PM",
];

const EARLY_OPENING_SCHEDULE: SpecialSchedule = {
  hours: "7:00 AM - 8:00 PM",
  slots: EARLY_OPENING_SLOTS,
};

// Horario especial de 10:00 AM a 6:00 PM (citas de 1 hora)
const SUNDAY_10_TO_6_SLOTS = [
  "10:00 AM",
  "11:00 AM",
  "12:00 PM",
  "1:00 PM",
  "2:00 PM",
  "3:00 PM",
  "4:00 PM",
  "5:00 PM",
  "6:00 PM",
];

const SUNDAY_10_TO_6_SCHEDULE: SpecialSchedule = {
  hours: "10:00 AM - 6:00 PM",
  slots: SUNDAY_10_TO_6_SLOTS,
};

// Horario especial de 10:00 AM a 6:00 PM (última cita a las 5:00 PM, citas de 1 hora)
const EARLY_CLOSE_6PM_SLOTS = [
  "10:00 AM",
  "11:00 AM",
  "12:00 PM",
  "1:00 PM",
  "2:00 PM",
  "3:00 PM",
  "4:00 PM",
  "5:00 PM",
];

const EARLY_CLOSE_6PM_SCHEDULE: SpecialSchedule = {
  hours: "10:00 AM - 6:00 PM",
  slots: EARLY_CLOSE_6PM_SLOTS,
};

// Días con horario distinto al habitual. Sobrescriben el horario del día de la
// semana (incluidos los domingos, que normalmente están cerrados).
export const SPECIAL_SCHEDULES: Record<string, SpecialSchedule> = {
  "2026-08-29": EXTENDED_MORNING_SCHEDULE,
  "2026-08-30": EXTENDED_MORNING_SCHEDULE,
  "2026-09-22": EARLY_OPENING_SCHEDULE,
  "2026-09-23": EARLY_OPENING_SCHEDULE,
  "2026-11-15": SUNDAY_10_TO_6_SCHEDULE,
  "2026-11-22": SUNDAY_10_TO_6_SCHEDULE,
  "2026-12-24": EARLY_CLOSE_6PM_SCHEDULE,
  "2026-12-31": EARLY_CLOSE_6PM_SCHEDULE,
};

export const STANDARD_TIME_SLOTS = [
  "10:00 AM",
  "11:00 AM",
  "12:00 PM",
  "1:00 PM",
  "2:00 PM",
  "3:00 PM",
  "4:00 PM",
  "5:00 PM",
  "6:00 PM",
  "7:00 PM",
  "8:00 PM",
];

export const SUNDAY_TIME_SLOTS = [
  "11:00 AM",
  "12:00 PM",
  "1:00 PM",
  "2:00 PM",
  "3:00 PM",
  "4:00 PM",
  "5:00 PM",
];

export const isSundayDate = (date: string) => new Date(date + "T00:00:00").getDay() === 0;

export const getBaseSlotsForDate = (date: string, allowOverriddenSunday = false): string[] => {
  const specialSchedule = getSpecialSchedule(date);
  if (specialSchedule) return specialSchedule.slots;
  if (isSundayDate(date)) return allowOverriddenSunday ? STANDARD_TIME_SLOTS : SUNDAY_TIME_SLOTS;
  return STANDARD_TIME_SLOTS;
};

export const isDefaultClosedDate = (date: string): boolean => {
  if (CLOSED_DATES.includes(date)) return true;
  return isSundayDate(date) && !getSpecialSchedule(date);
};

// Convierte un Date a la clave YYYY-MM-DD usada en las constantes de arriba
export const toDateKey = (date: Date) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
};

export const getSpecialSchedule = (date: string): SpecialSchedule | undefined => SPECIAL_SCHEDULES[date];

// Días con horario especial que todavía no han pasado, para anunciarlos en la web
export const getUpcomingSpecialSchedules = () => {
  const todayKey = toDateKey(new Date());
  return Object.entries(SPECIAL_SCHEDULES)
    .filter(([date]) => date >= todayKey)
    .sort(([a], [b]) => a.localeCompare(b));
};

// Grupos de días cerrados consecutivos que aún están vigentes o por venir
export const getUpcomingClosedDateGroups = (): string[][] => {
  const todayKey = toDateKey(new Date());
  const sorted = [...CLOSED_DATES].sort((a, b) => a.localeCompare(b));
  const groups: string[][] = [];

  for (const date of sorted) {
    const lastGroup = groups[groups.length - 1];
    if (!lastGroup) {
      groups.push([date]);
      continue;
    }
    const prevDate = new Date(lastGroup[lastGroup.length - 1] + "T00:00:00");
    const currDate = new Date(date + "T00:00:00");
    const diffDays = Math.round((currDate.getTime() - prevDate.getTime()) / (1000 * 60 * 60 * 24));
    if (diffDays === 1) {
      lastGroup.push(date);
    } else {
      groups.push([date]);
    }
  }

  return groups.filter((group) => group[group.length - 1] >= todayKey);
};

// Formatea los días consecutivos de un cierre como un rango.
export const formatClosedDatesGroup = (dates: string[]): string => {
  if (dates.length === 0) return "";

  const start = new Date(dates[0] + "T00:00:00");
  const end = new Date(dates[dates.length - 1] + "T00:00:00");
  const sameYear = start.getFullYear() === end.getFullYear();
  const formatter = new Intl.DateTimeFormat("es-MX", {
    day: "numeric",
    month: "long",
    year: sameYear ? undefined : "numeric",
  });

  if (dates.length === 1) return `El ${formatter.format(start)}`;
  const firstDay = sameYear && start.getMonth() === end.getMonth() ? start.getDate() : formatter.format(start);
  return `Del ${firstDay} al ${formatter.format(end)}`;
};

// "2026-08-29" -> "Sábado 29 de agosto"
export const formatSpecialDate = (date: string) => {
  const formatted = new Date(date + "T00:00:00").toLocaleDateString("es-MX", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
  return formatted.charAt(0).toUpperCase() + formatted.slice(1);
};
