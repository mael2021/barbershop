import { useCallback, useEffect, useState } from "react";
import {
  CLOSED_DATES,
  getSpecialSchedule,
  isDefaultClosedDate,
  isSundayDate,
  toDateKey,
} from "@/consts/schedule";
import { supabase } from "@/supabase/client";

export type ScheduleOverride = {
  date: string;
  is_closed: boolean;
  blocked_times: string[];
  note?: string | null;
  updated_at?: string;
};

export type ScheduleOverridesMap = Record<string, ScheduleOverride>;

let cachedOverrides: ScheduleOverridesMap = {};
const listeners = new Set<() => void>();

export const getCachedScheduleOverrides = (): ScheduleOverridesMap => cachedOverrides;

const setOverridesCache = (next: ScheduleOverridesMap) => {
  cachedOverrides = next;
  listeners.forEach(listener => listener());
};

export const toOverridesMap = (rows: ScheduleOverride[]): ScheduleOverridesMap => {
  const map: ScheduleOverridesMap = {};
  for (const row of rows) {
    map[row.date] = {
      ...row,
      blocked_times: Array.isArray(row.blocked_times) ? row.blocked_times : [],
    };
  }
  return map;
};

export const fetchScheduleOverrides = async (): Promise<ScheduleOverridesMap> => {
  const { data, error } = await supabase
    .from("schedule_overrides")
    .select("date, is_closed, blocked_times, note, updated_at")
    .order("date", { ascending: true });

  if (error) {
    // Si aún no se ejecuta la migración en Supabase, seguimos usando el horario base sin romper la página.
    if (error.code !== "42P01" && error.code !== "PGRST205") {
      console.error("Error consultando horarios personalizados:", error);
    }
    return cachedOverrides;
  }

  const next = toOverridesMap((data ?? []) as ScheduleOverride[]);
  setOverridesCache(next);
  return next;
};

export const updateScheduleOverridesCache = (rows: ScheduleOverride[]) => {
  setOverridesCache(toOverridesMap(rows));
};

export const useScheduleOverrides = () => {
  const [overrides, setOverrides] = useState<ScheduleOverridesMap>(cachedOverrides);

  const refresh = useCallback(async () => {
    const next = await fetchScheduleOverrides();
    setOverrides(next);
    return next;
  }, []);

  useEffect(() => {
    const sync = () => setOverrides(cachedOverrides);
    listeners.add(sync);
    void fetchScheduleOverrides();
    return () => {
      listeners.delete(sync);
    };
  }, []);

  return { overrides, refresh };
};

export const isDateClosedWithOverrides = (date: string, overrides: ScheduleOverridesMap = {}): boolean => {
  const override = overrides[date];
  if (override) return override.is_closed;
  return isDefaultClosedDate(date);
};

export const getBlockedTimesForDate = (date: string, overrides: ScheduleOverridesMap = {}): string[] => {
  const override = overrides[date];
  if (!override || override.is_closed) return [];
  return override.blocked_times;
};

// Combina días cerrados fijos (CLOSED_DATES) + días cerrados desde /admin en grupos consecutivos vigentes.
export const getMergedUpcomingClosedDateGroups = (overrides: ScheduleOverridesMap = {}): string[][] => {
  const todayKey = toDateKey(new Date());
  const dateSet = new Set<string>(CLOSED_DATES);

  for (const override of Object.values(overrides)) {
    if (override.is_closed) {
      // No duplicar domingos normales en el aviso de cierre temporal (ya se anuncia "Domingos cerrados")
      if (!isSundayDate(override.date) || getSpecialSchedule(override.date)) {
        dateSet.add(override.date);
      }
    } else {
      // Si el admin reabrió explícitamente un día que estaba en CLOSED_DATES, quitarlo del aviso
      dateSet.delete(override.date);
    }
  }

  const sorted = Array.from(dateSet).sort((a, b) => a.localeCompare(b));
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

  return groups.filter(group => group[group.length - 1] >= todayKey);
};
