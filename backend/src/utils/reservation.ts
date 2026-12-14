import type { RatePlan } from "../modules/rate-plans/rate-plans.schema.js";
import { PricingRule, ReservationGuest } from "../domain/models.js";

const DAY_MS = 24 * 60 * 60 * 1000;
/** Idade mínima de quem completa a diária de casal sem pagar adicional. */
export const COUPLE_MIN_AGE = 12;
const HOTEL_CHECK_IN_HOUR = 14;
const HOTEL_CHECK_OUT_HOUR = 12;
const DATE_ONLY_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
export const HOTEL_TIMEZONE = process.env.HOTEL_TIMEZONE || "America/Sao_Paulo";

function isDateOnlyInput(value: string) {
  return DATE_ONLY_PATTERN.test(value);
}

function getOffsetMilliseconds(instant: Date) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: HOTEL_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hourCycle: "h23"
  }).formatToParts(instant);
  const values = Object.fromEntries(parts.filter((part) => part.type !== "literal").map((part) => [part.type, part.value]));
  const localAsUtc = Date.UTC(
    Number(values.year), Number(values.month) - 1, Number(values.day),
    Number(values.hour), Number(values.minute), Number(values.second)
  );
  return localAsUtc - instant.getTime();
}

function parseDateOnlyInput(value: string, hour: number) {
  const [year, month, day] = value.split("-").map(Number);
  const sourceAsUtc = Date.UTC(year, month - 1, day, hour, 0, 0, 0);
  let parsed = new Date(sourceAsUtc - getOffsetMilliseconds(new Date(sourceAsUtc)));
  // Re-evaluate the offset at the selected local time to also work on a DST boundary.
  parsed = new Date(sourceAsUtc - getOffsetMilliseconds(parsed));
  if (
    Number.isNaN(parsed.getTime()) ||
    formatHotelDate(parsed) !== value
  ) {
    return null;
  }
  return parsed;
}

export function formatHotelDate(value: Date): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: HOTEL_TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).formatToParts(value);
  const entries = Object.fromEntries(parts.filter((part) => part.type !== "literal").map((part) => [part.type, part.value]));
  return `${entries.year}-${entries.month}-${entries.day}`;
}

/** Convert a civil hotel date to an instant without using the host timezone. */
export function hotelCivilDateToUtc(value: string, hour = 0): Date | null {
  if (!DATE_ONLY_PATTERN.test(value) || !Number.isInteger(hour) || hour < 0 || hour > 23) {
    return null;
  }
  return parseDateOnlyInput(value, hour);
}

export function nextHotelCivilDateToUtc(value: string, hour = 0): Date | null {
  const date = hotelCivilDateToUtc(value, hour);
  return date ? addOneCalendarDay(date, hour) : null;
}

export function hotelDayBounds(now = new Date()) {
  const start = hotelCivilDateToUtc(formatHotelDate(now));
  if (!start) return null;
  const end = nextHotelCivilDateToUtc(formatHotelDate(now));
  return end ? { start, end } : null;
}

function addOneCalendarDay(date: Date, hour: number) {
  const [year, month, day] = formatHotelDate(date).split("-").map(Number);
  const nextCalendarDay = new Date(Date.UTC(year, month - 1, day + 1));
  return parseDateOnlyInput(
    `${nextCalendarDay.getUTCFullYear()}-${String(nextCalendarDay.getUTCMonth() + 1).padStart(2, "0")}-${String(nextCalendarDay.getUTCDate()).padStart(2, "0")}`,
    hour
  )!;
}

function startOfTodayLocal(hour: number) {
  return parseDateOnlyInput(formatHotelDate(new Date()), hour)!;
}

export function normalizeReservationDateInput(value: string, boundary: "checkIn" | "checkOut"): Date | null {
  const parsed = isDateOnlyInput(value) ? null : new Date(value);
  const civilDate = isDateOnlyInput(value)
    ? value
    : parsed && !Number.isNaN(parsed.getTime())
      ? formatHotelDate(parsed)
      : null;
  return civilDate
    ? parseDateOnlyInput(civilDate, boundary === "checkIn" ? HOTEL_CHECK_IN_HOUR : HOTEL_CHECK_OUT_HOUR)
    : null;
}

