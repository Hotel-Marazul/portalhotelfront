// Regras puras da Gestão, testadas em tests/gestao-data.test.mjs.

export interface MonthlyOccupancy {
  mes: string;
  taxa: number;
  quartoNoites: number;
}

const MONTHS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const MINUS = "−";

const decimal = (value: number, digits: number) =>
  value.toLocaleString("pt-BR", { minimumFractionDigits: digits, maximumFractionDigits: digits });

/** Variação relativa entre dois meses. Sem base no mês anterior, não há comparação. */
export function monthChange(current: number, previous: number): number | null {
  if (!Number.isFinite(current) || !Number.isFinite(previous) || previous <= 0) return null;
  return (current - previous) / previous;
}

/** 0,0843… vira "+8,4% vs mês anterior"; queda usa o sinal de menos tipográfico. */
export function formatMonthChange(change: number | null): string | null {
  if (change === null) return null;
  const rounded = Math.round(change * 1000) / 10;
  const sign = rounded > 0 ? "+" : rounded < 0 ? MINUS : "";
  return `${sign}${decimal(Math.abs(rounded), 1)}% vs mês anterior`;
}

/** Diferença de ocupação em pontos percentuais: "+4 pp vs mês anterior". */
export function formatPointsChange(current: number, previous: number): string | null {
  if (!Number.isFinite(current) || !Number.isFinite(previous)) return null;
  const rounded = Math.round(current - previous);
  const sign = rounded > 0 ? "+" : rounded < 0 ? MINUS : "";
  return `${sign}${Math.abs(rounded)} pp vs mês anterior`;
}

/** "R$ 96,4 mil", "R$ 1,2 mi", "R$ 850". Escrito à mão para não depender do ICU de cada ambiente. */
export function formatCompactCurrency(value: number): string {
  const sign = value < 0 ? MINUS : "";
  const abs = Math.abs(value);
  if (abs >= 1_000_000) return `${sign}R$ ${decimal(Math.round(abs / 100_000) / 10, 1).replace(/,0$/, "")} mi`;
  if (abs >= 1_000) {
    const thousands = Math.round(abs / 100) / 10;
    if (thousands >= 1000) return `${sign}R$ 1 mi`;
    return `${sign}R$ ${decimal(thousands, 1).replace(/,0$/, "")} mil`;
  }
  return `${sign}R$ ${Math.round(abs)}`;
}

/**
 * A receber = receita do mês menos o recebido no mês. Pode ficar negativo:
 * a receita conta pela data de entrada e o recebido pela data do pagamento.
 */
export function amountToReceive(revenue: number, received: number): number {
  return revenue - received;
}

/** "Outubro de 2026 · dia 27 de 31", a partir da data civil do hotel (AAAA-MM-DD). */
export function monthHeading(civilDate: string): { month: string; title: string; detail: string } | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(civilDate);
  if (!match) return null;
  const [year, month, day] = [Number(match[1]), Number(match[2]), Number(match[3])];
  const name = MONTHS[month - 1];
  if (!name) return null;
  const daysInMonth = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return {
    month: name,
    title: `${name.charAt(0).toUpperCase()}${name.slice(1)} de ${year}`,
    detail: `dia ${day} de ${daysInMonth}`,
  };
}

export interface OccupancyBar {
  label: string;
  rate: number;
  roomNights: number;
  /** Altura em % da área do gráfico; a escala vai até 100% de ocupação. */
  height: number;
  current: boolean;
}

/** As barras são os meses que o backend mandou, na mesma ordem; o último é o mês atual. */
export function occupancyBars(months: MonthlyOccupancy[] | null | undefined): OccupancyBar[] {
  if (!Array.isArray(months)) return [];
  return months.map((month, index) => {
    const rate = Number.isFinite(month.taxa) ? month.taxa : 0;
    return {
      label: month.mes,
      rate,
      roomNights: month.quartoNoites,
      height: Math.min(100, Math.max(0, rate)),
      current: index === months.length - 1,
    };
  });
}

