import type { PricingRule, ReservationGuest } from "../../domain/models.js";
import type { RatePlan } from "../rate-plans/rate-plans.schema.js";
import { additionalGuestCharges, type ReservationPricingResult } from "../../utils/reservation.js";

const WEEKDAYS = ["domingo", "segunda-feira", "terça-feira", "quarta-feira", "quinta-feira", "sexta-feira", "sábado"];

function civilDay(date: string): number {
  return new Date(`${date}T12:00:00Z`).getUTCDay();
}

function addDays(date: string, days: number): string {
  const value = new Date(`${date}T12:00:00Z`);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

/** Dia da semana de uma data civil AAAA-MM-DD ("sexta-feira"). */
export function weekdayName(date: string): string {
  return WEEKDAYS[civilDay(date)];
}

function nightsBetween(checkIn: string, checkOut: string): number {
  return Math.round((Date.parse(`${checkOut}T12:00:00Z`) - Date.parse(`${checkIn}T12:00:00Z`)) / 86_400_000);
}

type QuotablePlan = Pick<RatePlan, "id" | "name" | "billingMode" | "active" | "festiveFrom" | "festiveUntil" | "weekendMaxNights">;

/**
 * Diária especial que o agente do WhatsApp cota para a estadia, ou null (tabela padrão).
 * 1) Entrada dentro do período das festas: vale a estadia inteira.
 * 2) Fora dele: até `weekendMaxNights` diárias com alguma noite de sexta ou sábado.
 */
export function quotedRatePlan<P extends QuotablePlan>(plans: P[], checkIn: string, checkOut: string): P | null {
  const daily = plans.filter((plan) => plan.active && plan.billingMode === "daily")
    .sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
  const festive = daily.find((plan) => plan.festiveFrom && plan.festiveUntil && plan.festiveFrom <= checkIn && checkIn <= plan.festiveUntil);
  if (festive) return festive;
  const nights = nightsBetween(checkIn, checkOut);
  if (nights < 1) return null;
  const weekendNight = Array.from({ length: nights }, (_, index) => civilDay(addDays(checkIn, index))).some((day) => day === 5 || day === 6);
  if (!weekendNight) return null;
  return daily.find((plan) => plan.weekendMaxNights && nights <= plan.weekendMaxNights) ?? null;
}

export interface QuoteAdditional {
  label: string;
  perNight?: string;
  perStay?: string;
  free?: boolean;
}

export interface QuoteBreakdown {
  base: { occupancy: "casal" | "solteiro"; perNight: string } | null;
  additionals: QuoteAdditional[];
  dailyTotal: string | null;
}

const money = (value: number) => value.toFixed(2);

/** Detalhe da diária: base (casal ou solteiro), cada adicional pela idade e a diária total. Pacote só tem total. */
export function quoteBreakdown(
  pricing: Pick<ReservationPricingResult, "rateType" | "dailyRate" | "additionalDailyTotal">,
  guests: ReservationGuest[],
  rules: PricingRule[],
  mealPlan: "breakfast" | "half_board"
): QuoteBreakdown {
  if (pricing.dailyRate === null || pricing.dailyRate === undefined) return { base: null, additionals: [], dailyTotal: null };
  const additionals = additionalGuestCharges(guests, rules, mealPlan)
    .filter((charge) => !charge.included)
    .map((charge): QuoteAdditional => {
      const label = charge.age !== null && charge.age < 18 ? `criança de ${charge.age} ${charge.age === 1 ? "ano" : "anos"}` : "adulto adicional";
      if (charge.amount === 0) return { label, free: true };
      return charge.basis === "per_stay" ? { label, perStay: money(charge.amount) } : { label, perNight: money(charge.amount) };
    });
  return {
    base: { occupancy: pricing.rateType === "single" ? "solteiro" : "casal", perNight: money(pricing.dailyRate) },
    additionals,
    dailyTotal: money(pricing.dailyRate + pricing.additionalDailyTotal)
  };
}

/** Valores em R$ que a sugestão pode citar: totais e, quando houver, o detalhe da diária. */
export function quotableAmounts(prices: Array<{ total?: string; dailyTotal?: string | null; base?: { perNight?: string } | null; additionals?: QuoteAdditional[] }>): Set<string> {
  const amounts = new Set<string>();
  const add = (value: string | null | undefined) => {
    if (value !== null && value !== undefined && Number.isFinite(Number(value))) amounts.add(Number(value).toFixed(2));
  };
  for (const price of prices) {
    add(price.total);
    add(price.dailyTotal);
    add(price.base?.perNight);
    for (const additional of price.additionals ?? []) {
      add(additional.perNight);
      add(additional.perStay);
    }
  }
  return amounts;
}