export function resolveReservationStayPeriod(params: {
  checkInRaw?: string;
  checkOutRaw?: string;
  requireCheckIn: boolean;
}) {
  const { checkInRaw, checkOutRaw, requireCheckIn } = params;

  if (!checkInRaw && requireCheckIn) {
    return null;
  }

  const checkInDate = checkInRaw
    ? normalizeReservationDateInput(checkInRaw, "checkIn")
    : startOfTodayLocal(HOTEL_CHECK_IN_HOUR);

  if (!checkInDate) {
    return null;
  }

  const checkOutDate = checkOutRaw ? normalizeReservationDateInput(checkOutRaw, "checkOut") : null;
  if (checkOutRaw && !checkOutDate) {
    return null;
  }

  const normalizedCheckOut =
    checkOutDate ?? addOneCalendarDay(checkInDate, HOTEL_CHECK_OUT_HOUR);

  if (normalizedCheckOut <= checkInDate) {
    return null;
  }

  return {
    checkInDate,
    checkOutDate: normalizedCheckOut
  };
}

export function calculateNights(checkInDate: string, checkOutDate: string): number {
  const start = normalizeReservationDateInput(checkInDate, "checkIn");
  const end = normalizeReservationDateInput(checkOutDate, "checkOut");

  if (!start || !end) {
    return 0;
  }

  const [startYear, startMonth, startDate] = formatHotelDate(start).split("-").map(Number);
  const [endYear, endMonth, endDate] = formatHotelDate(end).split("-").map(Number);
  const startDay = Date.UTC(startYear, startMonth - 1, startDate);
  const endDay = Date.UTC(endYear, endMonth - 1, endDate);

  return Math.max(0, Math.round((endDay - startDay) / DAY_MS));
}

/** Pessoas além da capacidade do quarto, em colchão extra. Cobradas como hóspede adicional. */
export const EXTRA_BED_LIMIT = 2;

export type ReservationRateType = "single" | "couple";
export type ReservationPriceSource = "catalog" | "manual";

export interface ReservationPricingInput {
  checkInDate: string;
  checkOutDate: string;
  guests: ReservationGuest[];
  pricingRules: PricingRule[];
  singlePrice: number | null | undefined;
  couplePrice: number | null | undefined;
  halfBoardPrice?: number | null;
  /** Meia pensão de solteiro; vazio usa a meia pensão de casal. */
  singleHalfBoardPrice?: number | null;
  mealPlan?: "breakfast" | "half_board";
  /** Só informativos: desde 2026-10-27 a reserva vale em qualquer data, com a diária atual da categoria. */
  rateValidFrom?: string | null;
  rateValidUntil?: string | null;
  legacyDailyPrice?: number | null;
  dailyRateOverride?: number;
  discountAmount?: number;
  ratePlan?: RatePlan;
  categoryId?: string;
}

export interface ReservationPricingResult {
  rateType: ReservationRateType;
  dailyRate: number | null;
  baseTotal?: number;
  ratePlan?: { id: string; version: number; name: string; billingMode: "daily" | "package"; validFrom: string | null; validUntil: string | null; categoryId: string; amount: number };
  priceSource: ReservationPriceSource;
  nights: number;
  additionalDailyTotal: number;
  additionalStayTotal?: number;
  mealPlan?: "breakfast" | "half_board";
  subtotal: number;
  discountAmount: number;
  totalPrice: number;
}