export function formatRate(rate: number): string {
  return `${decimal(Math.round(rate), 0)}%`;
}

// ---- /api/management/* (add-management-metrics) ----

export interface PeriodComparison {
  month: string;
  days: number;
  revenue: number;
  occupancy: number;
  averageDailyRate: number | null;
  revpar: number | null;
}

export interface ManagementDay {
  date: string;
  revenue: number;
  realized: boolean;
  roomNights: number;
  occupancy: number;
  previousYearRevenue: number | null;
}

export interface ManagementCategory {
  id: string;
  name: string;
  rooms: number;
  occupancy: number;
  roomNights: number;
  averageDailyRate: number | null;
  previousAverageDailyRate: number | null;
  averageDailyRateChange: number | null;
  revpar: number | null;
  revenue: number;
  discountedReservations: number;
}

export interface ManagementMonth {
  month: string;
  today: string;
  firstMonth: string;
  lastMonth: string;
  isCurrent: boolean;
  daysInMonth: number;
  daysElapsed: number | null;
  kpis: {
    revenue: number;
    roomNights: number;
    availableRoomNights: number;
    occupancy: number;
    averageDailyRate: number | null;
    revpar: number | null;
    rooms: number;
    realized: number;
    booked: number;
    forecast: number;
    toReceive: number;
    overdue: number;
  };
  previousMonth: PeriodComparison | null;
  previousYear: PeriodComparison | null;
  goal: { amount: number; daily: number } | null;
  days: ManagementDay[];
  categories: ManagementCategory[];
}

export interface BookedAheadDay {
  date: string;
  roomNights: number;
  occupancy: number;
  band: 0 | 1 | 2 | 3;
}

export interface BookedAhead {
  from: string;
  toExclusive: string;
  rooms: number;
  average: number;
  days: BookedAheadDay[];
}

export type AttentionAlert =
  | { kind: "weak-month"; month: string; occupancy: number; previousYearMonth: string | null; previousYearOccupancy: number | null; difference: number | null; threshold: number; href: string }
  | { kind: "overdue"; amount: number; oldestCheckOut: string; reservations: Array<{ id: string; balance: number; checkOut: string; clientName: string; roomNumber: number }> }
  | { kind: "rate-drop"; categoryId: string; categoryName: string; change: number; averageDailyRate: number | null; discountedReservations: number; href: string }
  | { kind: "season"; from: string; until: string; catalogName: string | null; soldShare: number; href: string };

const MONTHS_SHORT = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const MONTH_PARAM = /^(\d{4})-(0[1-9]|1[0-2])$/;

const capitalize = (text: string) => `${text.charAt(0).toUpperCase()}${text.slice(1)}`;

function monthParts(month: string): { year: number; index: number } | null {
  const match = MONTH_PARAM.exec(month);
  return match ? { year: Number(match[1]), index: Number(match[2]) - 1 } : null;
}

