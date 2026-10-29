/**
 * Contas da Gestão sobre datas civis do hotel (YYYY-MM-DD). A receita de cada reserva
 * é dividida pelas suas noites; reserva sem noite civil conta inteira no dia da entrada.
 */

export interface StayNights {
  checkIn: string;
  checkOut: string;
  totalPrice: number;
}

export interface NightTotals {
  revenue: number;
  roomNights: number;
}

export interface PeriodMetrics extends NightTotals {
  availableRoomNights: number;
  occupancy: number;
  averageDailyRate: number | null;
  revpar: number | null;
}

const MONTH_PATTERN = /^(\d{4})-(0[1-9]|1[0-2])$/;

function civil(date: Date): string {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-${String(date.getUTCDate()).padStart(2, "0")}`;
}

export function addCivilDays(value: string, days: number): string {
  const [year, month, day] = value.split("-").map(Number);
  return civil(new Date(Date.UTC(year, month - 1, day + days)));
}

export function parseMonth(value: string): { year: number; month: number } | null {
  const match = MONTH_PATTERN.exec(value);
  return match ? { year: Number(match[1]), month: Number(match[2]) } : null;
}

export function shiftMonth(value: string, months: number): string {
  const parsed = parseMonth(value);
  if (!parsed) throw new Error(`Mês inválido: ${value}`);
  const date = new Date(Date.UTC(parsed.year, parsed.month - 1 + months, 1));
  return civil(date).slice(0, 7);
}

export function monthOf(civilDate: string): string {
  return civilDate.slice(0, 7);
}

export function monthStart(month: string): string {
  return `${month}-01`;
}

export function monthEndExclusive(month: string): string {
  return monthStart(shiftMonth(month, 1));
}

export function daysInMonth(month: string): number {
  const parsed = parseMonth(month);
  if (!parsed) throw new Error(`Mês inválido: ${month}`);
  return new Date(Date.UTC(parsed.year, parsed.month, 0)).getUTCDate();
}

/** Dias civis de [from, toExclusive). */
export function civilDays(from: string, toExclusive: string): string[] {
  const days: string[] = [];
  for (let day = from; day < toExclusive; day = addCivilDays(day, 1)) days.push(day);
  return days;
}

/** Noites civis da reserva; sem noite (entrada e saída no mesmo dia), o dia da entrada. */
export function stayNights(stay: Pick<StayNights, "checkIn" | "checkOut">): string[] {
  const nights = civilDays(stay.checkIn, stay.checkOut);
  return nights.length > 0 ? nights : [stay.checkIn];
}

/** Receita e quarto-noites por dia em [from, toExclusive). Dias sem venda ficam zerados. */
export function nightTotalsByDay<T extends StayNights>(stays: T[], from: string, toExclusive: string): Map<string, NightTotals> {
  const totals = new Map(civilDays(from, toExclusive).map((day) => [day, { revenue: 0, roomNights: 0 }]));
  for (const stay of stays) {
    const nights = stayNights(stay);
    const perNight = stay.totalPrice / nights.length;
    for (const night of nights) {
      const day = totals.get(night);
      if (!day) continue;
      day.revenue += perNight;
      day.roomNights += 1;
    }
  }
  return totals;
}

export function sumNightTotals(days: Iterable<NightTotals>): NightTotals {
  let revenue = 0;
  let roomNights = 0;
  for (const day of days) {
    revenue += day.revenue;
    roomNights += day.roomNights;
  }
  return { revenue, roomNights };
}

export function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

export function roundRate(value: number): number {
  return Math.round(value * 10) / 10;
}

/** Ocupação em %, diária média e RevPAR. Sem noite vendida, diária média e RevPAR não existem. */
export function periodMetrics(totals: NightTotals, rooms: number, days: number): PeriodMetrics {
  const availableRoomNights = rooms * days;
  const sold = totals.roomNights > 0;
  return {
    revenue: roundMoney(totals.revenue),
    roomNights: totals.roomNights,
    availableRoomNights,
    occupancy: availableRoomNights > 0 ? roundRate((totals.roomNights / availableRoomNights) * 100) : 0,
    averageDailyRate: sold ? roundMoney(totals.revenue / totals.roomNights) : null,
    revpar: sold && availableRoomNights > 0 ? roundMoney(totals.revenue / availableRoomNights) : null
  };
}

/** Faixa do calendário de já reservado: 0 abaixo de 50%, 1 até 64%, 2 até 80%, 3 acima de 80%. */
export function occupancyBand(rate: number): 0 | 1 | 2 | 3 {
  if (rate > 80) return 3;
  if (rate >= 65) return 2;
  if (rate >= 50) return 1;
  return 0;
}