function roundMoney(value: number) {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

function ensureMoney(value: number, label: string, allowZero = false) {
  if (!Number.isFinite(value) || (allowZero ? value < 0 : value <= 0)) {
    throw new Error(`${label} deve ser um valor monetário válido.`);
  }

  return roundMoney(value);
}

function calculateStrictNights(checkInDate: string, checkOutDate: string) {
  const start = normalizeReservationDateInput(checkInDate, "checkIn");
  const end = normalizeReservationDateInput(checkOutDate, "checkOut");

  if (!start || !end) {
    throw new Error("As datas da reserva são inválidas.");
  }

  const [startYear, startMonth, startDate] = formatHotelDate(start).split("-").map(Number);
  const [endYear, endMonth, endDate] = formatHotelDate(end).split("-").map(Number);
  const startDay = Date.UTC(startYear, startMonth - 1, startDate);
  const endDay = Date.UTC(endYear, endMonth - 1, endDate);
  const nights = Math.round((endDay - startDay) / DAY_MS);

  if (nights <= 0) {
    throw new Error("A reserva deve ter pelo menos uma noite.");
  }

  return nights;
}

function validateGuestPricingRule(
  guest: ReservationGuest,
  pricingRules: PricingRule[],
  isPaidAdditionalGuest: boolean
) {
  if (!guest.pricingRuleId) {
    if (isPaidAdditionalGuest) {
      throw new Error(`Informe a regra de preço do hóspede adicional ${guest.name}.`);
    }
    return null;
  }

  const rule = pricingRules.find((item) => item.id === guest.pricingRuleId);
  if (!rule) {
    throw new Error("A regra de preço informada não existe.");
  }

  if (guest.age !== null && (guest.age < rule.minAge || guest.age > rule.maxAge)) {
    throw new Error(`A regra de preço selecionada não é compatível com a idade de ${guest.name}.`);
  }

  return rule;
}

/**
 * Acompanhante que completa a diária de casal: o primeiro com 12 anos ou mais.
 * Sem nenhum, a diária é de solteiro e todos os acompanhantes pagam pela regra de idade.
 */
export function includedCompanionIndex(guests: Pick<ReservationGuest, "age">[]): number {
  return guests.findIndex((guest) => guest.age !== null && guest.age >= COUPLE_MIN_AGE);
}

export interface AdditionalGuestCharge {
  name: string;
  age: number | null;
  /** Completa a diária de casal: não paga à parte. */
  included: boolean;
  rule: { name: string; minAge: number; maxAge: number } | null;
  /** Valor por diária (ou por hospedagem, em `per_stay`); 0 quando não paga. */
  amount: number;
  basis: "per_daily" | "per_stay";
}

/**
 * Quanto cada acompanhante paga, pela regra de idade e pela alimentação. É a mesma conta
 * que `calculateReservationPricing` soma, e o resumo da Nova reserva mostra linha a linha.
 */
export function additionalGuestCharges(
  guests: ReservationGuest[],
  pricingRules: PricingRule[],
  mealPlan?: "breakfast" | "half_board"
): AdditionalGuestCharge[] {
  const included = includedCompanionIndex(guests);
  return guests.map((guest, index) => {
    const paid = index !== included;
    const rule = validateGuestPricingRule(guest, pricingRules, paid);
    // `price` é o valor com café; com meia pensão vale `halfBoardPrice` quando cadastrado.
    const rulePrice = rule ? (mealPlan === "half_board" ? rule.halfBoardPrice ?? rule.price : rule.price) : 0;
    const amount = paid && rule ? ensureMoney(rulePrice, "O preço da regra de idade", true) : 0;
    return {
      name: guest.name, age: guest.age, included: !paid,
      rule: rule ? { name: rule.name, minAge: rule.minAge, maxAge: rule.maxAge } : null,
      amount, basis: rule?.billingBasis === "per_stay" ? "per_stay" : "per_daily"
    };
  });
}

/**
 * Calcula a precificação completa de uma reserva.
 *
 * `guests` contém somente os acompanhantes; o cliente principal é sempre a
 * primeira pessoa. O primeiro acompanhante com 12 anos ou mais completa o
 * casal; os demais (e as crianças) são adicionais pagos por regra de idade.
 */
export function calculateReservationPricing(input: ReservationPricingInput): ReservationPricingResult {
  const nights = calculateStrictNights(input.checkInDate, input.checkOutDate);
  const included = includedCompanionIndex(input.guests);
  const rateType: ReservationRateType = included === -1 ? "single" : "couple";
  const catalogDailyRate = input.mealPlan === "half_board"
    ? rateType === "single"
      ? input.singleHalfBoardPrice ?? input.halfBoardPrice ?? null
      : input.halfBoardPrice ?? null
    : rateType === "single"
      ? input.singlePrice ?? input.couplePrice ?? input.legacyDailyPrice ?? null
      : input.couplePrice ?? input.legacyDailyPrice ?? null;
  const plan = input.ratePlan;
  const planRate = plan?.rates.find(r => r.categoryId === input.categoryId && r.mealPlan === (input.mealPlan ?? "breakfast") && r.occupancy === rateType);
  if (plan) {
    if (!plan.active) throw new Error("Esta tarifa está desativada.");
    // Com valor manual (da folha do hotel), o valor cadastrado na tarifa não é obrigatório.
    if (!planRate && input.dailyRateOverride === undefined) throw new Error("Não há valor cadastrado para esta categoria, alimentação e ocupação.");
    const start = formatHotelDate(normalizeReservationDateInput(input.checkInDate, "checkIn")!);
    const end = formatHotelDate(normalizeReservationDateInput(input.checkOutDate, "checkOut")!);
    // A diária especial vale em qualquer data: a recepção decide quando usar. Só o pacote tem datas fixas.
    if (plan.billingMode === "package" && (start !== plan.validFrom || end !== plan.validUntil)) {
      throw new Error("O pacote exige as datas de entrada e saída cadastradas.");
    }
    if (nights < plan.minimumNights) throw new Error(`Esta tarifa exige pelo menos ${plan.minimumNights} noites.`);
  }
  const manual = input.dailyRateOverride !== undefined;
  const priceSource: ReservationPriceSource = manual ? "manual" : "catalog";
  // Valor manual é o total do quarto por noite (no pacote, o total do pacote) para o grupo todo.
  const amount = ensureMoney(input.dailyRateOverride ?? planRate?.amount ?? catalogDailyRate ?? Number.NaN,
    plan ? "A tarifa selecionada" : input.mealPlan === "half_board" ? "A tarifa de meia pensão" : rateType === "single" ? "A tarifa de solteiro" : "A tarifa de casal");
  const dailyRate = plan?.billingMode === "package" ? null : amount;
  const baseTotal = roundMoney(plan?.billingMode === "package" ? amount : amount * nights);

  let additionalDailyTotal = 0;
  let additionalStayTotal = 0;
  // A ocupação continua registrada e validada, mas o valor manual já inclui todos.
  for (const charge of additionalGuestCharges(input.guests, input.pricingRules, input.mealPlan)) {
    if (manual || charge.included) continue;
    if (charge.basis === "per_stay") additionalStayTotal += charge.amount;
    else additionalDailyTotal += charge.amount;
  }

  additionalDailyTotal = roundMoney(additionalDailyTotal);
  additionalStayTotal = roundMoney(additionalStayTotal);
  const subtotal = roundMoney(baseTotal + additionalDailyTotal * nights + additionalStayTotal);
  const discountAmount = ensureMoney(input.discountAmount ?? 0, "O desconto", true);

  if (discountAmount > subtotal) {
    throw new Error("O desconto não pode ser maior que o subtotal da reserva.");
  }

  return {
    rateType,
    dailyRate,
    ...(plan ? { baseTotal } : {}),
    ...(plan ? { ratePlan: { id: plan.id, version: plan.version, name: plan.name, billingMode: plan.billingMode,
      validFrom: plan.validFrom, validUntil: plan.validUntil, categoryId: planRate?.categoryId ?? input.categoryId ?? "",
      amount: planRate?.amount ?? amount } } : {}),
    priceSource,
    nights,
    additionalDailyTotal,
    ...(additionalStayTotal > 0 ? { additionalStayTotal } : {}),
    ...(input.mealPlan ? { mealPlan: input.mealPlan } : {}),
    subtotal,
    discountAmount,
    totalPrice: roundMoney(subtotal - discountAmount)
  };
}

export function calculateReservationTotal(
  dailyPrice: number,
  checkInDate: string,
  checkOutDate: string,
  guests: ReservationGuest[],
  pricingRules: PricingRule[]
): number {
  return calculateReservationPricing({
    checkInDate,
    checkOutDate,
    guests,
    pricingRules,
    singlePrice: dailyPrice,
    couplePrice: dailyPrice
  }).totalPrice;
}
