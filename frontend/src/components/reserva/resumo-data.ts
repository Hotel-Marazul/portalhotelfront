// Regras puras da aba Resumo (change improve-reservation-summary-detail), testadas em tests/resumo-data.test.mjs.
import type { AdditionalGuestChargeDto, ReservationGroupItemDto, ReservationPricingDto } from "../../types/reservations.ts";
import { additionalGuestLabel } from "../nova-reserva/nova-reserva-data.ts";
import { calendarDate, shortDate } from "./dividir-estadia-data.ts";

const WEEKDAYS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
/** Acima disso as datas viram intervalo + "× N diárias", para o painel caber na tela. */
export const MAX_LISTED_NIGHTS = 7;

const plural = (count: number, one: string, many: string) => `${count} ${count === 1 ? one : many}`;

/** Cada noite da estadia (a data de entrada até a véspera da saída), com o dia da semana do calendário do hotel. */
export function stayNights(checkIn: string, checkOut: string): Array<{ date: string; weekday: string }> {
  const parse = (value: string) => {
    const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(calendarDate(value));
    return match ? Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])) : NaN;
  };
  const start = parse(checkIn);
  const end = parse(checkOut);
  if (!Number.isFinite(start) || !Number.isFinite(end)) return [];
  const nights: Array<{ date: string; weekday: string }> = [];
  for (let day = start; day < end && nights.length < 366; day += 86_400_000) {
    const date = new Date(day);
    nights.push({
      date: `${String(date.getUTCDate()).padStart(2, "0")}/${String(date.getUTCMonth() + 1).padStart(2, "0")}`,
      weekday: WEEKDAYS[date.getUTCDay()],
    });
  }
  return nights;
}

export type PriceRow =
  | { kind: "base"; label: string; value: number; adjusted?: boolean }
  | { kind: "guest"; label: string; detail: string; value: number }
  | { kind: "empty"; label: string }
  | { kind: "perDaily"; value: number }
  | { kind: "night"; label: string; weekday: string; value: number }
  | { kind: "nightRange"; label: string; value: number }
  | { kind: "section"; label: string }
  | { kind: "line"; label: string; value: number };

const MEAL_SHORT = { breakfast: "só café", half_board: "meia pensão" } as const;

function guestRows(guests: AdditionalGuestChargeDto[]): PriceRow[] {
  return guests.map((guest, index) => {
    const label = additionalGuestLabel(guest, index);
    return { kind: "guest", label: label.title, detail: label.range, value: guest.amount };
  });
}

/**
 * Preço da reserva linha a linha: diária, cada adicional, valor por diária, as noites e as taxas.
 * Valores vêm do backend; aqui só se multiplica a diária pelas noites, como o backend faz.
 * Sem a lista por hóspede (conta não bate, diária manual), mostra a soma gravada.
 */
export function priceRows(
  pricing: ReservationPricingDto,
  additionalGuests: AdditionalGuestChargeDto[],
  checkIn: string,
  checkOut: string,
): PriceRow[] {
  const rows: PriceRow[] = [];
  const daily = additionalGuests.filter((guest) => guest.basis === "per_daily");
  const perStay = additionalGuests.filter((guest) => guest.basis === "per_stay");
  const meal = pricing.mealPlan ? ` · ${MEAL_SHORT[pricing.mealPlan]}` : "";

  if (pricing.ratePlan?.billingMode === "package" || pricing.dailyRate === null) {
    rows.push({
      kind: "base",
      label: `${pricing.ratePlan ? `Pacote ${pricing.ratePlan.name}` : "Pacote"} · ${plural(pricing.nights, "noite", "noites")}${meal}`,
      value: pricing.baseTotal ?? 0,
      adjusted: pricing.priceSource === "manual",
    });
    if (pricing.additionalDailyTotal > 0) {
      rows.push({ kind: "section", label: "Adicionais por diária" });
      rows.push(...(daily.length ? guestRows(daily) : [{ kind: "line" as const, label: "Adicionais", value: pricing.additionalDailyTotal }]));
      rows.push({ kind: "line", label: `Adicionais × ${plural(pricing.nights, "diária", "diárias")}`, value: pricing.additionalDailyTotal * pricing.nights });
    }
  } else {
    const manual = pricing.priceSource === "manual";
    rows.push({
      kind: "base",
      label: manual ? `Diária total do quarto${meal}` : `Diária ${pricing.rateType === "single" ? "individual" : "casal"}${meal}`,
      value: pricing.dailyRate,
      adjusted: manual,
    });
    if (daily.length) rows.push(...guestRows(daily));
    else if (pricing.additionalDailyTotal > 0) rows.push({ kind: "line", label: "Adicionais", value: pricing.additionalDailyTotal });
    else if (!manual) rows.push({ kind: "empty", label: "Adicionais" });

    const perDaily = pricing.dailyRate + pricing.additionalDailyTotal;
    rows.push({ kind: "perDaily", value: perDaily });
    const nights = stayNights(checkIn, checkOut);
    if (nights.length === pricing.nights && nights.length <= MAX_LISTED_NIGHTS) {
      rows.push(...nights.map((night) => ({ kind: "night" as const, label: night.date, weekday: night.weekday, value: perDaily })));
    } else {
      const range = nights.length ? `${nights[0].date} a ${nights[nights.length - 1].date} · ` : "";
      rows.push({ kind: "nightRange", label: `${range}× ${plural(pricing.nights, "diária", "diárias")}`, value: perDaily * pricing.nights });
    }
  }

  if (perStay.length) {
    rows.push({ kind: "section", label: "Taxas por hospedagem" });
    rows.push(...guestRows(perStay));
  } else if ((pricing.additionalStayTotal ?? 0) > 0) {
    rows.push({ kind: "line", label: "Taxas por hospedagem", value: pricing.additionalStayTotal ?? 0 });
  }
  if (pricing.discountAmount > 0) rows.push({ kind: "line", label: "Desconto", value: -pricing.discountAmount });
  return rows;
}

