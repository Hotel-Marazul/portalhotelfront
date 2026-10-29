import { formatHotelDate } from "../../utils/reservation.js";
import {
  addCivilDays,
  daysInMonth,
  monthEndExclusive,
  monthOf,
  monthStart,
  nightTotalsByDay,
  occupancyBand,
  periodMetrics,
  roundMoney,
  roundRate,
  shiftMonth,
  sumNightTotals,
  type PeriodMetrics
} from "./management-metrics.js";
import {
  balances,
  firstReservationMonth,
  operationalRoomsByCategory,
  revenueGoal,
  saveRevenueGoal,
  staysBetween,
  upcomingSeason,
  type CategoryRooms,
  type StayRow
} from "./management.queries.js";

/** Até quantos meses à frente do atual a Gestão navega. */
export const MONTHS_AHEAD = 12;

/** Dias do calendário de já reservado, a partir de hoje. */
export const BOOKED_AHEAD_DAYS = 35;

/** Sem ano anterior, o próximo mês é fraco abaixo desta ocupação reservada (%). */
export const WEAK_MONTH_OCCUPANCY = 50;
/** Queda mínima da diária média de uma categoria, em reais, para virar alerta. */
export const RATE_DROP_ALERT = 20;
/** Quantos dias à frente a Gestão avisa do início de uma tarifa sazonal. */
export const SEASON_NOTICE_DAYS = 60;
/** Sem fim cadastrado, quantos dias da tarifa sazonal entram na conta de noites vendidas. */
export const SEASON_DEFAULT_DAYS = 30;

export interface MonthRange {
  today: string;
  currentMonth: string;
  firstMonth: string;
  lastMonth: string;
}

export async function monthRange(): Promise<MonthRange> {
  const today = formatHotelDate(new Date());
  const currentMonth = monthOf(today);
  const first = await firstReservationMonth();
  return {
    today,
    currentMonth,
    firstMonth: first && first < currentMonth ? first : currentMonth,
    lastMonth: shiftMonth(currentMonth, MONTHS_AHEAD)
  };
}

interface MonthNumbers {
  month: string;
  stays: StayRow[];
  /** Todos os dias do mês, para a série e o fechamento previsto. */
  days: Map<string, { revenue: number; roomNights: number }>;
  /** Fim (exclusivo) e tamanho do corte dos indicadores: o mês inteiro, ou até hoje no mês atual. */
  until: string;
  cutDays: number;
  metrics: PeriodMetrics;
}

async function monthNumbers(month: string, rooms: number, cutDays = daysInMonth(month)): Promise<MonthNumbers> {
  const from = monthStart(month);
  const stays = await staysBetween(from, monthEndExclusive(month));
  const days = nightTotalsByDay(stays, from, monthEndExclusive(month));
  const cut = Math.min(cutDays, daysInMonth(month));
  const until = addCivilDays(from, cut);
  const counted = [...days.entries()].filter(([date]) => date < until).map(([, totals]) => totals);
  return { month, stays, days, until, cutDays: cut, metrics: periodMetrics(sumNightTotals(counted), rooms, cut) };
}

/** Comparação só existe se o mês teve alguma noite vendida; os números seguem o mesmo corte do mês comparado. */
function comparison(numbers: MonthNumbers) {
  if (![...numbers.days.values()].some((day) => day.roomNights > 0)) return null;
  const { revenue, occupancy, averageDailyRate, revpar } = numbers.metrics;
  return { month: numbers.month, days: numbers.cutDays, revenue, occupancy, averageDailyRate, revpar };
}