export function shiftMonth(month: string, months: number): string {
  const parts = monthParts(month);
  if (!parts) return month;
  const date = new Date(Date.UTC(parts.year, parts.index + months, 1));
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}`;
}

/** `?mes=` só vale dentro do intervalo que o backend aceita; fora dele (ou sem), o mês atual. */
export function resolveMonthParam(value: string | null | undefined, range: { currentMonth: string; firstMonth?: string; lastMonth?: string }): string {
  if (!value || !MONTH_PARAM.test(value)) return range.currentMonth;
  if (range.firstMonth && value < range.firstMonth) return range.currentMonth;
  if (value > (range.lastMonth ?? shiftMonth(range.currentMonth, 12))) return range.currentMonth;
  return value;
}

export function monthNavigation(month: string, firstMonth: string, lastMonth: string) {
  const previous = shiftMonth(month, -1);
  const next = shiftMonth(month, 1);
  return { previous: previous >= firstMonth ? previous : null, next: next <= lastMonth ? next : null };
}

/** "outubro de 2026". */
export function monthName(month: string): string {
  const parts = monthParts(month);
  return parts ? `${MONTHS[parts.index]} de ${parts.year}` : month;
}

/** "set", ou "out/2025" quando o ano é outro. */
export function monthShort(month: string, referenceMonth?: string): string {
  const parts = monthParts(month);
  if (!parts) return month;
  const sameYear = referenceMonth ? referenceMonth.slice(0, 4) === month.slice(0, 4) : true;
  return sameYear ? MONTHS_SHORT[parts.index] : `${MONTHS_SHORT[parts.index]}/${parts.year}`;
}

/** Cabeçalho: "Outubro até agora" e "27 de 31 dias · fechamento previsto em" no mês atual. */
export function managementHeading(data: Pick<ManagementMonth, "month" | "isCurrent" | "today" | "daysInMonth" | "daysElapsed">): { title: string; detail: string; showForecast: boolean } {
  const parts = monthParts(data.month);
  const name = parts ? capitalize(MONTHS[parts.index]) : data.month;
  if (data.isCurrent) {
    return { title: `${name} até agora`, detail: `${data.daysElapsed} de ${data.daysInMonth} dias · fechamento previsto em`, showForecast: true };
  }
  const title = `${name} de ${parts?.year ?? ""}`.trim();
  if (data.month < data.today.slice(0, 7)) return { title, detail: `Mês fechado · ${data.daysInMonth} dias`, showForecast: false };
  return { title, detail: "Só noites já reservadas", showForecast: false };
}

const signed = (value: number, text: string) => `${value > 0 ? "+" : value < 0 ? MINUS : ""}${text}`;

/** "+8,4% vs set". Sem base, sem nota. */
export function relativeChangeNote(current: number | null, previous: number | null, label: string): string | null {
  if (current === null || previous === null) return null;
  const change = monthChange(current, previous);
  if (change === null) return null;
  const rounded = Math.round(change * 1000) / 10;
  return `${signed(rounded, `${decimal(Math.abs(rounded), 1)}%`)}${label ? ` vs ${label}` : ""}`;
}

/** "+4 pp vs 2025". */
export function pointsChangeNote(current: number, previous: number | null, label: string): string | null {
  if (previous === null || !Number.isFinite(current) || !Number.isFinite(previous)) return null;
  const rounded = Math.round(current - previous);
  return `${signed(rounded, `${Math.abs(rounded)} pp`)} vs ${label}`;
}

/** "+R$ 18" ou "−R$ 35". */
export function moneyChangeNote(change: number | null): string | null {
  if (change === null || !Number.isFinite(change)) return null;
  const rounded = Math.round(change);
  return signed(rounded, `R$ ${Math.abs(rounded).toLocaleString("pt-BR")}`);
}

/** "R$ 3.387": valor inteiro com separador de milhar, para tabela e legenda. */
export function formatWholeCurrency(value: number): string {
  const rounded = Math.round(value);
  return `${rounded < 0 ? MINUS : ""}R$ ${Math.abs(rounded).toLocaleString("pt-BR")}`;
}

const CHART_STEPS = [100, 200, 250, 500, 1000, 2000, 2500, 5000, 10_000, 20_000, 25_000, 50_000, 100_000];

/** Escala do gráfico em 3 faixas iguais que cobrem o maior valor: 0, 2 mil, 4 mil, 6 mil. */
export function chartScale(maxValue: number): { max: number; ticks: number[] } {
  const target = Math.max(0, maxValue) / 3;
  const step = CHART_STEPS.find((candidate) => candidate >= target) ?? Math.ceil(target / 100_000) * 100_000;
  return { max: step * 3, ticks: [step * 3, step * 2, step, 0] };
}

/** "6 mil", "2,5 mil", "500", "0". */
export function formatTick(value: number): string {
  if (value >= 1000) return `${decimal(value / 1000, value % 1000 === 0 ? 0 : 1)} mil`;
  return String(value);
}

/** "15 dez". */
export function formatDayMonth(civilDate: string): string {
  const [, month, day] = civilDate.split("-").map(Number);
  return `${day} ${MONTHS_SHORT[month - 1] ?? ""}`.trim();
}

const WEEKDAYS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];

function weekday(civilDate: string): number {
  const [year, month, day] = civilDate.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day)).getUTCDay();
}

/** Cabeçalho do calendário começando no dia da semana de hoje (o canvas abre numa terça). */
export function bookedAheadWeekdays(from: string): string[] {
  const start = weekday(from);
  return Array.from({ length: 7 }, (_, offset) => WEEKDAYS[(start + offset) % 7]);
}

/** Rótulo da célula: "27 out" no primeiro dia e no dia 1 de cada mês, só o número nos outros. */
export function bookedAheadLabel(civilDate: string, index: number): string {
  const day = Number(civilDate.slice(8, 10));
  return index === 0 || day === 1 ? formatDayMonth(civilDate) : String(day);
}

export type AlertTone = "danger" | "warn" | "neutral";

export interface AlertView {
  key: string;
  title: string;
  detail: string;
  value: string;
  tone: AlertTone;
  href: string | null;
}

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/** Texto de cada alerta de "Merece sua atenção", na ordem em que o backend manda. */
export function alertView(alert: AttentionAlert): AlertView {
  switch (alert.kind) {
    case "weak-month": {
      const name = capitalize(monthName(alert.month).split(" de ")[0]);
      if (alert.difference !== null && alert.previousYearMonth) {
        const points = Math.round(Math.abs(alert.difference));
        const year = alert.previousYearMonth.slice(0, 4);
        return {
          key: "weak-month",
          title: `${name} ${points} pp abaixo de ${year}`,
          detail: `${decimal(Math.round(alert.occupancy), 0)}% já reservado · ajustar tarifas`,
          value: `${MINUS}${points} pp`,
          tone: "danger",
          href: alert.href,
        };
      }
      return {
        key: "weak-month",
        title: `${name} abaixo de ${alert.threshold}%`,
        detail: "Ocupação já reservada · ajustar tarifas",
        value: `${decimal(Math.round(alert.occupancy), 0)}%`,
        tone: "danger",
        href: alert.href,
      };
    }
    case "overdue":
      return {
        key: "overdue",
        title: `${formatWholeCurrency(alert.amount)} vencidos em ${plural(alert.reservations.length, "reserva", "reservas")}`,
        detail: `A mais antiga desde ${formatDayMonth(alert.oldestCheckOut)}`,
        value: formatWholeCurrency(alert.amount),
        tone: "danger",
        href: null,
      };
    case "rate-drop":
      return {
        key: "rate-drop",
        title: `Diária do ${alert.categoryName} caiu ${formatWholeCurrency(Math.abs(alert.change))}`,
        detail:
          alert.discountedReservations > 0
            ? `Desconto ou preço manual em ${plural(alert.discountedReservations, "reserva", "reservas")}`
            : "Sem desconto manual no mês",
        value: moneyChangeNote(alert.change) ?? "",
        tone: "warn",
        href: alert.href,
      };
    case "season":
      return {
        key: "season",
        title: `Tarifa sazonal começa ${formatDayMonth(alert.from)}`,
        detail: `${alert.catalogName ? `${alert.catalogName} · ` : ""}${decimal(Math.round(alert.soldShare), 0)}% das noites já vendidas`,
        value: `${decimal(Math.round(alert.soldShare), 0)}%`,
        tone: "neutral",
        href: alert.href,
      };
  }
}

export function exportFileName(month: string): string {
  return `gestao-${month}.csv`;
}