export interface StayNode {
  item: ReservationGroupItemDto;
  /** Partes que saíram desta reserva numa divisão, já na ordem do grupo. */
  parts: StayNode[];
  /** "Em 27/12 a estadia foi dividida: 2 pessoas ficam no 123 e 2 vão para o 131." */
  splitText: string | null;
}

function joinPt(items: string[]): string {
  return items.length <= 1 ? items.join("") : `${items.slice(0, -1).join(", ")} e ${items[items.length - 1]}`;
}

function splitSentence(parent: ReservationGroupItemDto, parts: ReservationGroupItemDto[]): string | null {
  const first = parts[0];
  if (!first?.checkInDate) return null;
  const pieces: string[] = [];
  let counted = 0;
  parts.forEach((part, index) => {
    const people = part.people ?? 0;
    counted += people;
    const who = index === 0 ? plural(people, "pessoa", "pessoas") : String(people);
    const stays = part.roomLabel === parent.roomLabel;
    const verb = stays ? (people === 1 ? "fica" : "ficam") : (people === 1 ? "vai" : "vão");
    pieces.push(`${who} ${verb} ${stays ? "no" : "para o"} ${part.roomLabel}`);
  });
  const left = (parent.people ?? 0) - counted;
  if (parts.every((part) => part.people !== undefined) && left > 0) pieces.push(`${left} ${left === 1 ? "deixa" : "deixam"} o hotel`);
  return `Em ${shortDate(first.checkInDate)} a estadia foi dividida: ${joinPt(pieces)}.`;
}

/**
 * Reservas do grupo em árvore: as partes de uma divisão ficam abaixo da reserva de onde saíram
 * (inclusive uma parte dividida de novo). Parte cuja origem não está no grupo vira raiz.
 */
export function stayTree(items: ReservationGroupItemDto[]): StayNode[] {
  const ids = new Set(items.map((item) => item.id));
  const children = new Map<string, ReservationGroupItemDto[]>();
  for (const item of items) {
    const parent = item.splitFromReservationId;
    if (parent && ids.has(parent) && parent !== item.id) children.set(parent, [...(children.get(parent) ?? []), item]);
  }
  const seen = new Set<string>();
  const build = (item: ReservationGroupItemDto): StayNode => {
    seen.add(item.id);
    const parts = (children.get(item.id) ?? []).filter((part) => !seen.has(part.id));
    return { item, parts: parts.map(build), splitText: parts.length ? splitSentence(item, parts) : null };
  };
  return items
    .filter((item) => !item.splitFromReservationId || !ids.has(item.splitFromReservationId) || item.splitFromReservationId === item.id)
    .map(build);
}

/** Período da estadia inteira e número de quartos diferentes. */
export function stayOverview(items: ReservationGroupItemDto[]): { period: string | null; rooms: number } {
  const active = items.filter((item) => item.status !== "Cancelada");
  const list = active.length ? active : items;
  const ins = list.map((item) => item.checkInDate).filter((value): value is string => Boolean(value)).map((value) => ({ value, day: calendarDate(value) }));
  const outs = list.map((item) => item.checkOutDate).filter((value): value is string => Boolean(value)).map((value) => ({ value, day: calendarDate(value) }));
  const first = ins.sort((a, b) => a.day.localeCompare(b.day))[0];
  const last = outs.sort((a, b) => b.day.localeCompare(a.day))[0];
  return {
    period: first && last ? `${shortDate(first.value)} → ${shortDate(last.value)}` : null,
    rooms: new Set(list.map((item) => item.roomLabel)).size,
  };
}

/** "26 → 27/12 · 1 diária · 4 pessoas". O valor (diária e adicionais) a tela formata. */
export function stayItemFacts(item: ReservationGroupItemDto): string[] {
  const facts: string[] = [];
  if (item.nights) facts.push(plural(item.nights, "diária", "diárias"));
  if (item.people) facts.push(plural(item.people, "pessoa", "pessoas"));
  return facts;
}
