// Regras puras de "Dividir estadia" (change add-stay-split), testadas em tests/dividir-estadia-data.test.mjs.
import type { ReservationDto } from "../../types/reservations.ts";
import { addReservationCalendarDays, toReservationCalendarDate } from "../../utils/reservation.ts";

export const HOLDER_KEY = "holder";

const SPLITTABLE = new Set(["Pendente", "Confirmada", "EmAndamento"]);
const ROLES = new Set(["receptionist", "admin", "platform_admin"]);

type SplitSource = Pick<ReservationDto, "status" | "detailsPending" | "pricing" | "guests" | "checkInDate" | "checkOutDate">;

/** Data do calendário do hotel (AAAA-MM-DD) de uma data da reserva. */
export function calendarDate(value: string): string {
  // Postgres em texto ("2026-12-24 03:00:00+00") vira ISO: nem todo navegador lê o formato com espaço.
  const iso = value.replace(/^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2})/, "$1T$2").replace(/(T[\d:.]+[+-]\d{2})$/, "$1:00");
  return toReservationCalendarDate(iso);
}

/** AAAA-MM-DD → "26/12". */
export function shortDate(value: string): string {
  const calendar = calendarDate(value);
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(calendar);
  return match ? `${match[3]}/${match[2]}` : "-";
}

/** "26/12 → 27/12". */
export const shortPeriod = (checkIn: string, checkOut: string) => `${shortDate(checkIn)} → ${shortDate(checkOut)}`;

const addDays = (value: string, days: number) => toReservationCalendarDate(addReservationCalendarDays(toReservationCalendarDate(value), days));

/** Datas possíveis da divisão: do dia seguinte à entrada até a véspera da saída. null = estadia de uma noite. */
export function splitDateBounds(checkIn: string, checkOut: string): { min: string; max: string; initial: string } | null {
  const min = addDays(checkIn, 1);
  const max = addDays(checkOut, -1);
  if (!min || !max || min > max) return null;
  return { min, max, initial: min };
}

/** Botão "Dividir estadia": status aberto, dados completos, sem pacote, duas pessoas ou mais e mais de uma noite. */
export function canSplitStay(reservation: SplitSource, role: string | null | undefined): boolean {
  if (!ROLES.has(role ?? "")) return false;
  if (!SPLITTABLE.has(reservation.status)) return false;
  if (reservation.detailsPending) return false;
  if (reservation.pricing?.ratePlan?.billingMode === "package") return false;
  if ((reservation.guests?.length ?? 0) < 1) return false;
  return splitDateBounds(reservation.checkInDate, reservation.checkOutDate) !== null;
}

export type SplitDestination = { kind: "room"; roomId: string } | { kind: "leave" };
export type SplitSide = "stay" | "move";

export interface SplitPerson {
  /** HOLDER_KEY para o titular; id do acompanhante para os demais. */
  key: string;
  name: string;
  isHolder: boolean;
}

export function splitPeople(reservation: Pick<ReservationDto, "client" | "guests">): SplitPerson[] {
  const holderName = reservation.client?.fullName || reservation.client?.name || "Titular";
  return [
    { key: HOLDER_KEY, name: holderName, isHolder: true },
    ...reservation.guests.map((guest, index) => ({ key: guest.id, name: guest.name?.trim() || `Acompanhante ${index + 1}`, isHolder: false })),
  ];
}

/** Lado que fica sem o titular original e precisa de um novo. Com "Sai do hotel" e o titular ficando, nenhum. */
export function orphanSide(holderMoves: boolean, destination: SplitDestination | null): SplitSide | null {
  if (holderMoves) return "stay";
  return destination?.kind === "room" ? "move" : null;
}

export interface SplitPricesForm {
  original: string;
  stay: string;
  move: string;
  reason: string;
}

export interface SplitFormState {
  splitDate: string;
  /** Chaves de quem muda (HOLDER_KEY e/ou ids de acompanhante). */
  moving: string[];
  destination: SplitDestination | null;
  newHolderGuestId: string | null;
  newHolderClientId: string | null;
  prices: SplitPricesForm;
}

type SplitReservation = Pick<ReservationDto, "version" | "clientId" | "checkInDate" | "checkOutDate" | "guests" | "pricing">;

export function initialSplitState(reservation: Pick<ReservationDto, "checkInDate" | "checkOutDate" | "pricing">): SplitFormState {
  const rate = reservation.pricing?.priceSource === "manual" && reservation.pricing.dailyRate !== null
    ? reservation.pricing.dailyRate.toFixed(2) : "";
  return {
    splitDate: splitDateBounds(reservation.checkInDate, reservation.checkOutDate)?.initial ?? "",
    moving: [],
    destination: null,
    newHolderGuestId: null,
    newHolderClientId: null,
    prices: { original: rate, stay: rate, move: rate, reason: "" },
  };
}

/** Acompanhantes de um lado, candidatos a titular dele. */
export function sideGuests<G extends { id: string }>(guests: G[], moving: string[], side: SplitSide): G[] {
  const set = new Set(moving);
  return guests.filter((guest) => (side === "move") === set.has(guest.id));
}

