import { formatHotelDate } from "../../utils/reservation.js";
import {
  addCivilDays,
  dailyGoals,
  daysInMonth,
  granularity,
  monthEndExclusive,
  monthOf,
  monthStart,
  nightTotalsByDay,
  occupancyBand,
  periodDayCount,
  periodGroups,
  periodMetrics,
  periodMonths,
  previousPeriod,
  roundMoney,
  roundRate,
  shiftMonth,
  shiftYear,
  sumNightTotals,
  type PeriodMetrics
} from "./management-metrics.js";
import {
  balances,
  firstReservationMonth,
  operationalRoomsByCategory,
  revenueGoal,
  revenueGoals,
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

export interface PeriodRange {
  today: string;
  currentMonth: string;
  firstMonth: string;
  lastMonth: string;
  /** Primeiro e último dia que um período pode ter: o dia 1 do mês da primeira reserva e 12 meses depois de hoje. */
  firstDay: string;
  lastDay: string;
}

export async function periodRange(): Promise<PeriodRange> {
  const today = formatHotelDate(new Date());
  const currentMonth = monthOf(today);
  const first = await firstReservationMonth();
  const firstMonth = first && first < currentMonth ? first : currentMonth;
  return {
    today,
    currentMonth,
    firstMonth,
    lastMonth: shiftMonth(currentMonth, MONTHS_AHEAD),
    firstDay: monthStart(firstMonth),
    lastDay: shiftYear(today, 1)
  };
}

interface PeriodNumbers {
  from: string;
  to: string;
  stays: StayRow[];
  /** Todos os dias do período, para a série e o fechamento previsto. */
  days: Map<string, { revenue: number; roomNights: number }>;
  /** Fim (exclusivo) e tamanho do corte dos indicadores: o período inteiro, ou até hoje. */
  until: string;
  cutDays: number;
  metrics: PeriodMetrics;
}

async function periodNumbers(from: string, to: string, rooms: number, cutDays = periodDayCount(from, to)): Promise<PeriodNumbers> {
  const end = addCivilDays(to, 1);
  const stays = await staysBetween(from, end);
  const days = nightTotalsByDay(stays, from, end);
  const cut = Math.min(cutDays, periodDayCount(from, to));
  const until = addCivilDays(from, cut);
  const counted = [...days.entries()].filter(([date]) => date < until).map(([, totals]) => totals);
  return { from, to, stays, days, until, cutDays: cut, metrics: periodMetrics(sumNightTotals(counted), rooms, cut) };
}

function monthNumbers(month: string, rooms: number, cutDays = daysInMonth(month)) {
  return periodNumbers(monthStart(month), addCivilDays(monthEndExclusive(month), -1), rooms, cutDays);
}

/** Comparação só existe se o período teve alguma noite vendida; os números seguem o mesmo corte do período aberto. */
function comparison(numbers: PeriodNumbers) {
  if (![...numbers.days.values()].some((day) => day.roomNights > 0)) return null;
  const { revenue, occupancy, averageDailyRate, revpar } = numbers.metrics;
  return { from: numbers.from, to: numbers.to, days: numbers.cutDays, revenue, occupancy, averageDailyRate, revpar };
}

function categoryRows(categories: CategoryRooms[], current: PeriodNumbers, previous: PeriodNumbers) {
  return categories.map((category) => {
    const own = (stays: StayRow[]) => stays.filter((stay) => stay.categoryId === category.id);
    const currentStays = own(current.stays).filter((stay) => stay.checkIn < current.until);
    const metrics = periodMetrics(
      sumNightTotals(nightTotalsByDay(currentStays, current.from, current.until).values()),
      category.rooms,
      current.cutDays
    );
    const before = periodMetrics(
      sumNightTotals(nightTotalsByDay(own(previous.stays), previous.from, previous.until).values()),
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

/** O mês civil que o período cobre inteiro, ou null. */
function wholeMonth(from: string, to: string): string | null {
  const month = monthOf(from);
  return from === monthStart(month) && to === addCivilDays(monthEndExclusive(month), -1) ? month : null;
}

export async function periodReport(from: string, to: string, range: PeriodRange) {
  const categories = await operationalRoomsByCategory();
  const rooms = categories.reduce((total, category) => total + category.rooms, 0);
  const length = periodDayCount(from, to);
  const includesToday = from <= range.today && range.today <= to;
  // Se o período contém hoje, os indicadores param em hoje, e as comparações no mesmo número de dias.
  const cut = includesToday ? periodDayCount(from, range.today) : length;
  // Mês inteiro compara com o mês anterior inteiro; outro período, com os mesmos dias logo antes.
  const month = wholeMonth(from, to);
  const before = month
    ? { from: monthStart(shiftMonth(month, -1)), to: addCivilDays(monthStart(month), -1) }
    : previousPeriod(from, to);
  const [current, previous, lastYear, goals] = await Promise.all([
    periodNumbers(from, to, rooms, cut),
    // Sem hoje no período, os comparados contam inteiros (setembro inteiro contra agosto inteiro).
    periodNumbers(before.from, before.to, rooms, includesToday ? cut : undefined),
    periodNumbers(shiftYear(from, -1), shiftYear(to, -1), rooms, includesToday ? cut : undefined),
    revenueGoals(periodMonths(from, to))
  ]);
  const previousYear = comparison(lastYear);
  const lastYearDays = [...lastYear.days.values()];
  const goalByDay = dailyGoals(from, to, goals);

  const dates = [...current.days.keys()];
  const daily = dates.map((date) => {
    const totals = current.days.get(date)!;
    return {
      date,
      revenue: roundMoney(totals.revenue),
      realized: date <= range.today,
      roomNights: totals.roomNights,
      occupancy: rooms > 0 ? roundRate((totals.roomNights / rooms) * 100) : 0
    };
  });

  const unit = granularity(length);
  const groups = periodGroups(from, to, unit).map((group) => {
    let realized = 0;
    let booked = 0;
    let roomNights = 0;
    let lastYearRevenue = 0;
    let goal = 0;
    dates.forEach((date, index) => {
      if (date < group.start || date > group.end) return;
      const totals = current.days.get(date)!;
      if (date <= range.today) realized += totals.revenue;
      else booked += totals.revenue;
      roomNights += totals.roomNights;
      lastYearRevenue += lastYearDays[index]?.revenue ?? 0;
      goal += goalByDay?.get(date) ?? 0;
    });
    return {
      start: group.start,
      end: group.end,
      realized: roundMoney(realized),
      booked: roundMoney(booked),
      roomNights,
      previousYearRevenue: previousYear ? roundMoney(lastYearRevenue) : null,
      goal: goalByDay ? roundMoney(goal) : null
    };
  });

  const realized = daily.filter((day) => day.realized).reduce((total, day) => total + day.revenue, 0);
  const forecast = daily.reduce((total, day) => total + day.revenue, 0);
  const owed = await balances(current.stays.map((stay) => stay.id));
  const toReceive = roundMoney(owed.reduce((total, row) => total + row.balance, 0));
  const overdue = roundMoney(owed.filter((row) => row.overdue).reduce((total, row) => total + row.balance, 0));
  const goalMonth = month;

  return {
    from,
    to,
    today: range.today,
    firstDay: range.firstDay,
    lastDay: range.lastDay,
    days: length,
    includesToday,
    daysElapsed: includesToday ? cut : null,
    granularity: unit,
    kpis: {
      ...current.metrics,
      rooms,
      realized: roundMoney(realized),
      booked: roundMoney(forecast - realized),
      forecast: roundMoney(forecast),
      toReceive,
      overdue
    },
    previousPeriod: comparison(previous),
    previousYear,
    goal: goalByDay ? roundMoney([...goalByDay.values()].reduce((total, value) => total + value, 0)) : null,
    goalMonth,
    monthlyGoal: goalMonth ? goals.get(goalMonth) ?? null : null,
    groups,
    daily,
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
  // Os indicadores do mês atual param em hoje, e o mês anterior no mesmo dia.
  const cut = Number(today.slice(8, 10));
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
      previousYearMonth: previousYearOccupancy === null ? null : monthOf(nextLastYear.from),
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
