export const stampGoal = 10;
export const cardStorageKey = "master-cuts:visit-card";
export const invitationParam = "invitacion";

type Visit = {
  date: string;
  stamps: 1 | 2;
};

export type VisitCard = {
  code: string;
  visits: Visit[];
};

export const isVisitCardCode = (code: unknown): code is string =>
  typeof code === "string" && /^MC-DEMO-[0-9A-F]{12}$/.test(code);

export const countStamps = (card: VisitCard) => card.visits.reduce((total, visit) => total + visit.stamps, 0);

export const createVisitCard = (): VisitCard => {
  const id = Array.from(crypto.getRandomValues(new Uint8Array(6)), byte => byte.toString(16).padStart(2, "0"))
    .join("")
    .toUpperCase();

  return { code: `MC-DEMO-${id}`, visits: [] };
};

const readVisit = (entry: string | Partial<Visit> | null): Visit | undefined => {
  const visit = typeof entry === "string" ? { date: entry, stamps: 1 as const } : entry;
  if (
    typeof visit?.date === "string" &&
    Number.isFinite(Date.parse(visit.date)) &&
    (visit.stamps === 1 || visit.stamps === 2)
  ) {
    return { date: visit.date, stamps: visit.stamps };
  }
};

export const readVisitCard = (): VisitCard | undefined => {
  try {
    const stored: { code?: unknown; visits?: (string | Partial<Visit> | null)[] } | null = JSON.parse(
      localStorage.getItem(cardStorageKey) ?? "null"
    );
    if (isVisitCardCode(stored?.code) && Array.isArray(stored.visits) && stored.visits.length <= stampGoal) {
      const visits = stored.visits.map(readVisit);
      if (visits.every(visit => visit !== undefined)) return { code: stored.code, visits };
    }
  } catch {
    // La demo también funciona cuando el navegador bloquea el almacenamiento.
  }
};

export const storeVisitCard = (card: VisitCard) => {
  try {
    localStorage.setItem(cardStorageKey, JSON.stringify(card));
  } catch {
    // La tarjeta permanece disponible durante la sesión de la página.
  }
};