export const isManualRate = (reservation: Pick<ReservationDto, "pricing">) =>
  reservation.pricing?.priceSource === "manual" && reservation.pricing.dailyRate !== null;

/** Partes com campo de diária: a original, quem fica e, com quarto de destino, quem muda. */
export function pricedPieces(destination: SplitDestination | null): Array<keyof Omit<SplitPricesForm, "reason">> {
  return destination?.kind === "room" ? ["original", "stay", "move"] : ["original", "stay"];
}

export interface SplitRequestBody {
  version: number;
  splitDate: string;
  holderMoves: boolean;
  movingGuestIds: string[];
  destination: SplitDestination;
  newHolder?: { clientId: string; guestId: string };
  prices: Partial<Record<"original" | "stay" | "move", { dailyRateOverride: number; priceOverrideReason: string }>>;
}

/** Monta o corpo de /split e /split/preview (sem a chave), ou diz em texto curto o que falta. */
export function buildSplitBody(state: SplitFormState, reservation: SplitReservation): { body: SplitRequestBody } | { error: string } {
  const bounds = splitDateBounds(reservation.checkInDate, reservation.checkOutDate);
  if (!bounds) return { error: "Estadia de uma noite não pode ser dividida." };
  if (!state.splitDate || state.splitDate < bounds.min || state.splitDate > bounds.max) {
    return { error: `Escolha uma data entre ${shortDate(bounds.min)} e ${shortDate(bounds.max)}.` };
  }

  const guestIds = new Set(reservation.guests.map((guest) => guest.id));
  const holderMoves = state.moving.includes(HOLDER_KEY);
  const movingGuestIds = reservation.guests.map((guest) => guest.id).filter((id) => state.moving.includes(id) && guestIds.has(id));
  const movers = movingGuestIds.length + (holderMoves ? 1 : 0);
  const people = reservation.guests.length + 1;
  if (movers === 0) return { error: "Marque quem muda." };
  if (movers === people) return { error: "Alguém precisa ficar no quarto." };
  if (!state.destination) return { error: "Escolha para onde vai quem muda." };

  const orphan = orphanSide(holderMoves, state.destination);
  let newHolder: SplitRequestBody["newHolder"];
  if (orphan) {
    const candidates = sideGuests(reservation.guests, movingGuestIds, orphan);
    const sideLabel = orphan === "stay" ? "de quem fica" : "de quem muda";
    if (!state.newHolderGuestId || !candidates.some((guest) => guest.id === state.newHolderGuestId)) {
      return { error: `Escolha o titular ${sideLabel}.` };
    }
    if (!state.newHolderClientId) return { error: `Ligue o titular ${sideLabel} a um cadastro de hóspede.` };
    if (state.newHolderClientId === reservation.clientId) return { error: "O novo titular precisa ser outra pessoa, não o titular da reserva." };
    newHolder = { clientId: state.newHolderClientId, guestId: state.newHolderGuestId };
  }

  const prices: SplitRequestBody["prices"] = {};
  if (isManualRate(reservation)) {
    const current = reservation.pricing!.dailyRate!;
    const changed: Array<[keyof SplitRequestBody["prices"], number]> = [];
    for (const piece of pricedPieces(state.destination)) {
      const raw = state.prices[piece].trim().replace(",", ".");
      const value = Number(raw);
      if (!raw || !Number.isFinite(value) || value <= 0) return { error: "Informe uma diária maior que zero." };
      const rounded = Math.round(value * 100) / 100;
      if (Math.abs(rounded - current) >= 0.005) changed.push([piece, rounded]);
    }
    const reason = state.prices.reason.trim();
    if (changed.length > 0 && reason.length < 3) return { error: "Informe o motivo do ajuste." };
    for (const [piece, value] of changed) prices[piece] = { dailyRateOverride: value, priceOverrideReason: reason };
  }

  return {
    body: {
      version: reservation.version,
      splitDate: state.splitDate,
      holderMoves,
      movingGuestIds,
      destination: state.destination,
      ...(newHolder ? { newHolder } : {}),
      prices,
    },
  };
}

/** Resposta da prévia. */
export interface SplitPiece {
  role: "original" | "stay" | "move";
  id: string | null;
  roomId: string;
  roomLabel: string;
  clientId: string;
  checkInDate: string;
  checkOutDate: string;
  people: number;
  status: string;
  pricing: { rateType: string; dailyRate: number | null; nights: number; additionalDailyTotal: number; subtotal: number; discountAmount: number; totalPrice: number; priceSource: string };
}

export interface SplitPreview {
  original: SplitPiece;
  parts: SplitPiece[];
}

export const PIECE_LABELS: Record<SplitPiece["role"], string> = { original: "Até a divisão", stay: "Fica", move: "Muda" };

/** Soma das reservas que saem da divisão, em centavos para não acumular erro. */
export function previewTotal(preview: SplitPreview): number {
  const cents = [preview.original, ...preview.parts].reduce((sum, piece) => sum + Math.round(piece.pricing.totalPrice * 100), 0);
  return cents / 100;
}
