// Regras puras da Gestão, testadas em tests/gestao-data.test.mjs.

const MONTHS = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const MINUS = "−";

const decimal = (value: number, digits: number) =>
  value.toLocaleString("pt-BR", { minimumFractionDigits: digits, maximumFractionDigits: digits });

/** Variação relativa entre dois meses. Sem base no mês anterior, não há comparação. */
export function monthChange(current: number, previous: number): number | null {
  if (!Number.isFinite(current) || !Number.isFinite(previous) || previous <= 0) return null;
  return (current - previous) / previous;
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

export function formatRate(rate: number): string {
  return `${decimal(Math.round(rate), 0)}%`;
}

// Respostas de /api/management/*.

export interface PeriodComparison {
  from: string;
  to: string;
  days: number;
  revenue: number;
  occupancy: number;
  averageDailyRate: number | null;
  revpar: number | null;
}

export type Granularity = "day" | "week" | "month";

export interface ManagementGroup {
  start: string;
  end: string;
  realized: number;
  booked: number;
  roomNights: number;
  previousYearRevenue: number | null;
  goal: number | null;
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

export interface ManagementPeriod {
  from: string;
  to: string;
  today: string;
  firstDay: string;
  lastDay: string;
  days: number;
  includesToday: boolean;
  daysElapsed: number | null;
  granularity: Granularity;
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
  previousPeriod: PeriodComparison | null;
  previousYear: PeriodComparison | null;
  goal: number | null;
  goalMonth: string | null;
  monthlyGoal: number | null;
  groups: ManagementGroup[];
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

const CHART_STEPS = [100, 200, 250, 500, 1000, 2000, 2500, 5000, 10_000, 20_000, 25_000, 50_000, 100_000, 200_000, 250_000, 500_000];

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

// ---- Período [from, to], com as duas pontas incluídas ----

const CIVIL_DATE = /^\d{4}-\d{2}-\d{2}$/;
/** Maior período que o backend aceita, em dias. */
export const MAX_PERIOD_DAYS = 366;

function civil(date: Date): string {
  return `${date.getUTCFullYear()}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-${String(date.getUTCDate()).padStart(2, "0")}`;
}

export function addDays(value: string, days: number): string {
  const [year, month, day] = value.split("-").map(Number);
  return civil(new Date(Date.UTC(year, month - 1, day + days)));
}

export function isCivilDate(value: string | null | undefined): value is string {
  return !!value && CIVIL_DATE.test(value) && addDays(value, 0) === value;
}

/** Dias de [from, to], contando as duas pontas. */
export function periodLength(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000) + 1;
}

export function monthBounds(month: string): { from: string; to: string } {
  return { from: `${month}-01`, to: addDays(`${shiftMonth(month, 1)}-01`, -1) };
}

/** Mês civil coberto inteiro pelo período, ou null. */
export function wholeMonthOf(from: string, to: string): string | null {
  const bounds = monthBounds(from.slice(0, 7));
  return bounds.from === from && bounds.to === to ? from.slice(0, 7) : null;
}

/**
 * Período da URL: `?de=&ate=`; o `?mes=` antigo vira o mês inteiro. Sem parâmetro válido, o mês atual.
 * Os limites de primeira reserva e de 12 meses à frente ficam com o backend, que responde 400 fora deles.
 */
export function resolvePeriodParams(params: { de?: string | null; ate?: string | null; mes?: string | null }, today: string): { from: string; to: string } {
  const { de, ate, mes } = params;
  if (isCivilDate(de) && isCivilDate(ate) && de <= ate && periodLength(de, ate) <= MAX_PERIOD_DAYS) return { from: de, to: ate };
  if (mes && MONTH_PARAM.test(mes)) return monthBounds(mes);
  return monthBounds(today.slice(0, 7));
}

export interface PeriodPreset {
  key: string;
  label: string;
  from: string;
  to: string;
}

/** Atalhos do seletor de período. */
export function periodPresets(today: string): PeriodPreset[] {
  const month = today.slice(0, 7);
  const year = today.slice(0, 4);
  return [
    { key: "this-month", label: "Este mês", ...monthBounds(month) },
    { key: "last-month", label: "Mês passado", ...monthBounds(shiftMonth(month, -1)) },
    { key: "last-30", label: "Últimos 30 dias", from: addDays(today, -29), to: today },
    { key: "this-year", label: "Este ano", from: `${year}-01-01`, to: `${year}-12-31` },
  ];
}

/** "1 out – 31 out 2026", ou "15 dez 2025 – 10 jan 2026" quando muda o ano. */
export function formatPeriod(from: string, to: string): string {
  if (from === to) return `${formatDayMonth(from)} ${from.slice(0, 4)}`;
  if (from.slice(0, 4) === to.slice(0, 4)) return `${formatDayMonth(from)} – ${formatDayMonth(to)} ${to.slice(0, 4)}`;
  return `${formatDayMonth(from)} ${from.slice(0, 4)} – ${formatDayMonth(to)} ${to.slice(0, 4)}`;
}

/** Cabeçalho: "Outubro até agora" e "27 de 31 dias · fechamento previsto em" quando o período contém hoje. */
export function periodHeading(data: Pick<ManagementPeriod, "from" | "to" | "today" | "days" | "includesToday" | "daysElapsed">): { title: string; detail: string; showForecast: boolean } {
  const month = wholeMonthOf(data.from, data.to);
  const year = data.from.endsWith("-01-01") && data.to === `${data.from.slice(0, 4)}-12-31` ? data.from.slice(0, 4) : null;
  const name = month ? capitalize(MONTHS[Number(month.slice(5, 7)) - 1]) : year;
  if (data.includesToday) {
    return {
      title: name ? `${name} até agora` : `${formatPeriod(data.from, data.to)}`,
      detail: `${data.daysElapsed} de ${data.days} dias · fechamento previsto em`,
      showForecast: true,
    };
  }
  const title = month && name ? `${name} de ${data.from.slice(0, 4)}` : year ?? formatPeriod(data.from, data.to);
  if (data.to < data.today) return { title, detail: `${month ? "Mês fechado" : year ? "Ano fechado" : "Período fechado"} · ${data.days} dias`, showForecast: false };
  return { title, detail: "Só noites já reservadas", showForecast: false };
}

/** Rótulo da comparação nas notas: "set" se o período anterior é um mês inteiro; senão "período anterior". */
export function previousPeriodLabel(previous: Pick<PeriodComparison, "from" | "to">, from: string): string {
  const month = wholeMonthOf(previous.from, previous.to);
  return month ? monthShort(month, from.slice(0, 7)) : "período anterior";
}

export function chartTitle(granularity: Granularity): string {
  return granularity === "day" ? "Receita por dia" : granularity === "week" ? "Receita por semana" : "Receita por mês";
}

/** Rótulo do eixo: dia 1, 8, 15… no mês; a cada 7 dias em outro período; semana a semana alternada; todo mês. */
export function groupAxisLabel(group: Pick<ManagementGroup, "start">, granularity: Granularity, index: number, monthAligned: boolean): string {
  if (granularity === "month") return MONTHS_SHORT[Number(group.start.slice(5, 7)) - 1];
  if (granularity === "week") return index % 2 === 0 ? formatDayMonth(group.start) : "";
  const day = Number(group.start.slice(8, 10));
  if (monthAligned) return [1, 8, 15, 22, 29].includes(day) ? String(day) : "";
  return index % 7 === 0 ? formatDayMonth(group.start) : "";
}

export function groupTitle(group: Pick<ManagementGroup, "start" | "end">, granularity: Granularity): string {
  if (granularity === "day") return formatDayMonth(group.start);
  if (granularity === "month") return monthName(group.start.slice(0, 7));
  return `${formatDayMonth(group.start)} – ${formatDayMonth(group.end)}`;
}

/** Semanas do calendário do seletor, de domingo a sábado; dias de fora do mês ficam null. */
export function calendarWeeks(month: string): Array<Array<string | null>> {
  const { from, to } = monthBounds(month);
  const weeks: Array<Array<string | null>> = [];
  let week: Array<string | null> = Array.from({ length: weekday(from) }, () => null);
  for (let day = from; day <= to; day = addDays(day, 1)) {
    week.push(day);
    if (week.length === 7) {
      weeks.push(week);
      week = [];
    }
  }
  if (week.length > 0) weeks.push([...week, ...Array.from({ length: 7 - week.length }, () => null)]);
  return weeks;
}

export function exportFileName(from: string, to: string): string {
  return `gestao-${from}-a-${to}.csv`;
}