function categoryRows(categories: CategoryRooms[], current: MonthNumbers, previous: MonthNumbers) {
  return categories.map((category) => {
    const own = (stays: StayRow[]) => stays.filter((stay) => stay.categoryId === category.id);
    const currentStays = own(current.stays).filter((stay) => stay.checkIn < current.until);
    const metrics = periodMetrics(
      sumNightTotals(nightTotalsByDay(currentStays, monthStart(current.month), current.until).values()),
      category.rooms,
      current.cutDays
    );
    const before = periodMetrics(
      sumNightTotals(nightTotalsByDay(own(previous.stays), monthStart(previous.month), previous.until).values()),
      category.rooms,
      previous.cutDays
    );
    return {
      id: category.id,
      name: category.name,
      rooms: category.rooms,
      occupancy: metrics.occupancy,
      roomNights: metrics.roomNights,
      averageDailyRate: metrics.averageDailyRate,
      previousAverageDailyRate: before.averageDailyRate,
      averageDailyRateChange:
        metrics.averageDailyRate !== null && before.averageDailyRate !== null
          ? roundMoney(metrics.averageDailyRate - before.averageDailyRate)
          : null,
      revpar: metrics.revpar,
      revenue: metrics.revenue,
      discountedReservations: currentStays.filter((stay) => stay.discounted).length
    };
  });
}

/**
 * Dias que os indicadores contam em `month` quando o mês aberto é `opened`: no mês atual param
 * em hoje, e os meses comparados param no mesmo dia; fora disso, o mês inteiro.
 */
function indicatorDays(month: string, opened: string, today: string) {
  return opened === monthOf(today) ? Number(today.slice(8, 10)) : daysInMonth(month);
}

export async function monthReport(month: string, range: MonthRange) {
  const categories = await operationalRoomsByCategory();
  const rooms = categories.reduce((total, category) => total + category.rooms, 0);
  const cut = (target: string) => indicatorDays(target, month, range.today);
  const [current, previous, lastYear] = await Promise.all([
    monthNumbers(month, rooms, cut(month)),
    monthNumbers(shiftMonth(month, -1), rooms, cut(shiftMonth(month, -1))),
    monthNumbers(shiftMonth(month, -12), rooms, cut(shiftMonth(month, -12)))
  ]);
  const previousYear = comparison(lastYear);
  const lastYearByDay = [...lastYear.days.values()];

  let realized = 0;
  let forecast = 0;
  const days = [...current.days.entries()].map(([date, totals], index) => {
    const isRealized = date <= range.today;
    if (isRealized) realized += totals.revenue;
    forecast += totals.revenue;
    return {
      date,
      revenue: roundMoney(totals.revenue),
      realized: isRealized,
      roomNights: totals.roomNights,
      occupancy: rooms > 0 ? roundRate((totals.roomNights / rooms) * 100) : 0,
      previousYearRevenue: previousYear && lastYearByDay[index] ? roundMoney(lastYearByDay[index].revenue) : null
    };
  });

  const owed = await balances(current.stays.map((stay) => stay.id));
  const toReceive = roundMoney(owed.reduce((total, row) => total + row.balance, 0));
  const overdue = roundMoney(owed.filter((row) => row.overdue).reduce((total, row) => total + row.balance, 0));
  const goal = await revenueGoal(month);
  const isCurrent = month === range.currentMonth;

  return {
    month,
    today: range.today,
    firstMonth: range.firstMonth,
    lastMonth: range.lastMonth,
    isCurrent,
    daysInMonth: daysInMonth(month),
    daysElapsed: isCurrent ? current.cutDays : null,
    kpis: {
      ...current.metrics,
      rooms,
      realized: roundMoney(realized),
      booked: roundMoney(forecast - realized),
      forecast: roundMoney(forecast),
      toReceive,
      overdue
    },
    previousMonth: comparison(previous),
    previousYear,
    goal: goal === null ? null : { amount: goal, daily: roundMoney(goal / daysInMonth(month)) },
    days,
    categories: categoryRows(categories, current, previous)
  };
}

export async function updateRevenueGoal(month: string, amount: number | null, userId: string | null) {
  await saveRevenueGoal(month, amount, userId);
  const goal = await revenueGoal(month);
  return { month, goal: goal === null ? null : { amount: goal, daily: roundMoney(goal / daysInMonth(month)) } };
}

export async function bookedAhead() {
  const today = formatHotelDate(new Date());
  const end = addCivilDays(today, BOOKED_AHEAD_DAYS);
  const categories = await operationalRoomsByCategory();
  const rooms = categories.reduce((total, category) => total + category.rooms, 0);
  const totals = nightTotalsByDay(await staysBetween(today, end), today, end);
  const days = [...totals.entries()].map(([date, day]) => {
    const occupancy = rooms > 0 ? roundRate((day.roomNights / rooms) * 100) : 0;
    return { date, roomNights: day.roomNights, occupancy, band: occupancyBand(occupancy) };
  });
  const sold = days.reduce((total, day) => total + day.roomNights, 0);
  return {
    from: today,
    toExclusive: end,
    rooms,
    average: rooms > 0 ? roundRate((sold / (rooms * BOOKED_AHEAD_DAYS)) * 100) : 0,
    days
  };
}

