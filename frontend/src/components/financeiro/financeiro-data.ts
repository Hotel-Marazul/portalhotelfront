export interface Season {
  id: string;
  name: string;
  startsOn: string;
  /** Exclusivo: "01/12 a 01/03" vale para check-ins até 28/02. */
  endsOn: string;
}

export interface SeasonList {
  seasons: Season[];
  defaultSeasonId: string | null;
}

/** "2026-12-01" → "01/12/2026". */
export function formatDay(iso: string | null | undefined): string {
  if (!iso) return "—";
  const [year, month, day] = iso.split("-");
  return `${day}/${month}/${year}`;
}

export function seasonPeriod(season: Pick<Season, "startsOn" | "endsOn">): string {
  return `${formatDay(season.startsOn)} a ${formatDay(season.endsOn)}`;
}

export interface SeasonFormState { name: string; startsOn: string; endsOn: string }
export type SeasonFormErrors = Partial<Record<keyof SeasonFormState, string>>;

export function validateSeasonForm(form: SeasonFormState): SeasonFormErrors {
  const errors: SeasonFormErrors = {};
  if (form.name.trim().length < 2) errors.name = "Informe o nome.";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(form.startsOn)) errors.startsOn = "Informe o início.";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(form.endsOn)) errors.endsOn = "Informe o fim.";
  else if (!errors.startsOn && form.endsOn <= form.startsOn) errors.endsOn = "O fim precisa ser depois do início.";
  return errors;
}

export interface FinanceSummary {
  season: Season | null;
  /** Pagos nas reservas com check-in na temporada, estornos descontados, em qualquer data. */
  received?: number;
  /** Saldo das reservas não canceladas da temporada. */
  receivable?: number;
  reservations?: number;
  /** Recebido menos despesas pagas. */
  balance?: number;
  expenses?: {
    paid: number;
    open: number;
    overdue: number;
    openCount: number;
    overdueCount: number;
    byCategory: Array<{ category: string; total: number }>;
    upcoming: Array<{ id: string; supplier: string; amount: number; dueDate: string; overdue: boolean }>;
  };
}

export const brl = (value: number) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** Largura da barra de cada categoria, em % da maior. */
export function categoryBars(rows: Array<{ category: string; total: number }>): Array<{ category: string; total: number; width: number }> {
  const max = Math.max(0, ...rows.map((row) => row.total));
  return rows.map((row) => ({ ...row, width: max > 0 ? Math.max(2, Math.round((row.total / max) * 100)) : 0 }));
}
