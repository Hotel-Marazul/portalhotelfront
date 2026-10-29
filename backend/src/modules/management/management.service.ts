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
  type CategoryRooms,
  type StayRow
} from "./management.queries.js";

/** Até quantos meses à frente do atual a Gestão navega. */
export const MONTHS_AHEAD = 12;

/** Dias do calendário de já reservado, a partir de hoje. */
export const BOOKED_AHEAD_DAYS = 35;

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
  days: Map<string, { revenue: number; roomNights: number }>;
  metrics: PeriodMetrics;
}

async function monthNumbers(month: string, rooms: number): Promise<MonthNumbers> {
  const from = monthStart(month);
  const to = monthEndExclusive(month);
  const stays = await staysBetween(from, to);
  const days = nightTotalsByDay(stays, from, to);
  return { month, stays, days, metrics: periodMetrics(sumNightTotals(days.values()), rooms, daysInMonth(month)) };
}

function comparison(numbers: MonthNumbers) {
  if (numbers.metrics.roomNights === 0) return null;
  const { revenue, occupancy, averageDailyRate, revpar } = numbers.metrics;
  return { month: numbers.month, revenue, occupancy, averageDailyRate, revpar };
}

function categoryRows(categories: CategoryRooms[], current: MonthNumbers, previous: MonthNumbers) {
  const days = daysInMonth(current.month);
  const previousDays = daysInMonth(previous.month);
  return categories.map((category) => {
    const own = (stays: StayRow[]) => stays.filter((stay) => stay.categoryId === category.id);
    const from = monthStart(current.month);
    const metrics = periodMetrics(
      sumNightTotals(nightTotalsByDay(own(current.stays), from, monthEndExclusive(current.month)).values()),
      category.rooms,
      days
    );
    const before = periodMetrics(
      sumNightTotals(nightTotalsByDay(own(previous.stays), monthStart(previous.month), monthEndExclusive(previous.month)).values()),
      category.rooms,
      previousDays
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
      discountedReservations: own(current.stays).filter((stay) => stay.discounted).length
    };
  });
}

export async function monthReport(month: string, range: MonthRange) {
  const categories = await operationalRoomsByCategory();
  const rooms = categories.reduce((total, category) => total + category.rooms, 0);
  const [current, previous, lastYear] = await Promise.all([
    monthNumbers(month, rooms),
    monthNumbers(shiftMonth(month, -1), rooms),
    monthNumbers(shiftMonth(month, -12), rooms)
  ]);
  const previousYear = comparison(lastYear);
  const lastYearByDay = [...lastYear.days.values()];

  let realized = 0;
  const days = [...current.days.entries()].map(([date, totals], index) => {
    const isRealized = date <= range.today;
    if (isRealized) realized += totals.revenue;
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
    daysElapsed: isCurrent ? Number(range.today.slice(8, 10)) : null,
    kpis: {
      ...current.metrics,
      rooms,
      realized: roundMoney(realized),
      booked: roundMoney(current.metrics.revenue - realized),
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