export async function attention() {
  const today = formatHotelDate(new Date());
  const currentMonth = monthOf(today);
  const nextMonth = shiftMonth(currentMonth, 1);
  const categories = await operationalRoomsByCategory();
  const rooms = categories.reduce((total, category) => total + category.rooms, 0);
  const cut = indicatorDays(currentMonth, currentMonth, today);
  const [current, previous, next, nextLastYear, owed, season] = await Promise.all([
    monthNumbers(currentMonth, rooms, cut),
    monthNumbers(shiftMonth(currentMonth, -1), rooms, cut),
    monthNumbers(nextMonth, rooms),
    monthNumbers(shiftMonth(nextMonth, -12), rooms),
    balances(null),
    upcomingSeason(today, addCivilDays(today, SEASON_NOTICE_DAYS))
  ]);
  const alerts: Array<Record<string, unknown>> = [];

  const previousYearOccupancy = nextLastYear.metrics.roomNights > 0 ? nextLastYear.metrics.occupancy : null;
  const nextOccupancy = next.metrics.occupancy;
  if (previousYearOccupancy !== null ? nextOccupancy < previousYearOccupancy : nextOccupancy < WEAK_MONTH_OCCUPANCY) {
    alerts.push({
      kind: "weak-month",
      month: nextMonth,
      occupancy: nextOccupancy,
      previousYearMonth: previousYearOccupancy === null ? null : nextLastYear.month,
      previousYearOccupancy,
      difference: previousYearOccupancy === null ? null : roundRate(nextOccupancy - previousYearOccupancy),
      threshold: WEAK_MONTH_OCCUPANCY,
      href: "/categoria"
    });
  }

  const overdue = owed.filter((row) => row.overdue);
  if (overdue.length > 0) {
    alerts.push({
      kind: "overdue",
      amount: roundMoney(overdue.reduce((total, row) => total + row.balance, 0)),
      reservations: overdue.map((row) => ({
        id: row.id,
        balance: roundMoney(row.balance),
        checkOut: row.checkOut,
        clientName: row.clientName,
        roomNumber: row.roomNumber
      })),
      oldestCheckOut: overdue[0].checkOut
    });
  }

  const drop = categoryRows(categories, current, previous)
    .filter((row) => row.averageDailyRateChange !== null && row.averageDailyRateChange <= -RATE_DROP_ALERT)
    .sort((a, b) => (a.averageDailyRateChange ?? 0) - (b.averageDailyRateChange ?? 0))[0];
  if (drop) {
    alerts.push({
      kind: "rate-drop",
      categoryId: drop.id,
      categoryName: drop.name,
      change: drop.averageDailyRateChange,
      averageDailyRate: drop.averageDailyRate,
      discountedReservations: drop.discountedReservations,
      href: "/categoria"
    });
  }

  if (season) {
    const until = season.until ?? addCivilDays(season.from, SEASON_DEFAULT_DAYS);
    const seasonRooms = categories.filter((category) => season.categoryIds.includes(category.id));
    const seasonRoomCount = seasonRooms.reduce((total, category) => total + category.rooms, 0);
    const stays = (await staysBetween(season.from, until)).filter((stay) => season.categoryIds.includes(stay.categoryId));
    const sold = sumNightTotals(nightTotalsByDay(stays, season.from, until).values()).roomNights;
    const nights = civilDayCount(season.from, until);
    alerts.push({
      kind: "season",
      from: season.from,
      until,
      catalogName: season.catalogName,
      soldShare: seasonRoomCount > 0 ? roundRate((sold / (seasonRoomCount * nights)) * 100) : 0,
      href: "/categoria"
    });
  }

  return { today, alerts };
}

function civilDayCount(from: string, toExclusive: string) {
  return Math.round((Date.parse(`${toExclusive}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}
