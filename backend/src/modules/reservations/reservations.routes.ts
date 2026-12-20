import type { PoolClient } from "pg";
import type { z } from "zod";
import { loadRatePlan } from "../rate-plans/rate-plans.service.js";
import type { RatePlan } from "../rate-plans/rate-plans.schema.js";
import { createHash, randomUUID } from "crypto";
import { Request, Response, Router } from "express";
import { pool, query } from "../../db/client.js";
import { PricingRule, ReservationGuest, ReservationPayment, ReservationPaymentMethod, ReservationPaymentStage, ReservationStatus } from "../../domain/models.js";
import { validate } from "../../middlewares/validate.js";
import { requireRole } from "../../middlewares/require-role.js";
import { HttpError } from "../../utils/http-error.js";
import {
  additionalGuestCharges,
  calculateReservationPricing,
  formatHotelDate,
  HOTEL_TIMEZONE,
  hotelDayBounds,
  ReservationPricingResult,
  hotelCivilDateToUtc,
  nextHotelCivilDateToUtc,
  resolveReservationStayPeriod,
  includedCompanionIndex,
  EXTRA_BED_LIMIT
} from "../../utils/reservation.js";
import {
  ACTIVE_RESERVATION_STATUSES,
  BLOCKING_RESERVATION_STATUSES
} from "../../utils/reservation-status.js";
import { asyncHandler } from "../../utils/async-handler.js";
import {
  createReservationSchema,
  createReservationGroupSchema,
  createReservationPaymentSchema,
  cancelReservationSchema,
  reservationTransitionSchema,
  reverseReservationPaymentSchema,
  reservationIdSchema,
  reservationQuoteSchema,
  reservationListQuerySchema,
  reservationNotesSchema,
  splitHandoverSchema,
  splitReservationSchema,
  updateReservationSchema
} from "./reservations.schema.js";
import { planSplitSides, splitStatuses } from "./split.js";
import { checkInDataProblem } from "./check-in-data.js";
import {
  checkInFormFingerprint, currentCheckInFormRecord, declineCheckInForm, revokePendingCheckInForms
} from "../check-in-form/check-in-form.service.js";
import { canTransitionReservation, normalizeReservationStatus, transitionTimingError } from "../../utils/reservation-lifecycle.js";
import { canManage, type UserRole } from "../../types/auth.js";
import { auditActor, recordAudit } from "../audit/audit.service.js";
import { sendStatementByWhatsapp } from "../stay-statement/delivery.service.js";
import {
  consumptionsFingerprint, currentTermRecord, declineSignature, revokePendingSignatures
} from "../stay-statement/signature.service.js";
import {
  companionCheckInProblem, resolveCompanions, storedToIdentity, STORED_COMPANION_COLUMNS,
  type CompanionGuardian, type ResolvedCompanion, type StoredCompanion
} from "./companions.js";

interface ReservationRow {
  id: string;
  room_id: string;
  client_id: string;
  check_in_date: string;
  check_out_date: string;
  status: string;
  total_price: string;
  details_pending: boolean;
  notes: string;
  booking_group_id: string | null;
  split_from_reservation_id: string | null;
  split_into: string[] | null;
  pricing_snapshot: ReservationPricingResult | null;
  pricing_input_hash: string | null;
  rate_type: "single" | "couple" | null;
  base_daily_rate: string | null;
  night_count: number | null;
  additional_daily_total: string | null;
  subtotal_price: string | null;
  price_source: "catalog" | "manual" | null;
  discount_amount: string | null;
  price_override_reason: string | null;
  priced_by: string | null;
  version: number;
  idempotency_key: string | null;
  created_at: string;
  updated_at: string;
  last_event_action: string | null;
  last_event_actor_type: "user" | "agents-service" | "system" | null;
  last_event_created_at: string | null;
  last_event_reason?: string | null;
  room_number: number | null;
  connected_room_number: number | null;
  room_type: string | null;
  room_daily_price: string | null;
  client_full_name: string | null;
  client_cpf: string | null;
}

interface GuestRow {
  id: string;
  reservation_id: string;
  name: string;
  age: number | null;
  pricing_rule_id: string | null;
  birth_date: string | null;
  cpf: string | null;
  document: string;
  guardian: CompanionGuardian | null;
  authorization_checked_at: string | null;
  authorization_checked_by_name: string | null;
  rule_id: string | null;
  rule_name: string | null;
  rule_description: string | null;
  rule_price: string | null;
  rule_half_board_price: string | null;
  rule_min_age?: number | null;
  rule_max_age?: number | null;
  rule_billing_basis?: "per_daily" | "per_stay" | null;
}

interface PricingRuleRow {
  catalog_code: string | null;
  billing_basis: "per_daily" | "per_stay";
  id: string;
  name: string;
  description: string;
  min_age: number;
  max_age: number;
  price: string;
  half_board_price: string | null;
}

interface RoomForReservationRow {
  category_id: string;
  bookable?: boolean;
  tariff_catalog_code: string | null;
  half_board_price: string | null;
  single_half_board_price: string | null;
  rate_valid_from: string | null;
  rate_valid_until: string | null;
  id: string;
  capacity: number;
  daily_price: string;
  status: string;
  single_price: string | null;
  couple_price: string | null;
}

// Quarto, categoria ou hóspede desativado não entra em reserva nova. Uma reserva que
// já os usava pode ser editada sem trocá-los.
function assertBookable(room: RoomForReservationRow, client: ClientReferenceRow | undefined, kept?: { room_id: string; client_id?: string }) {
  if (room.bookable === false && kept?.room_id !== room.id) {
    throw new HttpError(400, "Quarto ou categoria desativado não pode receber reservas.");
  }
  if (client?.active === false && kept?.client_id !== client.id) {
    throw new HttpError(400, "Hóspede desativado não pode receber reservas. Reative o cadastro.");
  }
}

interface ClientReferenceRow {
  id: string;
  active?: boolean;
}

interface ReservationReferenceRow {
  pricing_snapshot?: ReservationPricingResult | null;
  pricing_input_hash?: string | null;
  id: string;
  room_id: string;
  client_id?: string;
  rate_type?: "single" | "couple" | null;
  base_daily_rate?: string | null;
  discount_amount?: string | null;
  price_source?: "catalog" | "manual" | null;
  price_override_reason?: string | null;
  priced_by?: string | null;
  status?: string;
  version?: number;
  idempotency_key?: string | null;
  idempotency_fingerprint?: string | null;
  details_pending?: boolean;
  total_price?: string;
  check_in_date?: string;
  check_out_date?: string;
}

interface PaymentRow {
  id: string;
  reservation_id: string;
  stage: ReservationPaymentStage;
  method: ReservationPaymentMethod;
  amount: string;
  note: string;
  idempotency_key: string | null;
  entry_type: "payment" | "reversal";
  reversed_payment_id: string | null;
  created_at: string;
}

export const reservationsRouter = Router();
const ROOM_STATUS_MAINTENANCE = "Manuten\u00e7\u00e3o";
const MONTH_LABELS: Record<string, string> = {
  "01": "Jan", "02": "Fev", "03": "Mar", "04": "Abr",
  "05": "Mai", "06": "Jun", "07": "Jul", "08": "Ago",
  "09": "Set", "10": "Out", "11": "Nov", "12": "Dez"
};

function normalizeText(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

function moneyToCents(value: number | string) {
  return Math.round(Number(value) * 100);
}

function centsToMoney(value: number) {
  return value / 100;
}

function requestFingerprint(input: unknown) {
  return createHash("sha256").update(JSON.stringify(input)).digest("hex");
}

function reservationRequestFingerprint(input: {
  ratePlanId?: string | null;
  ratePlanVersion?: number;
  roomId: string;
  clientId: string;
  checkInDate: Date;
  checkOutDate: Date;
  status: string;
  mealPlan?: "breakfast" | "half_board";
  guests: ReservationGuest[];
  dailyRateOverride?: number;
  discountAmount?: number;
  priceOverrideReason?: string;
  deferDetails?: boolean;
  notes?: string;
}) {
  return createHash("sha256").update(JSON.stringify({
    ...(input.ratePlanId ? { ratePlanId: input.ratePlanId, ratePlanVersion: input.ratePlanVersion } : {}),
    roomId: input.roomId,
    clientId: input.clientId,
    checkInDate: input.checkInDate.toISOString(),
    checkOutDate: input.checkOutDate.toISOString(),
    status: input.status,
    ...(input.mealPlan === "half_board" ? { mealPlan: input.mealPlan } : {}),
    guests: input.guests.map(({ name, age, pricingRuleId }) => ({ name, age, pricingRuleId })),
    dailyRateOverride: input.dailyRateOverride ?? null,
    discountAmount: input.discountAmount ?? null,
    priceOverrideReason: input.priceOverrideReason ?? null,
    ...(input.deferDetails ? { deferDetails: true } : {}),
    ...(input.notes ? { notes: input.notes } : {})
  })).digest("hex");
}

function isMaintenanceRoomStatus(status: string) {
  return normalizeText(status) === "manutencao";
}

function validateReservationGuests(
  guests: ReservationGuest[],
  roomCapacity: number,
  pricingRules: PricingRule[]
) {
  const totalGuestCount = 1 + guests.length;
  // Até EXTRA_BED_LIMIT pessoas a mais, em colchão extra.
  if (totalGuestCount > roomCapacity + EXTRA_BED_LIMIT) {
    throw new HttpError(
      400,
      `A capacidade do quarto é de ${roomCapacity} hóspede(s), mais ${EXTRA_BED_LIMIT} em colchão extra.`
    );
  }

  const included = includedCompanionIndex(guests);
  for (const [index, guest] of guests.entries()) {
    if (index !== included && !guest.pricingRuleId) {
      throw new HttpError(400, "Informe a regra de preço dos hóspedes adicionais pagos.");
    }

    if (!guest.pricingRuleId) {
      continue;
    }

    const pricingRule = pricingRules.find((rule) => rule.id === guest.pricingRuleId);
    if (!pricingRule) {
      throw new HttpError(400, "A regra de preço informada não existe.");
    }

    if (guest.age !== null && (guest.age < pricingRule.minAge || guest.age > pricingRule.maxAge)) {
      throw new HttpError(
        400,
        `A regra de preço selecionada não é compatível com a idade de ${guest.name}.`
      );
    }
  }
}

function applyCatalogGuestRules(guests: ReservationGuest[], room: RoomForReservationRow, rules: PricingRuleRow[]) {
  if (!room.tariff_catalog_code) return;
  // Quem completa o casal (12 anos ou mais) não paga adicional; criança paga pela regra mesmo sendo a primeira.
  const included = includedCompanionIndex(guests);
  for (const [index, guest] of guests.entries()) {
    if (index === included) { guest.pricingRuleId = null; continue; }
    if (guest.age === null) {
      const selectedRule = rules.find((rule) => rule.id === guest.pricingRuleId && rule.catalog_code === room.tariff_catalog_code);
      if (!selectedRule) throw new HttpError(400, "Selecione a faixa de preço para o hóspede cuja idade será informada no check-in.");
      continue;
    }
    const age = guest.age;
    const matching = rules.filter((rule) => rule.catalog_code === room.tariff_catalog_code && age >= rule.min_age && age <= rule.max_age);
    if (matching.length !== 1) throw new HttpError(400, "Não há uma regra de idade única para a temporada informada.");
    guest.pricingRuleId = matching[0].id;
  }
}

function mapPricingRules(rows: PricingRuleRow[]): PricingRule[] {
  return rows.map((row) => ({
    id: row.id,
    name: row.name,
    description: row.description,
    minAge: row.min_age,
    maxAge: row.max_age,
    price: Number(row.price),
    halfBoardPrice: row.half_board_price == null ? null : Number(row.half_board_price),
    billingBasis: row.billing_basis
  }));
}

function calculateReservationPricingOrHttpError(params: {
  room: RoomForReservationRow;
  guests: ReservationGuest[];
  pricingRules: PricingRule[];
  checkInDate: Date;
  checkOutDate: Date;
  dailyRateOverride?: number;
  discountAmount?: number;
  mealPlan: "breakfast" | "half_board";
  ratePlan?: RatePlan;
}): ReservationPricingResult {
  try {
    return calculateReservationPricing({
      checkInDate: params.checkInDate.toISOString(),
      checkOutDate: params.checkOutDate.toISOString(),
      guests: params.guests,
      pricingRules: params.pricingRules,
      singlePrice: params.room.single_price === null ? null : Number(params.room.single_price),
      couplePrice: params.room.couple_price === null ? null : Number(params.room.couple_price),
      legacyDailyPrice: Number(params.room.daily_price),
      halfBoardPrice: params.room.half_board_price == null ? null : Number(params.room.half_board_price),
      singleHalfBoardPrice: params.room.single_half_board_price == null ? null : Number(params.room.single_half_board_price),
      rateValidFrom: params.room.rate_valid_from,
      rateValidUntil: params.room.rate_valid_until,
      mealPlan: params.mealPlan,
      ratePlan: params.ratePlan,
      categoryId: params.room.category_id,
      dailyRateOverride: params.dailyRateOverride,
      discountAmount: params.discountAmount
    });
  } catch (error) {
    throw new HttpError(
      400,
      error instanceof Error ? error.message : "Não foi possível calcular o preço da reserva."
    );
  }
}

interface PricingAdjustmentBody {
  ratePlanId?: string | null;
  ratePlanVersion?: number;
  mealPlan?: "breakfast" | "half_board";
  dailyRateOverride?: number;
  discountAmount?: number;
  priceOverrideReason?: string;
  clearDailyRateOverride?: boolean;
}

async function resolveReservationPricingSnapshot(params: {
  db?: Pick<PoolClient, "query">;
  room: RoomForReservationRow;
  guests: ReservationGuest[];
  pricingRules: PricingRule[];
  checkInDate: Date;
  checkOutDate: Date;
  body: PricingAdjustmentBody;
  existing?: ReservationReferenceRow;
  pricedByUserId?: string;
  /** Divisão de estadia: a estadia inteira já cumpriu o mínimo de noites da tarifa. */
  relaxMinimumNights?: boolean;
}) {
  const ratePlanId = params.body.ratePlanId === undefined ? params.existing?.pricing_snapshot?.ratePlan?.id : params.body.ratePlanId;
  const ratePlanVersion = params.body.ratePlanVersion ?? params.existing?.pricing_snapshot?.ratePlan?.version;
  // Valor manual guardado: diária total (base_daily_rate) ou, no pacote, o total do pacote.
  const existingManualAmount = params.existing?.price_source === "manual"
    ? params.existing.base_daily_rate ?? params.existing.pricing_snapshot?.baseTotal ?? null
    : null;
  const preserveManualRate =
    (ratePlanId ?? null) === (params.existing?.pricing_snapshot?.ratePlan?.id ?? null) &&
    params.body.dailyRateOverride === undefined &&
    !params.body.clearDailyRateOverride &&
    existingManualAmount !== null && existingManualAmount !== undefined;
  const dailyRateOverride = params.body.dailyRateOverride ??
    (preserveManualRate ? Number(existingManualAmount) : undefined);
  const discountAmount = params.body.discountAmount ??
    (params.existing?.discount_amount ? Number(params.existing.discount_amount) : 0);
  const overrideReason = params.body.priceOverrideReason ??
    (params.body.clearDailyRateOverride ? null : params.existing?.price_override_reason ?? null);
  const mealPlan = params.body.mealPlan ?? params.existing?.pricing_snapshot?.mealPlan ?? "breakfast";
  const pricingInput = {
    roomId: params.room.id,
    checkIn: params.checkInDate.toISOString(), checkOut: params.checkOutDate.toISOString(),
    guests: params.guests.map(({ age, pricingRuleId }) => ({ age, pricingRuleId })),
    ...(ratePlanId ? { ratePlanId, ratePlanVersion } : {}),
    mealPlan, dailyRateOverride: dailyRateOverride ?? null, discountAmount
  };
  const inputHash = requestFingerprint(pricingInput);
  // Compatibilidade com snapshots anteriores, que incluíam identificação no hash de preço.
  const legacyInputHash = requestFingerprint({
    ...pricingInput,
    guests: params.guests.map(({ name, age, pricingRuleId }) => ({ name, age, pricingRuleId }))
  });
  const preserveSnapshot = params.existing?.pricing_input_hash === inputHash || params.existing?.pricing_input_hash === legacyInputHash;
  const pricing = preserveSnapshot && params.existing?.pricing_snapshot
    ? params.existing.pricing_snapshot
    : calculateReservationPricingOrHttpError({
    room: params.room,
    guests: params.guests,
    pricingRules: params.pricingRules,
    checkInDate: params.checkInDate,
    checkOutDate: params.checkOutDate,
    dailyRateOverride,
    discountAmount,
    mealPlan,
    ratePlan: ratePlanId
      ? await loadRatePlan(ratePlanId, ratePlanVersion, params.db)
        .then((plan) => (params.relaxMinimumNights ? { ...plan, minimumNights: 0 } : plan))
      : undefined
  });

  const hasManualAdjustment = pricing.priceSource === "manual" || pricing.discountAmount > 0;
  if (hasManualAdjustment && !overrideReason) {
    throw new HttpError(400, "Informe o motivo do ajuste manual de preço.");
  }

  const adjustmentSubmitted =
    params.body.dailyRateOverride !== undefined ||
    params.body.discountAmount !== undefined ||
    params.body.priceOverrideReason !== undefined;
  const pricedBy = hasManualAdjustment
    ? adjustmentSubmitted
      ? params.pricedByUserId ?? null
      : params.existing?.priced_by ?? params.pricedByUserId ?? null
    : null;

  return {
    pricing,
    inputHash,
    overrideReason,
    pricedBy
  };
}

function reservationPricingToDto(
  reservation: Pick<
    ReservationRow,
    | "pricing_snapshot"
    | "rate_type"
    | "base_daily_rate"
    | "night_count"
    | "additional_daily_total"
    | "subtotal_price"
    | "price_source"
    | "discount_amount"
    | "price_override_reason"
    | "total_price"
  >
) {
  if (reservation.pricing_snapshot) {
    return { ...reservation.pricing_snapshot,
      totalPrice: Number(reservation.total_price),
      ...(reservation.price_override_reason ? { overrideReason: reservation.price_override_reason } : {})
    };
  }
  if (
    !reservation.rate_type ||
    reservation.base_daily_rate === null ||
    reservation.night_count === null ||
    reservation.additional_daily_total === null ||
    reservation.subtotal_price === null ||
    !reservation.price_source
  ) {
    return null;
  }

  return {
    rateType: reservation.rate_type,
    dailyRate: Number(reservation.base_daily_rate),
    priceSource: reservation.price_source,
    nights: reservation.night_count,
    additionalDailyTotal: Number(reservation.additional_daily_total),
    subtotal: Number(reservation.subtotal_price),
    discountAmount: Number(reservation.discount_amount ?? 0),
    totalPrice: Number(reservation.total_price),
    ...(reservation.price_override_reason
      ? { overrideReason: reservation.price_override_reason }
      : {})
  };
}

/**
 * Quanto cada acompanhante paga, para o Resumo da reserva: a mesma conta da cotação, com as
 * regras de hoje. Vazio quando não bate com o gravado (regra alterada depois, diária manual,
 * reserva antiga sem regra): aí o Resumo mostra só a soma.
 */
function storedAdditionalGuests(
  reservationId: string,
  pricing: ReturnType<typeof reservationPricingToDto>,
  guests: GuestRow[]
) {
  if (!pricing || pricing.priceSource === "manual" || pricing.ratePlan?.billingMode === "package") return [];
  const rules = new Map<string, PricingRule>();
  for (const guest of guests) {
    if (!guest.rule_id || rules.has(guest.rule_id)) continue;
    rules.set(guest.rule_id, {
      id: guest.rule_id,
      name: guest.rule_name ?? "",
      description: guest.rule_description ?? "",
      minAge: guest.rule_min_age ?? 0,
      maxAge: guest.rule_max_age ?? 0,
      price: Number(guest.rule_price ?? 0),
      halfBoardPrice: guest.rule_half_board_price == null ? null : Number(guest.rule_half_board_price),
      billingBasis: guest.rule_billing_basis ?? "per_daily"
    });
  }
  try {
    const charges = additionalGuestCharges(
      guests.map((guest) => ({ id: guest.id, reservationId: guest.reservation_id, name: guest.name, age: guest.age, pricingRuleId: guest.pricing_rule_id })),
      Array.from(rules.values()),
      pricing.mealPlan
    ).filter((charge) => !charge.included);
    const sum = (basis: "per_daily" | "per_stay") =>
      moneyToCents(charges.filter((charge) => charge.basis === basis).reduce((total, charge) => total + charge.amount, 0));
    const matches = sum("per_daily") === moneyToCents(pricing.additionalDailyTotal) && sum("per_stay") === moneyToCents(pricing.additionalStayTotal ?? 0);
    return matches ? charges : [];
  } catch {
    // Acompanhante pago sem regra, ou idade fora da regra (reserva antiga): o Resumo mostra só a soma.
    // Sem a mensagem do erro, que leva o nome do hóspede.
    console.warn(JSON.stringify({ event: "reservation_guest_charges_unavailable", reservationId }));
    return [];
  }
}

// `withCharges`: só o detalhe da reserva aberta monta os adicionais por hóspede (listas e grupo não).
function reservationRowsToDto(reservations: ReservationRow[], guests: GuestRow[], withCharges = false) {
  const guestsByReservation = new Map<string, GuestRow[]>();

  for (const guest of guests) {
    const current = guestsByReservation.get(guest.reservation_id) ?? [];
    current.push(guest);
    guestsByReservation.set(guest.reservation_id, current);
  }

  return reservations.map((reservation) => {
    const pricing = reservationPricingToDto(reservation);
    const reservationGuests = guestsByReservation.get(reservation.id) ?? [];
    return {
    id: reservation.id,
    roomId: reservation.room_id,
    clientId: reservation.client_id,
    checkInDate: reservation.check_in_date,
    checkOutDate: reservation.check_out_date,
    status: reservation.status,
    version: reservation.version,
    createdAt: reservation.created_at,
    updatedAt: reservation.updated_at,
    audit: reservation.last_event_action
      ? {
          action: reservation.last_event_action,
          actorType: reservation.last_event_actor_type,
          occurredAt: reservation.last_event_created_at,
          reason: reservation.last_event_reason ?? null
        }
      : undefined,
    totalPrice: Number(reservation.total_price),
    detailsPending: reservation.details_pending,
    notes: reservation.notes ?? "",
    bookingGroupId: reservation.booking_group_id ?? null,
    // Divisão de estadia: de qual reserva esta saiu, e em quais esta foi dividida.
    splitFromReservationId: reservation.split_from_reservation_id ?? null,
    splitInto: reservation.split_into ?? [],
    pricing,
    /** Adicionais por hóspede; vazio quando a conta não bate com o gravado. */
    ...(withCharges ? { additionalGuests: storedAdditionalGuests(reservation.id, pricing, reservationGuests) } : {}),
    room:
      reservation.room_number !== null
        ? {
            id: reservation.room_id,
            name: `Quarto ${reservation.room_number}${reservation.connected_room_number ? `/${reservation.connected_room_number}` : ""}`,
            displayNumber: reservation.connected_room_number ? `${reservation.room_number}/${reservation.connected_room_number}` : String(reservation.room_number),
            number: reservation.room_number,
            type: reservation.room_type ?? "",
            dailyPrice: reservation.room_daily_price ? Number(reservation.room_daily_price) : 0
          }
        : undefined,
    client:
      reservation.client_full_name
        ? {
            id: reservation.client_id,
            name: reservation.client_full_name,
            fullName: reservation.client_full_name,
            cpf: reservation.client_cpf ?? ""
          }
        : undefined,
    guests: reservationGuests.map((guest) => ({
      id: guest.id,
      reservationId: guest.reservation_id,
      name: guest.name,
      age: guest.age,
      birthDate: guest.birth_date,
      // CPF inteiro para todos os perfis; o mascarado ainda é aceito na volta e mantém o gravado.
      cpf: guest.cpf ?? "",
      document: guest.document ?? "",
      guardian: guest.guardian,
      authorization: guest.authorization_checked_at
        ? { checkedAt: guest.authorization_checked_at, checkedBy: guest.authorization_checked_by_name ?? "" }
        : null,
      pricingRuleId: guest.pricing_rule_id,
      pricingRule: guest.rule_id
        ? {
            id: guest.rule_id,
            name: guest.rule_name ?? "",
            description: guest.rule_description ?? "",
            // Valor da regra no regime da reserva: meia pensão usa o próprio valor quando cadastrado.
            price: Number(
              (reservation.pricing_snapshot?.mealPlan === "half_board" ? guest.rule_half_board_price ?? guest.rule_price : guest.rule_price) ?? 0
            )
          }
        : undefined
    }))
    };
  });
}

async function getReservationsByIds(reservationIds?: string[], withCharges = false) {
  const filtered = reservationIds?.filter(Boolean) ?? [];
  const hasFilter = filtered.length > 0;

  const reservationRows = await query<ReservationRow>(
    `
      SELECT
        r.id,
        r.room_id,
        r.client_id,
        r.check_in_date::text AS check_in_date,
        r.check_out_date::text AS check_out_date,
        r.status,
        r.total_price::text AS total_price,
        r.details_pending,
        r.notes,
        r.booking_group_id,
        r.split_from_reservation_id::text AS split_from_reservation_id,
        (SELECT array_agg(part.id::text ORDER BY part.created_at, part.room_id <> r.room_id, part.id) FROM reservations part
         WHERE part.split_from_reservation_id = r.id) AS split_into,
        r.rate_type, r.pricing_snapshot, r.pricing_input_hash,
        r.base_daily_rate::text AS base_daily_rate,
        r.night_count,
        r.additional_daily_total::text AS additional_daily_total,
        r.subtotal_price::text AS subtotal_price,
        r.price_source,
        r.discount_amount::text AS discount_amount,
        r.price_override_reason,
        r.priced_by,
        r.version,
        r.idempotency_key::text AS idempotency_key,
        r.idempotency_fingerprint,
        r.created_at::text AS created_at,
        r.updated_at::text AS updated_at,
        last_event.action AS last_event_action,
        last_event.actor_type AS last_event_actor_type,
        last_event.created_at::text AS last_event_created_at,
        last_event.reason AS last_event_reason,
        rm.number AS room_number, rm.connected_room_number,
        rm.type AS room_type,
        rm.daily_price::text AS room_daily_price,
        cl.full_name AS client_full_name,
        cl.cpf AS client_cpf
      FROM reservations r
      LEFT JOIN rooms rm ON rm.id = r.room_id
      LEFT JOIN clients cl ON cl.id = r.client_id
      LEFT JOIN LATERAL (
        SELECT e.action, e.actor_type, e.created_at, e.reason
        FROM reservation_events e
        WHERE e.reservation_id = r.id
        ORDER BY e.created_at DESC, e.id DESC
        LIMIT 1
      ) AS last_event ON true
      WHERE ($1::bool = false OR r.id = ANY($2::uuid[]))
      ORDER BY r.check_in_date DESC, r.created_at DESC, r.id ASC
    `,
    [hasFilter, filtered]
  );

  if (reservationRows.length === 0) {
    return [];
  }

  const ids = reservationRows.map((row) => row.id);
  const guestRows = await query<GuestRow>(
    `
      SELECT
        g.id,
        g.reservation_id,
        g.name,
        g.age,
        g.pricing_rule_id,
        g.birth_date::text AS birth_date, g.cpf, g.document, g.guardian,
        g.authorization_checked_at::text AS authorization_checked_at, au.name AS authorization_checked_by_name,
        pr.id AS rule_id,
        pr.name AS rule_name,
        pr.description AS rule_description,
        pr.price::text AS rule_price,
            pr.half_board_price::text AS rule_half_board_price,
            pr.min_age AS rule_min_age, pr.max_age AS rule_max_age, pr.billing_basis AS rule_billing_basis
      FROM reservation_guests g
      LEFT JOIN pricing_rules pr ON pr.id = g.pricing_rule_id
      LEFT JOIN users au ON au.id = g.authorization_checked_by
      WHERE g.reservation_id = ANY($1::uuid[])
      ORDER BY g.created_at ASC
    `,
    [ids]
  );

  return reservationRowsToDto(reservationRows, guestRows, withCharges);
}

function paymentRowsToDto(payments: PaymentRow[]): ReservationPayment[] {
  return payments.map((payment) => ({
    id: payment.id,
    reservationId: payment.reservation_id,
    stage: payment.stage,
    method: payment.method,
    amount: Number(payment.amount),
    note: payment.note,
    entryType: payment.entry_type,
    idempotencyKey: payment.idempotency_key,
    reversedPaymentId: payment.reversed_payment_id,
    createdAt: payment.created_at
  }));
}

async function getReservationPaymentsByIds(reservationIds: string[]) {
  if (reservationIds.length === 0) {
    return new Map<string, ReservationPayment[]>();
  }

  const rows = await query<PaymentRow>(
    `
      SELECT
        id,
        reservation_id,
        stage,
        method,
        amount::text AS amount,
        note,
        idempotency_key::text AS idempotency_key,
        entry_type,
        reversed_payment_id::text AS reversed_payment_id,
        created_at::text AS created_at
      FROM reservation_payments
      WHERE reservation_id = ANY($1::uuid[])
      ORDER BY created_at DESC
    `,
    [reservationIds]
  );

  const paymentsByReservation = new Map<string, ReservationPayment[]>();
  for (const payment of paymentRowsToDto(rows)) {
    const current = paymentsByReservation.get(payment.reservationId) ?? [];
    current.push(payment);
    paymentsByReservation.set(payment.reservationId, current);
  }

  return paymentsByReservation;
}

/** Consumos não cancelados por reserva (view reservation_consumption_totals). */
async function getConsumptionTotalsByIds(reservationIds: string[]) {
  const rows = await query<{ reservation_id: string; consumptions_total: string }>(
    `SELECT reservation_id, consumptions_total::text AS consumptions_total
     FROM reservation_consumption_totals WHERE reservation_id = ANY($1::uuid[])`,
    [reservationIds]
  );
  return new Map(rows.map((row) => [row.reservation_id, moneyToCents(row.consumptions_total)]));
}

export async function getReservationDetailsByIds(reservationIds: string[], withCharges = false) {
  const reservations = await getReservationsByIds(reservationIds, withCharges);
  if (reservations.length === 0) {
    return [];
  }

  const [paymentsByReservation, consumptionsByReservation] = await Promise.all([
    getReservationPaymentsByIds(reservationIds),
    getConsumptionTotalsByIds(reservationIds)
  ]);
  return reservations.map((reservation) => {
    const payments = paymentsByReservation.get(reservation.id) ?? [];
    const totalPaidCentsRaw = payments.reduce((sum, payment) => sum + moneyToCents(payment.amount), 0);
    // Conta da reserva: diárias (total_price) mais consumos. totalPrice continua só com as diárias.
    const consumptionsCents = consumptionsByReservation.get(reservation.id) ?? 0;
    const totalPriceCents = moneyToCents(reservation.totalPrice) + consumptionsCents;
    const totalPaidCents = Math.max(0, totalPaidCentsRaw);
    const balanceDueCents = Math.max(0, totalPriceCents - totalPaidCentsRaw);
    const financialException = totalPaidCentsRaw > totalPriceCents
      ? { type: "overpaid" as const, amount: centsToMoney(totalPaidCentsRaw - totalPriceCents) }
      : totalPaidCentsRaw < 0
        ? { type: "invalid_total" as const, amount: centsToMoney(Math.abs(totalPaidCentsRaw)) }
        : null;
    return {
      ...reservation,
      payments,
      consumptionsTotal: centsToMoney(consumptionsCents),
      totalPaid: centsToMoney(totalPaidCents),
      balanceDue: centsToMoney(balanceDueCents),
      financialException
    };
  });
}

export async function getReservationDetailById(reservationId: string) {
  const [reservation] = await getReservationDetailsByIds([reservationId], true);
  if (!reservation) return null;
  return { ...reservation, group: await getBookingGroupSummary(reservation.bookingGroupId) };
}

// Quartos reservados juntos: cada um com status, total e saldo, mais as somas do grupo.
async function getBookingGroupSummary(bookingGroupId: string | null) {
  if (!bookingGroupId) return null;
  const ids = (await query<{ id: string }>(
    // Criados na mesma transação têm o mesmo created_at: desempata pelo número do quarto.
    `SELECT r.id FROM reservations r
     LEFT JOIN rooms rm ON rm.id = r.room_id
     WHERE r.booking_group_id = $1
     ORDER BY r.created_at, rm.number NULLS LAST, r.id`,
    [bookingGroupId]
  )).map((row) => row.id);
  const members = await getReservationDetailsByIds(ids);
  const order = new Map(ids.map((id, index) => [id, index]));
  members.sort((a, b) => (order.get(a.id) ?? 0) - (order.get(b.id) ?? 0));
  const items = members.map((member) => ({
    id: member.id,
    roomLabel: member.room?.displayNumber ?? "",
    roomType: member.room?.type ?? "",
    checkInDate: member.checkInDate,
    checkOutDate: member.checkOutDate,
    status: member.status,
    // De qual reserva esta saiu numa divisão de estadia: a tela agrupa as partes abaixo dela.
    splitFromReservationId: member.splitFromReservationId,
    people: 1 + member.guests.length,
    nights: member.pricing?.nights ?? null,
    rateType: member.pricing?.rateType ?? null,
    priceSource: member.pricing?.priceSource ?? null,
    billingMode: member.pricing?.ratePlan?.billingMode ?? null,
    dailyRate: member.pricing?.dailyRate ?? null,
    additionalDailyTotal: member.pricing?.additionalDailyTotal ?? 0,
    consumptionsTotal: member.consumptionsTotal,
    totalPrice: centsToMoney(moneyToCents(member.totalPrice) + moneyToCents(member.consumptionsTotal)),
    balanceDue: member.balanceDue,
    paidCents: member.payments.reduce((sum, payment) => sum + moneyToCents(payment.amount), 0)
  }));
  // Quarto cancelado continua na lista, mas não entra no total nem no saldo do grupo.
  const counted = items.filter((item) => item.status !== "Cancelada");
  const totalCents = counted.reduce((sum, item) => sum + moneyToCents(item.totalPrice), 0);
  // O pago a mais numa reserva abate o saldo das outras (ex.: sinal na original de uma estadia dividida).
  const paidCents = counted.reduce((sum, item) => sum + item.paidCents, 0);
  return {
    id: bookingGroupId,
    reservations: items.map(({ paidCents: _paid, ...item }) => item),
    totalPrice: centsToMoney(totalCents),
    paidTotal: centsToMoney(Math.max(0, paidCents)),
    balanceDue: centsToMoney(Math.max(0, totalCents - paidCents))
  };
}

type ReservationDetailDto = NonNullable<Awaited<ReturnType<typeof getReservationDetailById>>>;

async function appendReservationEvent(
  client: { query: (text: string, params?: unknown[]) => Promise<unknown> },
  params: {
    reservationId: string;
    actorId?: string;
    actorType?: "user" | "agents-service" | "system";
    action: string;
    previousState?: unknown;
    nextState?: unknown;
    reason?: string;
    correlationId?: string;
  }
) {
  await client.query(
    `INSERT INTO reservation_events
       (id, reservation_id, actor_type, actor_id, action, previous_state, next_state, reason, correlation_id)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7::jsonb, $8, $9)`,
    [
      randomUUID(), params.reservationId, params.actorType ?? "user", params.actorId ?? null,
      params.action, JSON.stringify(params.previousState ?? null), JSON.stringify(params.nextState ?? null),
      params.reason ?? null, params.correlationId ?? null
    ]
  );
}

reservationsRouter.post(
  "/reservations/:id/payments/:paymentId/reverse",
  requireRole("admin"),
  validate({ params: reservationIdSchema.extend({ paymentId: reservationIdSchema.shape.id }), body: reverseReservationPaymentSchema }),
  asyncHandler(async (req, res) => {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const reservationRows = await client.query<ReservationReferenceRow>(
        `SELECT id FROM reservations WHERE id = $1 FOR UPDATE`, [req.params.id]
      );
      if (!reservationRows.rows[0]) throw new HttpError(404, "Reserva não encontrada.");
      const originalRows = await client.query<PaymentRow>(
        `SELECT id, reservation_id, stage, method, amount::text AS amount, note,
                idempotency_key::text AS idempotency_key, entry_type, reversed_payment_id::text AS reversed_payment_id,
                created_at::text AS created_at
         FROM reservation_payments WHERE id = $1 AND reservation_id = $2 FOR UPDATE`,
        [req.params.paymentId, req.params.id]
      );
      const original = originalRows.rows[0];
      if (!original || original.entry_type !== "payment") throw new HttpError(404, "Pagamento original não encontrado.");
      const duplicate = await client.query<{
        id: string;
        entry_type: "payment" | "reversal";
        amount: string;
        note: string;
        reversed_payment_id: string | null;
      }>(
        `SELECT id, entry_type, amount::text AS amount, note, reversed_payment_id::text AS reversed_payment_id
         FROM reservation_payments WHERE reservation_id = $1 AND idempotency_key = $2 LIMIT 1`,
        [req.params.id, req.body.idempotencyKey]
      );
      if (duplicate.rows[0]) {
        const previous = duplicate.rows[0];
        if (
          previous.entry_type !== "reversal" ||
          previous.reversed_payment_id !== original.id ||
          previous.note !== req.body.reason ||
          moneyToCents(previous.amount) !== -moneyToCents(req.body.amount)
        ) {
          throw new HttpError(409, "A chave de idempotência já foi usada com dados diferentes.");
        }
        await client.query("COMMIT");
        res.status(200).json({ reservation: await getReservationDetailById(req.params.id), idempotent: true });
        return;
      }
      const priorReversals = await client.query<{ reversed: string }>(
        `SELECT COALESCE(SUM(amount), 0)::text AS reversed FROM reservation_payments WHERE reversed_payment_id = $1`,
        [original.id]
      );
      const reversedCents = Math.abs(moneyToCents(priorReversals.rows[0]?.reversed ?? "0"));
      const originalCents = moneyToCents(original.amount);
      const remainingCents = Math.max(0, originalCents - reversedCents);
      if (moneyToCents(req.body.amount) > remainingCents) {
        throw new HttpError(409, "A reversão excede o valor ainda reversível do pagamento.", {
          remaining: centsToMoney(remainingCents)
        });
      }
      await client.query(
        `INSERT INTO reservation_payments
           (id, reservation_id, stage, method, amount, note, idempotency_key, entry_type, reversed_payment_id, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, 'reversal', $8, $9)`,
        [randomUUID(), req.params.id, original.stage, original.method, -req.body.amount,
          req.body.reason, req.body.idempotencyKey, original.id, req.user?.id ?? null]
      );
      await appendReservationEvent(client, {
        reservationId: req.params.id, actorId: req.user?.id,
        actorType: "user", action: "payment_reversed",
        nextState: { paymentId: original.id, amount: req.body.amount }, reason: req.body.reason,
        correlationId: req.body.correlationId ?? req.body.idempotencyKey
      });
      await recordAudit(client, auditActor(req), {
        action: "payment_reversed",
        target: { type: "reservation", id: req.params.id },
        details: { paymentId: original.id, amount: req.body.amount, method: original.method, reason: req.body.reason }
      });
      await client.query("COMMIT");
      res.status(201).json({ reservation: await getReservationDetailById(req.params.id) });
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  })
);

reservationsRouter.post(
  "/reservations/quote",
  validate({ body: reservationQuoteSchema }),
  asyncHandler(async (req, res) => {
    const stayPeriod = resolveReservationStayPeriod({
      checkInRaw: req.body.checkInDate,
      checkOutRaw: req.body.checkOutDate,
      requireCheckIn: true
    });
    if (!stayPeriod) throw new HttpError(400, "A data de check-out deve ser posterior ao check-in.");

    const [roomRows, clientRows, existingRows] = await Promise.all([
      query<RoomForReservationRow>(
        `SELECT rm.id, rm.category_id, rm.capacity, rm.daily_price::text AS daily_price, rm.status,
                c.single_price::text AS single_price, c.couple_price::text AS couple_price,
                c.half_board_price::text AS half_board_price, c.single_half_board_price::text AS single_half_board_price, c.rate_valid_from::text, c.rate_valid_until::text, c.tariff_catalog_code,
                rm.active AND c.active AS bookable
         FROM rooms rm
         INNER JOIN categories c ON c.id = rm.category_id
         WHERE rm.id = $1`,
        [req.body.roomId]
      ),
      query<ClientReferenceRow>(`SELECT id, active FROM clients WHERE id = $1 LIMIT 1`, [req.body.clientId]),
      req.body.reservationId
        ? query<ReservationReferenceRow>(
            `SELECT id, room_id, client_id::text AS client_id, rate_type, base_daily_rate::text AS base_daily_rate,
                    discount_amount::text AS discount_amount, price_source,
                    price_override_reason, priced_by, pricing_snapshot, pricing_input_hash
             FROM reservations WHERE id = $1 LIMIT 1`,
            [req.body.reservationId]
          )
        : Promise.resolve([] as ReservationReferenceRow[])
    ]);
    const room = roomRows[0];
    if (!room) throw new HttpError(404, "Quarto não encontrado.");
    if (isMaintenanceRoomStatus(room.status)) throw new HttpError(400, "Quarto em manutenção não pode receber reservas.");
    if (clientRows.length === 0) throw new HttpError(404, "Cliente não encontrado.");
    if (req.body.reservationId && existingRows.length === 0) throw new HttpError(404, "Reserva não encontrada.");
    assertBookable(room, clientRows[0], existingRows[0]);

    const conflicts = await query<{ id: string }>(
      `SELECT id FROM reservations
       WHERE room_id = $1
          AND status = ANY($5::text[])
          AND ($4::uuid IS NULL OR id <> $4::uuid)
          AND check_in_date < $3::timestamptz
          AND check_out_date > $2::timestamptz
       LIMIT 1`,
      [room.id, stayPeriod.checkInDate.toISOString(), stayPeriod.checkOutDate.toISOString(), req.body.reservationId ?? null, BLOCKING_RESERVATION_STATUSES]
    );
    if (conflicts.length > 0) {
      throw new HttpError(409, "O quarto não está disponível para o período informado.");
    }

    // Mesma idade que a gravação usa: com nascimento, a idade na data de entrada.
    const guests: ReservationGuest[] = resolveCompanions(req.body.guests, {
      reservationId: "", checkInDate: stayPeriod.checkInDate
    }).map((companion) => companion.guest);
    const ruleIds = Array.from(new Set(guests.map((guest) => guest.pricingRuleId).filter((id): id is string => Boolean(id))));
    const pricingRuleRows = await query<PricingRuleRow>(
      `SELECT id, name, description, min_age, max_age, price::text AS price, half_board_price::text AS half_board_price, billing_basis, catalog_code
       FROM pricing_rules WHERE id = ANY($1::uuid[]) OR catalog_code = $2`,
      [ruleIds, room.tariff_catalog_code]
    );
    applyCatalogGuestRules(guests, room, pricingRuleRows);
    const pricingRules = mapPricingRules(pricingRuleRows);
    validateReservationGuests(guests, room.capacity, pricingRules);
    const { pricing } = await resolveReservationPricingSnapshot({
      room,
      guests,
      pricingRules,
      checkInDate: stayPeriod.checkInDate,
      checkOutDate: stayPeriod.checkOutDate,
      body: req.body,
      existing: existingRows[0]
    });

    // Linha a linha dos adicionais para o resumo. Só quando bate com o total calculado
    // (diária manual já inclui todos; um preço preservado de antes pode ter outra conta).
    const charges = pricing.priceSource === "manual" ? [] : additionalGuestCharges(guests, pricingRules, pricing.mealPlan);
    const sum = (basis: "per_daily" | "per_stay") =>
      Math.round(charges.filter((charge) => !charge.included && charge.basis === basis).reduce((total, charge) => total + charge.amount, 0) * 100) / 100;
    const chargesMatch = sum("per_daily") === pricing.additionalDailyTotal && sum("per_stay") === (pricing.additionalStayTotal ?? 0);

    res.json({
      roomId: room.id,
      clientId: req.body.clientId,
      checkInDate: stayPeriod.checkInDate.toISOString(),
      checkOutDate: stayPeriod.checkOutDate.toISOString(),
      totalGuestCount: guests.length + 1,
      pricing,
      additionalGuests: chargesMatch ? charges.filter((charge) => !charge.included) : []
    });
  })
);

export async function listReservationsRead(rawQuery: unknown) {
    const input = reservationListQuerySchema.parse(rawQuery);
    const page = Number(input.page ?? 1);
    const pageSize = Number(input.pageSize ?? input.limit ?? 20);
    const offset = (page - 1) * pageSize;

    const statusFilter = Array.isArray(input.status)
      ? input.status as string[]
      : input.status
        ? [String(input.status)]
        : null;
    const searchParam = (input.search ?? input.q)?.trim() || null;
    const roomId = input.roomId || null;
    const checkInFrom = input.checkInFrom || null;
    const checkInTo = input.checkInTo || null;
    const checkOutFrom = input.checkOutFrom || null;
    const checkOutTo = input.checkOutTo || null;

    // Build a shared WHERE clause applied to both COUNT and SELECT queries.
    // Parameters are positional; we accumulate them in order.
    const params: unknown[] = [];
    const conditions: string[] = [];

    if (statusFilter) {
      params.push(statusFilter);
      conditions.push(`r.status = ANY($${params.length}::text[])`);
    }
    if (searchParam) {
      const escapedSearch = searchParam.replace(/[\\%_]/g, "\\$&");
      params.push(`%${escapedSearch}%`);
      conditions.push(`cl.full_name ILIKE $${params.length} ESCAPE '\\'`);
    }
    if (roomId) {
      params.push(roomId);
      conditions.push(`r.room_id = $${params.length}::uuid`);
    }
    const addCivilBoundary = (value: string, field: "check_in_date" | "check_out_date", inclusive: boolean) => {
      const boundary = hotelCivilDateToUtc(value, 0);
      if (!boundary) throw new HttpError(400, "Filtro de data inválido.");
      params.push(boundary.toISOString());
      conditions.push(`r.${field} ${inclusive ? ">=" : "<"} $${params.length}::timestamptz`);
    };
    if (checkInFrom) addCivilBoundary(checkInFrom, "check_in_date", true);
    if (checkInTo) {
      const nextDate = nextHotelCivilDateToUtc(checkInTo, 0);
      if (!nextDate) throw new HttpError(400, "Filtro de data inválido.");
      params.push(nextDate.toISOString());
      conditions.push(`r.check_in_date < $${params.length}::timestamptz`);
    }
    if (checkOutFrom) addCivilBoundary(checkOutFrom, "check_out_date", true);
    if (checkOutTo) {
      const nextDate = nextHotelCivilDateToUtc(checkOutTo, 0);
      if (!nextDate) throw new HttpError(400, "Filtro de data inválido.");
      params.push(nextDate.toISOString());
      conditions.push(`r.check_out_date < $${params.length}::timestamptz`);
    }

    const whereClause = conditions.length > 0
      ? `WHERE ${conditions.join(" AND ")}`
      : "";

    // COUNT uses same WHERE; LIMIT/OFFSET are appended only on the data query.
    const countParams = [...params];
    const dataParams = [...params, pageSize, offset];
    const limitOffset = `LIMIT $${dataParams.length - 1} OFFSET $${dataParams.length}`;

    const baseQuery = `
      FROM reservations r
      LEFT JOIN rooms rm ON rm.id = r.room_id
      LEFT JOIN clients cl ON cl.id = r.client_id
      LEFT JOIN LATERAL (
        SELECT e.action, e.actor_type, e.created_at, e.reason
        FROM reservation_events e
        WHERE e.reservation_id = r.id
        ORDER BY e.created_at DESC, e.id DESC
        LIMIT 1
      ) AS last_event ON true
      ${whereClause}
    `;

    const [countRows, reservationRows] = await Promise.all([
      query<{ total: string }>(
        `SELECT COUNT(*)::text AS total ${baseQuery}`,
        countParams
      ),
      query<ReservationRow>(
        `
          SELECT
            r.id,
            r.room_id,
            r.client_id,
            r.check_in_date::text AS check_in_date,
            r.check_out_date::text AS check_out_date,
            r.status,
            r.total_price::text AS total_price,
            r.notes,
            r.booking_group_id,
            r.split_from_reservation_id::text AS split_from_reservation_id,
            (SELECT array_agg(part.id::text ORDER BY part.created_at, part.room_id <> r.room_id, part.id) FROM reservations part
             WHERE part.split_from_reservation_id = r.id) AS split_into,
            r.rate_type, r.pricing_snapshot, r.pricing_input_hash,
            r.base_daily_rate::text AS base_daily_rate,
            r.night_count,
            r.additional_daily_total::text AS additional_daily_total,
            r.subtotal_price::text AS subtotal_price,
            r.price_source,
            r.discount_amount::text AS discount_amount,
            r.price_override_reason,
            r.priced_by,
            r.version,
            r.idempotency_key::text AS idempotency_key,
            r.idempotency_fingerprint,
            r.created_at::text AS created_at,
            r.updated_at::text AS updated_at,
            last_event.action AS last_event_action,
            last_event.actor_type AS last_event_actor_type,
            last_event.created_at::text AS last_event_created_at,
            last_event.reason AS last_event_reason,
            rm.number AS room_number, rm.connected_room_number,
            rm.type AS room_type,
            rm.daily_price::text AS room_daily_price,
            cl.full_name AS client_full_name,
            cl.cpf AS client_cpf
          ${baseQuery}
          ORDER BY r.check_in_date DESC, r.created_at DESC, r.id ASC
          ${limitOffset}
        `,
        dataParams
      )
    ]);

    const total = parseInt(countRows[0]?.total ?? "0", 10);

    let items: ReturnType<typeof reservationRowsToDto> = [];
    if (reservationRows.length > 0) {
      const ids = reservationRows.map((row) => row.id);
      const guestRows = await query<GuestRow>(
        `
          SELECT
            g.id,
            g.reservation_id,
            g.name,
            g.age,
            g.pricing_rule_id,
            g.birth_date::text AS birth_date, g.cpf, g.document, g.guardian,
            g.authorization_checked_at::text AS authorization_checked_at, au.name AS authorization_checked_by_name,
            pr.id AS rule_id,
            pr.name AS rule_name,
            pr.description AS rule_description,
            pr.price::text AS rule_price,
            pr.half_board_price::text AS rule_half_board_price,
            pr.min_age AS rule_min_age, pr.max_age AS rule_max_age, pr.billing_basis AS rule_billing_basis
          FROM reservation_guests g
          LEFT JOIN pricing_rules pr ON pr.id = g.pricing_rule_id
          LEFT JOIN users au ON au.id = g.authorization_checked_by
          WHERE g.reservation_id = ANY($1::uuid[])
          ORDER BY g.created_at ASC
        `,
        [ids]
      );
      items = reservationRowsToDto(reservationRows, guestRows);
    }

    return { items, total, page, pageSize };
}

reservationsRouter.get(
  ["/reservations", "/Reservations"],
  validate({ query: reservationListQuerySchema }),
  asyncHandler(async (req, res) => { res.json(await listReservationsRead(req.query)); })
);

type CreateReservationBody = z.output<typeof createReservationSchema>;

/** Grava os acompanhantes na ordem recebida (created_at ordena a lista). */
async function insertCompanions(client: PoolClient, reservationId: string, companions: ResolvedCompanion[]) {
  for (const { guest, identity } of companions) {
    await client.query(
      `INSERT INTO reservation_guests (
         id, reservation_id, name, age, pricing_rule_id, birth_date, cpf, document, guardian,
         authorization_checked_by, authorization_checked_at, created_at
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, clock_timestamp())`,
      [guest.id, reservationId, guest.name, guest.age, guest.pricingRuleId, identity.birthDate, identity.cpf,
        identity.document, identity.guardian, identity.authorizationCheckedBy, identity.authorizationCheckedAt]
    );
  }
}

/**
 * Cria uma reserva dentro da transação aberta por quem chama. Usada pela reserva
 * sozinha e pelo grupo de quartos. `replayed` = a chave de idempotência já existia.
 */
async function createReservationInTransaction(
  client: PoolClient,
  body: CreateReservationBody,
  actor: { id?: string; role?: UserRole },
  options: { bookingGroupId?: string } = {}
): Promise<{ id: string; replayed: boolean }> {
    await client.query(`SELECT pg_advisory_xact_lock(hashtextextended($1, 0))`, [body.idempotencyKey]);

    const stayPeriod = resolveReservationStayPeriod({
      checkInRaw: body.checkInDate,
      checkOutRaw: body.checkOutDate,
      requireCheckIn: true
    });
    if (!stayPeriod) {
      throw new HttpError(400, "A data de check-out deve ser posterior ao check-in.");
    }
    const { checkInDate, checkOutDate } = stayPeriod;
    await client.query(`SELECT pg_advisory_xact_lock(hashtextextended($1, 0))`, [body.roomId]);
    const requestedStatus = body.status ?? "Pendente";
    if (requestedStatus === "Confirmada" && !canManage(actor.role)) {
      throw new HttpError(403, "Somente um administrador pode criar uma reserva já confirmada.");
    }
    if (requestedStatus === "Confirmada" && !body.statusReason) {
      throw new HttpError(400, "Informe a justificativa administrativa para criar Confirmada.");
    }

    const companions = resolveCompanions(body.guests, { reservationId: "", checkInDate, actorId: actor.id ?? null });
    const guests: ReservationGuest[] = companions.map((companion) => companion.guest);
    const fingerprint = reservationRequestFingerprint({
      ratePlanId: body.ratePlanId,
      ratePlanVersion: body.ratePlanVersion,
      roomId: body.roomId,
      clientId: body.clientId,
      checkInDate,
      checkOutDate,
      status: requestedStatus,
      mealPlan: body.mealPlan,
      guests,
      dailyRateOverride: body.dailyRateOverride,
      discountAmount: body.discountAmount,
      priceOverrideReason: body.priceOverrideReason,
      deferDetails: body.deferDetails,
      notes: body.notes
    });
    const existingByKey = await client.query<ReservationReferenceRow>(
      `SELECT id, idempotency_key, idempotency_fingerprint
       FROM reservations
       WHERE idempotency_key = $1
       FOR UPDATE`,
      [body.idempotencyKey]
    );
    if (existingByKey.rows[0]) {
      if (existingByKey.rows[0].idempotency_fingerprint !== fingerprint) {
        throw new HttpError(409, "A chave de idempotência já foi usada com dados diferentes.");
      }
      return { id: existingByKey.rows[0].id, replayed: true };
    }

    const roomRows = await client.query<RoomForReservationRow>(
      `SELECT rm.id, rm.category_id, rm.capacity, rm.daily_price::text AS daily_price, rm.status,
              c.single_price::text AS single_price, c.couple_price::text AS couple_price,
              c.half_board_price::text AS half_board_price, c.single_half_board_price::text AS single_half_board_price, c.rate_valid_from::text, c.rate_valid_until::text, c.tariff_catalog_code,
              rm.active AND c.active AS bookable
       FROM rooms rm
       INNER JOIN categories c ON c.id = rm.category_id
       WHERE rm.id = $1
       FOR UPDATE OF rm`,
      [body.roomId]
    );
    const room = roomRows.rows[0];
    if (!room) throw new HttpError(404, "Quarto nao encontrado.");
    if (isMaintenanceRoomStatus(room.status))
      throw new HttpError(400, "Quarto em manutencao nao pode receber reservas.");

    const clientRows = await client.query<ClientReferenceRow>(
      `SELECT id, active FROM clients WHERE id = $1 LIMIT 1`,
      [body.clientId]
    );
    if ((clientRows.rowCount ?? 0) === 0)
      throw new HttpError(404, "Cliente nao encontrado.");
    assertBookable(room, clientRows.rows[0]);

    const conflicts = await client.query<{ id: string }>(
      `SELECT id FROM reservations
       WHERE room_id = $1
          AND status = ANY($5::text[])
          AND ($4::uuid IS NULL OR id <> $4::uuid)
          AND check_in_date < $3::timestamptz
          AND check_out_date > $2::timestamptz
        LIMIT 1`,
      [body.roomId, checkInDate.toISOString(), checkOutDate.toISOString(), null, BLOCKING_RESERVATION_STATUSES]
    );
    if ((conflicts.rowCount ?? 0) > 0)
      throw new HttpError(409, "Ja existe uma reserva nesse quarto para o periodo informado.");

    if (body.deferDetails) {
      const reservationId = randomUUID();
      await client.query(
        `INSERT INTO reservations (
           id, room_id, client_id, check_in_date, check_out_date, status, total_price,
           discount_amount, version, idempotency_key, idempotency_fingerprint, details_pending, notes, booking_group_id
         ) VALUES ($1, $2, $3, $4, $5, 'Pendente', 0, 0, 1, $6, $7, TRUE, $8, $9)`,
        [reservationId, body.roomId, body.clientId, checkInDate.toISOString(), checkOutDate.toISOString(),
          body.idempotencyKey, fingerprint, body.notes ?? "", options.bookingGroupId ?? null]
      );
      await appendReservationEvent(client, {
        reservationId,
        actorId: actor.id,
        action: "created",
        actorType: "user",
        nextState: { status: requestedStatus, version: 1, detailsPending: true },
        reason: "Preço, alimentação e ocupação serão preenchidos no check-in.",
        correlationId: body.correlationId ?? body.idempotencyKey
      });
      return { id: reservationId, replayed: false };
    }

    const pricingRuleIds = Array.from(
      new Set(
        guests
          .map((guest) => guest.pricingRuleId)
          .filter((id): id is string => Boolean(id))
      )
    );
    const priceRuleRows = await client.query<PricingRuleRow>(
      `SELECT id, name, description, min_age, max_age, price::text AS price, half_board_price::text AS half_board_price, billing_basis, catalog_code
       FROM pricing_rules
       WHERE id = ANY($1::uuid[]) OR catalog_code = $2`,
      [pricingRuleIds, room.tariff_catalog_code]
    );
    applyCatalogGuestRules(guests, room, priceRuleRows.rows);
    const pricingRules = mapPricingRules(priceRuleRows.rows);
    validateReservationGuests(guests, room.capacity, pricingRules);

    const pricingSnapshot = await resolveReservationPricingSnapshot({
      db: client,
      room,
      guests,
      pricingRules,
      checkInDate,
      checkOutDate,
      body: body,
      pricedByUserId: actor.id
    });
    const { pricing, overrideReason, pricedBy, inputHash } = pricingSnapshot;

    const reservationId = randomUUID();
    await client.query(
      `INSERT INTO reservations (
         id, room_id, client_id, check_in_date, check_out_date, status, total_price,
         rate_type, base_daily_rate, night_count, additional_daily_total, subtotal_price,
         price_source, discount_amount, price_override_reason, priced_by,
         idempotency_key, idempotency_fingerprint, pricing_snapshot, pricing_input_hash, details_pending, notes, booking_group_id
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, FALSE, $21, $22)`,
      [
        reservationId,
        body.roomId,
        body.clientId,
        checkInDate.toISOString(),
        checkOutDate.toISOString(),
        requestedStatus,
        pricing.totalPrice,
        pricing.rateType,
        pricing.dailyRate,
        pricing.nights,
        pricing.additionalDailyTotal,
        pricing.subtotal,
        pricing.priceSource,
        pricing.discountAmount,
        overrideReason,
        pricedBy,
        body.idempotencyKey,
        fingerprint,
        JSON.stringify(pricing), inputHash,
        body.notes ?? "",
        options.bookingGroupId ?? null
      ]
    );

    await insertCompanions(client, reservationId, companions);

    await appendReservationEvent(client, {
      reservationId,
      actorId: actor.id,
      action: "created",
      actorType: "user",
      nextState: { status: requestedStatus, version: 1, totalPrice: pricing.totalPrice },
      reason: body.statusReason ?? body.priceOverrideReason,
      correlationId: body.correlationId ?? body.idempotencyKey
    });

    return { id: reservationId, replayed: false };
}

reservationsRouter.post(
  ["/reservations", "/Reservations"],
  validate({ body: createReservationSchema }),
  asyncHandler(async (req, res) => {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const created = await createReservationInTransaction(client, req.body, { id: req.user?.id, role: req.user?.role });
      await client.query("COMMIT");
      const reservation = await getReservationDetailById(created.id);
      if (created.replayed) res.status(200).json({ ...reservation, idempotent: true });
      else res.status(201).json(reservation);
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  })
);

// Chave derivada (formato UUID) da chave do pedido de grupo: repetir o pedido dá as mesmas reservas.
function derivedUuid(key: string, label: string) {
  const hash = createHash("sha256").update(`${key}:${label}`).digest("hex");
  const variant = ((parseInt(hash[16], 16) & 3) | 8).toString(16);
  return `${hash.slice(0, 8)}-${hash.slice(8, 12)}-4${hash.slice(13, 16)}-${variant}${hash.slice(17, 20)}-${hash.slice(20, 32)}`;
}

reservationsRouter.post(
  "/reservations/group",
  validate({ body: createReservationGroupSchema }),
  asyncHandler(async (req, res) => {
    const body = req.body as z.output<typeof createReservationGroupSchema>;
    const bookingGroupId = derivedUuid(body.idempotencyKey, "group");
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      // Travas dos quartos em ordem fixa: duas recepções montando grupos não se travam.
      const roomIds = body.rooms.map((room) => room.roomId);
      for (const roomId of [...roomIds].sort()) {
        await client.query(`SELECT pg_advisory_xact_lock(hashtextextended($1, 0))`, [roomId]);
      }
      const labels = new Map((await client.query<{ id: string; number: number; connected_room_number: number | null }>(
        `SELECT id, number, connected_room_number FROM rooms WHERE id = ANY($1::uuid[])`, [roomIds]
      )).rows.map((room) => [room.id, room.connected_room_number ? `${room.number}/${room.connected_room_number}` : String(room.number)]));

      const created: Array<{ id: string; replayed: boolean }> = [];
      for (const [index, room] of body.rooms.entries()) {
        try {
          created.push(await createReservationInTransaction(client, {
            clientId: body.clientId,
            checkInDate: body.checkInDate,
            checkOutDate: body.checkOutDate,
            status: body.status,
            statusReason: body.statusReason,
            notes: body.notes,
            correlationId: body.correlationId ?? body.idempotencyKey,
            ...room,
            deferDetails: false,
            clearDailyRateOverride: false,
            idempotencyKey: derivedUuid(body.idempotencyKey, `room:${index}`)
          }, { id: req.user?.id, role: req.user?.role }, { bookingGroupId }));
        } catch (error) {
          // Diz qual quarto falhou; nada do grupo é gravado.
          if (error instanceof HttpError) {
            throw new HttpError(error.statusCode, `Quarto ${labels.get(room.roomId) ?? index + 1}: ${error.message}`, error.details);
          }
          throw error;
        }
      }
      await client.query("COMMIT");
      const reservations = await Promise.all(created.map((item) => getReservationDetailById(item.id)));
      const replayed = created.every((item) => item.replayed);
      res.status(replayed ? 200 : 201).json({ bookingGroupId, reservations, ...(replayed ? { idempotent: true } : {}) });
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  })
);

// ---------------------------------------------------------------------------
// Divisão de estadia (add-stay-split): a original fica até a data, com todos;
// quem fica e quem muda de quarto ganham reservas próprias, no mesmo grupo.
// ---------------------------------------------------------------------------

type SplitBody = z.output<typeof splitReservationSchema>;
type SplitPriceAdjustment = NonNullable<SplitBody["prices"]["original"]>;

interface SplitOriginalRow extends ReservationReferenceRow {
  booking_group_id: string | null;
  notes: string;
}

interface SplitPartSummary {
  role: "original" | "stay" | "move";
  id: string | null;
  roomId: string;
  roomLabel: string;
  clientId: string;
  checkInDate: string;
  checkOutDate: string;
  people: number;
  status: string;
  pricing: Pick<ReservationPricingResult, "rateType" | "dailyRate" | "nights" | "additionalDailyTotal" | "subtotal" | "discountAmount" | "totalPrice" | "priceSource">;
}

const ROOM_FOR_RESERVATION_SELECT = `SELECT rm.id, rm.category_id, rm.capacity, rm.daily_price::text AS daily_price, rm.status,
        rm.number, rm.connected_room_number,
        c.single_price::text AS single_price, c.couple_price::text AS couple_price,
        c.half_board_price::text AS half_board_price, c.single_half_board_price::text AS single_half_board_price, c.rate_valid_from::text, c.rate_valid_until::text, c.tariff_catalog_code,
        rm.active AND c.active AS bookable
 FROM rooms rm
 INNER JOIN categories c ON c.id = rm.category_id`;

type SplitRoomRow = RoomForReservationRow & { number: number; connected_room_number: number | null };

function splitRoomLabel(room: SplitRoomRow) {
  return room.connected_room_number ? `${room.number}/${room.connected_room_number}` : String(room.number);
}

/** Preço de um pedaço da estadia, herdando tarifa, alimentação e diária manual da original. */
async function priceSplitPiece(client: PoolClient, params: {
  room: SplitRoomRow;
  companions: ResolvedCompanion[];
  checkInDate: Date;
  checkOutDate: Date;
  original: SplitOriginalRow;
  adjustment?: SplitPriceAdjustment;
  isOriginal: boolean;
  actorId?: string;
  /** Versão atual da tarifa especial da original (a gravada pode ter mudado depois). */
  ratePlanVersion?: number;
}) {
  const guests = params.companions.map((companion) => companion.guest);
  const pricingRuleIds = Array.from(new Set(guests.map((guest) => guest.pricingRuleId).filter((id): id is string => Boolean(id))));
  const priceRuleRows = await client.query<PricingRuleRow>(
    `SELECT id, name, description, min_age, max_age, price::text AS price, half_board_price::text AS half_board_price, billing_basis, catalog_code
     FROM pricing_rules
     WHERE id = ANY($1::uuid[]) OR catalog_code = $2`,
    [pricingRuleIds, params.room.tariff_catalog_code]
  );
  applyCatalogGuestRules(guests, params.room, priceRuleRows.rows);
  const pricingRules = mapPricingRules(priceRuleRows.rows);
  validateReservationGuests(guests, params.room.capacity, pricingRules);
  // O desconto fica na original; as partes começam sem desconto, salvo se a recepção informar.
  const body: PricingAdjustmentBody = {
    ...params.adjustment,
    ...(params.ratePlanVersion ? { ratePlanVersion: params.ratePlanVersion } : {}),
    discountAmount: params.adjustment?.discountAmount ?? (params.isOriginal ? undefined : 0)
  };
  return resolveReservationPricingSnapshot({
    db: client,
    room: params.room,
    guests,
    pricingRules,
    checkInDate: params.checkInDate,
    checkOutDate: params.checkOutDate,
    body,
    existing: params.original,
    pricedByUserId: params.actorId,
    relaxMinimumNights: true
  });
}

function pricingSummary(pricing: ReservationPricingResult): SplitPartSummary["pricing"] {
  const { rateType, dailyRate, nights, additionalDailyTotal, subtotal, discountAmount, totalPrice, priceSource } = pricing;
  return { rateType, dailyRate, nights, additionalDailyTotal, subtotal, discountAmount, totalPrice, priceSource };
}

/**
 * Faz a divisão na transação aberta por quem chama. Com `dryRun`, só calcula (quem chama desfaz).
 * `replayed` = o mesmo pedido já tinha sido gravado.
 */
async function splitReservationInTransaction(
  client: PoolClient,
  reservationId: string,
  body: SplitBody,
  actor: { id?: string },
  options: { dryRun?: boolean } = {}
): Promise<{ replayed: boolean; bookingGroupId: string; originalId: string; partIds: string[]; summary: SplitPartSummary[] }> {
  await client.query(`SELECT pg_advisory_xact_lock(hashtextextended($1, 0))`, [body.idempotencyKey]);
  const original = (await client.query<SplitOriginalRow>(
    `SELECT id, room_id, client_id::text AS client_id, details_pending, rate_type, base_daily_rate::text AS base_daily_rate,
            discount_amount::text AS discount_amount, price_source, price_override_reason, priced_by,
            pricing_snapshot, pricing_input_hash, status, version, total_price::text AS total_price,
            check_in_date::text AS check_in_date, check_out_date::text AS check_out_date,
            booking_group_id::text AS booking_group_id, notes
     FROM reservations WHERE id = $1 FOR UPDATE`,
    [reservationId]
  )).rows[0];
  if (!original) throw new HttpError(404, "Reserva não encontrada.");

  const fingerprint = requestFingerprint({ reservationId, ...body });
  const stayKey = derivedUuid(body.idempotencyKey, "split:stay");
  const moveKey = derivedUuid(body.idempotencyKey, "split:move");
  if (!options.dryRun) {
    const previous = (await client.query<{ id: string; idempotency_fingerprint: string | null; booking_group_id: string }>(
      `SELECT id, idempotency_fingerprint, booking_group_id::text AS booking_group_id FROM reservations
       WHERE idempotency_key = ANY($1::uuid[]) ORDER BY idempotency_key <> $2, id`,
      [[stayKey, moveKey], stayKey]
    )).rows;
    if (previous.length > 0) {
      if (previous.some((row) => row.idempotency_fingerprint !== fingerprint)) {
        throw new HttpError(409, "A chave de idempotência já foi usada com dados diferentes.");
      }
      return { replayed: true, bookingGroupId: previous[0].booking_group_id, originalId: original.id, partIds: previous.map((row) => row.id), summary: [] };
    }
  }

  if (original.version !== body.version) {
    throw new HttpError(409, "A reserva foi alterada por outra operação. Atualize os dados e tente novamente.");
  }
  const today = formatHotelDate(new Date());
  const statuses = splitStatuses(normalizeReservationStatus(original.status ?? "") ?? "", body.splitDate, today);
  if (original.details_pending) {
    throw new HttpError(409, "Complete preço, alimentação e ocupação antes de dividir a estadia.");
  }
  if (original.pricing_snapshot?.ratePlan?.billingMode === "package") {
    throw new HttpError(409, "Reserva de pacote tem datas fixas e não pode ser dividida. Troque a tarifa antes.");
  }
  const originalCheckIn = new Date(original.check_in_date ?? "");
  const originalCheckOut = new Date(original.check_out_date ?? "");
  if (!(formatHotelDate(originalCheckIn) < body.splitDate && body.splitDate < formatHotelDate(originalCheckOut))) {
    throw new HttpError(400, "A data da divisão precisa ficar depois da entrada e antes da saída.");
  }
  const partPeriod = resolveReservationStayPeriod({
    checkInRaw: body.splitDate, checkOutRaw: formatHotelDate(originalCheckOut), requireCheckIn: true
  });
  const originalEnd = resolveReservationStayPeriod({
    checkInRaw: formatHotelDate(originalCheckIn), checkOutRaw: body.splitDate, requireCheckIn: true
  });
  if (!partPeriod || !originalEnd) throw new HttpError(400, "Data da divisão inválida.");

  // Tarifa especial editada depois da reserva: vale a versão atual, que a prévia mostra.
  const ratePlanId = original.pricing_snapshot?.ratePlan?.id;
  const ratePlanVersion = ratePlanId
    ? (await client.query<{ version: number }>(`SELECT version FROM rate_plans WHERE id = $1`, [ratePlanId])).rows[0]?.version
    : undefined;

  const destinationRoomId = body.destination.kind === "room" ? body.destination.roomId : null;
  if (destinationRoomId === original.room_id) {
    throw new HttpError(400, "Escolha outro quarto para quem muda.");
  }
  const roomIds = [original.room_id, ...(destinationRoomId ? [destinationRoomId] : [])].sort();
  for (const roomId of roomIds) {
    await client.query(`SELECT pg_advisory_xact_lock(hashtextextended($1, 0))`, [roomId]);
  }
  const rooms = new Map((await client.query<SplitRoomRow>(
    `${ROOM_FOR_RESERVATION_SELECT} WHERE rm.id = ANY($1::uuid[]) ORDER BY rm.id FOR UPDATE OF rm`, [roomIds]
  )).rows.map((room) => [room.id, room]));
  const originalRoom = rooms.get(original.room_id);
  if (!originalRoom) throw new HttpError(404, "Quarto da reserva não encontrado.");
  const destinationRoom = destinationRoomId ? rooms.get(destinationRoomId) : undefined;
  if (destinationRoomId) {
    if (!destinationRoom) throw new HttpError(404, "Quarto de destino não encontrado.");
    if (isMaintenanceRoomStatus(destinationRoom.status)) throw new HttpError(400, "Quarto de destino em manutenção.");
    assertBookable(destinationRoom, undefined);
  }

  const stored = (await client.query<StoredCompanion & { pricing_rule_id: string | null }>(
    `SELECT ${STORED_COMPANION_COLUMNS}, pricing_rule_id FROM reservation_guests
     WHERE reservation_id = $1 ORDER BY created_at ASC`,
    [original.id]
  )).rows;
  const sides = planSplitSides(stored, body, original.client_id ?? "");
  const newHolder = sides.stay.newHolder ?? sides.move?.newHolder ?? null;
  if (newHolder) {
    const holderRow = (await client.query<ClientReferenceRow>(`SELECT id, active FROM clients WHERE id = $1`, [newHolder.clientId])).rows[0];
    if (!holderRow) throw new HttpError(404, "Cadastro do novo titular não encontrado.");
    assertBookable(originalRoom, holderRow, { room_id: originalRoom.id });
  }

  const keep = (row: (typeof stored)[number]): ResolvedCompanion => ({
    existing: true,
    guest: { id: row.id, reservationId: original.id, name: row.name, age: row.age, pricingRuleId: row.pricing_rule_id },
    identity: storedToIdentity(row)
  });
  // Na parte nova o acompanhante ganha id novo e leva a identificação já conferida.
  const copy = (row: (typeof stored)[number]): ResolvedCompanion => ({
    existing: false,
    guest: { id: randomUUID(), reservationId: "", name: row.name, age: row.age, pricingRuleId: row.pricing_rule_id },
    identity: storedToIdentity(row)
  });

  // 1. A original termina na data da divisão, com todo mundo.
  const originalPrice = await priceSplitPiece(client, {
    room: originalRoom, companions: stored.map(keep), checkInDate: originalCheckIn, checkOutDate: originalEnd.checkOutDate,
    original, adjustment: body.prices.original, isOriginal: true, actorId: actor.id, ratePlanVersion
  });
  const bookingGroupId = original.booking_group_id ?? derivedUuid(body.idempotencyKey, "split:group");
  await client.query(
    `UPDATE reservations
     SET check_out_date = $2, status = $3, total_price = $4, rate_type = $5, base_daily_rate = $6, night_count = $7,
         additional_daily_total = $8, subtotal_price = $9, price_source = $10, discount_amount = $11,
         price_override_reason = $12, priced_by = $13, pricing_snapshot = $14, pricing_input_hash = $15,
         booking_group_id = $16, version = version + 1, updated_at = NOW()
     WHERE id = $1 AND version = $17`,
    [original.id, originalEnd.checkOutDate.toISOString(), statuses.original, originalPrice.pricing.totalPrice,
      originalPrice.pricing.rateType, originalPrice.pricing.dailyRate, originalPrice.pricing.nights,
      originalPrice.pricing.additionalDailyTotal, originalPrice.pricing.subtotal, originalPrice.pricing.priceSource,
      originalPrice.pricing.discountAmount, originalPrice.overrideReason, originalPrice.pricedBy,
      JSON.stringify(originalPrice.pricing), originalPrice.inputHash, bookingGroupId, original.version]
  );
  const summary: SplitPartSummary[] = [{
    role: "original", id: original.id, roomId: originalRoom.id, roomLabel: splitRoomLabel(originalRoom), clientId: original.client_id ?? "",
    checkInDate: originalCheckIn.toISOString(), checkOutDate: originalEnd.checkOutDate.toISOString(),
    people: 1 + stored.length, status: statuses.original, pricing: pricingSummary(originalPrice.pricing)
  }];

  // 2. Partes: quem fica no quarto e, com quarto de destino, quem muda.
  const pieces: Array<{ role: "stay" | "move"; room: SplitRoomRow; side: typeof sides.stay; key: string; adjustment?: SplitPriceAdjustment }> = [
    { role: "stay", room: originalRoom, side: sides.stay, key: stayKey, adjustment: body.prices.stay },
    ...(sides.move && destinationRoom ? [{ role: "move" as const, room: destinationRoom, side: sides.move, key: moveKey, adjustment: body.prices.move }] : [])
  ];
  const partIds: string[] = [];
  for (const piece of pieces) {
    const conflict = await client.query<{ id: string }>(
      `SELECT id FROM reservations
       WHERE room_id = $1 AND status = ANY($4::text[])
         AND check_in_date < $3::timestamptz AND check_out_date > $2::timestamptz
       LIMIT 1`,
      [piece.room.id, partPeriod.checkInDate.toISOString(), partPeriod.checkOutDate.toISOString(), BLOCKING_RESERVATION_STATUSES]
    );
    if ((conflict.rowCount ?? 0) > 0) {
      throw new HttpError(409, `O quarto ${splitRoomLabel(piece.room)} já tem reserva entre ${body.splitDate} e a saída.`);
    }
    const companions = piece.side.companions.map(copy);
    const clientId = piece.side.newHolder?.clientId ?? original.client_id ?? "";
    let priced: Awaited<ReturnType<typeof priceSplitPiece>>;
    try {
      priced = await priceSplitPiece(client, {
        room: piece.room, companions, checkInDate: partPeriod.checkInDate, checkOutDate: partPeriod.checkOutDate,
        original, adjustment: piece.adjustment, isOriginal: false, actorId: actor.id, ratePlanVersion
      });
    } catch (error) {
      if (error instanceof HttpError) throw new HttpError(error.statusCode, `Quarto ${splitRoomLabel(piece.room)}: ${error.message}`, error.details);
      throw error;
    }
    const id = randomUUID();
    const { pricing } = priced;
    await client.query(
      `INSERT INTO reservations (
         id, room_id, client_id, check_in_date, check_out_date, status, total_price,
         rate_type, base_daily_rate, night_count, additional_daily_total, subtotal_price,
         price_source, discount_amount, price_override_reason, priced_by,
         idempotency_key, idempotency_fingerprint, pricing_snapshot, pricing_input_hash, details_pending, notes,
         booking_group_id, split_from_reservation_id
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, FALSE, $21, $22, $23)`,
      [id, piece.room.id, clientId, partPeriod.checkInDate.toISOString(), partPeriod.checkOutDate.toISOString(), statuses.parts,
        pricing.totalPrice, pricing.rateType, pricing.dailyRate, pricing.nights, pricing.additionalDailyTotal, pricing.subtotal,
        pricing.priceSource, pricing.discountAmount, priced.overrideReason, priced.pricedBy,
        piece.key, fingerprint, JSON.stringify(pricing), priced.inputHash, original.notes ?? "", bookingGroupId, original.id]
    );
    await insertCompanions(client, id, companions.map((companion) => ({ ...companion, guest: { ...companion.guest, reservationId: id } })));
    await appendReservationEvent(client, {
      reservationId: id,
      actorId: actor.id,
      actorType: "user",
      action: "created",
      nextState: { status: statuses.parts, version: 1, totalPrice: pricing.totalPrice, splitFromReservationId: original.id },
      reason: `Divisão da estadia em ${body.splitDate}.`,
      correlationId: body.idempotencyKey
    });
    partIds.push(id);
    summary.push({
      role: piece.role, id, roomId: piece.room.id, roomLabel: splitRoomLabel(piece.room), clientId,
      checkInDate: partPeriod.checkInDate.toISOString(), checkOutDate: partPeriod.checkOutDate.toISOString(),
      people: 1 + companions.length, status: statuses.parts, pricing: pricingSummary(pricing)
    });
  }

  await appendReservationEvent(client, {
    reservationId: original.id,
    actorId: actor.id,
    actorType: "user",
    action: "split",
    previousState: {
      checkOutDate: original.check_out_date, status: original.status,
      totalPrice: original.total_price ? Number(original.total_price) : undefined, version: original.version
    },
    nextState: {
      checkOutDate: originalEnd.checkOutDate.toISOString(), status: statuses.original, totalPrice: originalPrice.pricing.totalPrice,
      version: original.version! + 1, splitDate: body.splitDate, partIds, bookingGroupId, requestFingerprint: fingerprint
    },
    reason: `Divisão da estadia em ${body.splitDate}.`,
    correlationId: body.idempotencyKey
  });
  if (statuses.original !== original.status) {
    await appendReservationEvent(client, {
      reservationId: original.id,
      actorId: actor.id,
      actorType: "user",
      action: "status_transition",
      previousState: { status: original.status, version: original.version! + 1 },
      nextState: { status: statuses.original, version: original.version! + 1 },
      reason: "Divisão de estadia: os hóspedes seguem nas reservas novas.",
      correlationId: body.idempotencyKey
    });
  }

  return { replayed: false, bookingGroupId, originalId: original.id, partIds, summary };
}

reservationsRouter.post(
  "/reservations/:id/split/preview",
  validate({ params: reservationIdSchema, body: splitReservationSchema }),
  asyncHandler(async (req, res) => {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const result = await splitReservationInTransaction(client, req.params.id, req.body, { id: req.user?.id }, { dryRun: true });
      // Nada da prévia fica gravado.
      await client.query("ROLLBACK");
      const [original, ...parts] = result.summary;
      res.json({ original, parts });
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  })
);

reservationsRouter.post(
  "/reservations/:id/split",
  validate({ params: reservationIdSchema, body: splitReservationSchema }),
  asyncHandler(async (req, res) => {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const result = await splitReservationInTransaction(client, req.params.id, req.body, { id: req.user?.id });
      await client.query("COMMIT");
      const original = await getReservationDetailById(result.originalId);
      const parts = await Promise.all(result.partIds.map((id) => getReservationDetailById(id)));
      res.status(result.replayed ? 200 : 201).json({
        bookingGroupId: result.bookingGroupId, original, parts, ...(result.replayed ? { idempotent: true } : {})
      });
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  })
);

// Troca no dia: conclui a original hospedada e põe as partes como hospedadas, sem novo check-in.
reservationsRouter.post(
  "/reservations/:id/split/handover",
  validate({ params: reservationIdSchema, body: splitHandoverSchema }),
  asyncHandler(async (req, res) => {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const original = (await client.query<{ id: string; status: string; version: number; check_out_date: string }>(
        `SELECT id, status, version, check_out_date::text AS check_out_date FROM reservations WHERE id = $1 FOR UPDATE`,
        [req.params.id]
      )).rows[0];
      if (!original) throw new HttpError(404, "Reserva não encontrada.");
      if (original.version !== req.body.version) {
        throw new HttpError(409, "A reserva foi alterada por outra operação. Atualize os dados e tente novamente.");
      }
      if (original.status !== "EmAndamento") throw new HttpError(409, "A troca só acontece com os hóspedes hospedados.");
      const parts = (await client.query<{ id: string; status: string; version: number }>(
        `SELECT id, status, version FROM reservations
         WHERE split_from_reservation_id = $1 AND status IN ('Pendente', 'Confirmada')
         ORDER BY created_at, id FOR UPDATE`,
        [original.id]
      )).rows;
      if (parts.length === 0) throw new HttpError(409, "Esta reserva não tem troca de quarto pendente.");
      if (formatHotelDate(new Date()) < formatHotelDate(new Date(original.check_out_date))) {
        throw new HttpError(409, "A troca só pode ser feita a partir da data da divisão.");
      }
      const reason = "Troca de quarto da estadia dividida.";
      await client.query(`UPDATE reservations SET status = 'Concluída', version = version + 1, updated_at = NOW() WHERE id = $1`, [original.id]);
      await appendReservationEvent(client, {
        reservationId: original.id, actorId: req.user?.id, actorType: "user", action: "status_transition",
        previousState: { status: "EmAndamento", version: original.version },
        nextState: { status: "Concluída", version: original.version + 1 }, reason
      });
      for (const part of parts) {
        await client.query(`UPDATE reservations SET status = 'EmAndamento', version = version + 1, updated_at = NOW() WHERE id = $1`, [part.id]);
        await appendReservationEvent(client, {
          reservationId: part.id, actorId: req.user?.id, actorType: "user", action: "status_transition",
          previousState: { status: part.status, version: part.version },
          nextState: { status: "EmAndamento", version: part.version + 1 }, reason
        });
      }
      await client.query("COMMIT");
      res.json({
        original: await getReservationDetailById(original.id),
        parts: await Promise.all(parts.map((part) => getReservationDetailById(part.id)))
      });
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  })
);

reservationsRouter.put(
  ["/reservations/:id", "/Reservations/:id"],
  validate({ params: reservationIdSchema, body: updateReservationSchema }),
  asyncHandler(async (req, res) => {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");

      const existingRows = await client.query<ReservationReferenceRow>(
        `SELECT id, room_id, client_id::text AS client_id, details_pending, rate_type, base_daily_rate::text AS base_daily_rate,
                discount_amount::text AS discount_amount, price_source,
                price_override_reason, priced_by, pricing_snapshot, pricing_input_hash, status, version,
                total_price::text AS total_price,
                check_in_date::text AS check_in_date, check_out_date::text AS check_out_date,
                (split_from_reservation_id IS NOT NULL OR EXISTS (
                  SELECT 1 FROM reservations part WHERE part.split_from_reservation_id = reservations.id
                )) AS split_piece
         FROM reservations
         WHERE id = $1
         LIMIT 1
         FOR UPDATE`,
        [req.params.id]
      );
      const existingReservation = existingRows.rows[0] as (ReservationReferenceRow & { split_piece?: boolean }) | undefined;
      if (!existingReservation) throw new HttpError(404, "Reserva nao encontrada.");
      const operationFingerprint = requestFingerprint(req.body);
      if (req.body.idempotencyKey) {
        const replay = await client.query<{ next_state: { requestFingerprint?: string } | null }>(
          `SELECT next_state FROM reservation_events
           WHERE reservation_id = $1 AND action = 'updated' AND correlation_id = $2
           ORDER BY created_at DESC LIMIT 1`,
          [existingReservation.id, req.body.idempotencyKey]
        );
        if (replay.rows[0]) {
          if (replay.rows[0].next_state?.requestFingerprint !== operationFingerprint) {
            throw new HttpError(409, "A chave de idempotência já foi usada com dados diferentes.");
          }
          await client.query("COMMIT");
          res.status(200).json({ ...(await getReservationDetailById(existingReservation.id)), idempotent: true });
          return;
        }
      }
      if (existingReservation.version !== req.body.version) {
        throw new HttpError(409, "A reserva foi alterada por outra operação. Atualize os dados e tente novamente.");
      }
      const currentStatus = normalizeReservationStatus(existingReservation.status ?? "");
      if (currentStatus === "Cancelada") {
        throw new HttpError(409, "Reservas canceladas não podem ser editadas.");
      }
      // Concluída: a conta já foi fechada; a alteração só entra com o motivo, que vai para o histórico.
      const concluded = currentStatus === "Concluída";
      if (concluded && !req.body.editReason) {
        throw new HttpError(400, "Informe por que está alterando uma reserva já concluída.", { code: "CONCLUDED_EDIT_REASON_REQUIRED" });
      }
      if (existingReservation.details_pending && (req.body.mealPlan === undefined || req.body.guests === undefined)) {
        throw new HttpError(409, "Informe alimentação e ocupação ao completar os dados desta reserva.");
      }
      const roomIds = Array.from(new Set([existingReservation.room_id, req.body.roomId])).sort();
      for (const roomId of roomIds) {
        await client.query(`SELECT pg_advisory_xact_lock(hashtextextended($1, 0))`, [roomId]);
      }
      const roomRows = await client.query<RoomForReservationRow>(
        `SELECT rm.id, rm.category_id, rm.capacity, rm.daily_price::text AS daily_price, rm.status,
                c.single_price::text AS single_price, c.couple_price::text AS couple_price,
                c.half_board_price::text AS half_board_price, c.single_half_board_price::text AS single_half_board_price, c.rate_valid_from::text, c.rate_valid_until::text, c.tariff_catalog_code,
                rm.active AND c.active AS bookable
         FROM rooms rm
         INNER JOIN categories c ON c.id = rm.category_id
         WHERE rm.id = ANY($1::uuid[])
         ORDER BY rm.id
         FOR UPDATE OF rm`,
        [roomIds]
      );
      const room = roomRows.rows.find((item) => item.id === req.body.roomId);
      if (!room) throw new HttpError(404, "Quarto nao encontrado.");
      if (isMaintenanceRoomStatus(room.status))
        throw new HttpError(400, "Quarto em manutencao nao pode receber reservas.");

      const clientRows = await client.query<ClientReferenceRow>(
        `SELECT id, active FROM clients WHERE id = $1 LIMIT 1`,
        [req.body.clientId]
      );
      if ((clientRows.rowCount ?? 0) === 0)
        throw new HttpError(404, "Cliente nao encontrado.");
      assertBookable(room, clientRows.rows[0], existingReservation);

      const stayPeriod = resolveReservationStayPeriod({
        checkInRaw: req.body.checkInDate,
        checkOutRaw: req.body.checkOutDate,
        requireCheckIn: true
      });
      if (!stayPeriod) {
        throw new HttpError(400, "A data de check-out deve ser posterior ao check-in.");
      }
      const { checkInDate, checkOutDate } = stayPeriod;

      const conflicts = await client.query<{ id: string }>(
        `SELECT id FROM reservations
         WHERE room_id = $1
            AND status = ANY($5::text[])
            AND ($4::uuid IS NULL OR id <> $4::uuid)
            AND check_in_date < $3::timestamptz
            AND check_out_date > $2::timestamptz
          LIMIT 1`,
        [req.body.roomId, checkInDate.toISOString(), checkOutDate.toISOString(),
          existingReservation.id, BLOCKING_RESERVATION_STATUSES]
      );
      if ((conflicts.rowCount ?? 0) > 0)
        throw new HttpError(409, "Ja existe uma reserva nesse quarto para o periodo informado.");

      const guestsProvided = req.body.guests !== undefined;
      const storedCompanions = (await client.query<StoredCompanion & { pricing_rule_id: string | null }>(
        `SELECT ${STORED_COMPANION_COLUMNS}, pricing_rule_id
         FROM reservation_guests
         WHERE reservation_id = $1
         ORDER BY created_at ASC`,
        [existingReservation.id]
      )).rows;
      // Ids de acompanhantes desta reserva mantêm CPF, documento e autorização não reenviados.
      const companions: ResolvedCompanion[] = guestsProvided
        ? resolveCompanions(req.body.guests, {
            reservationId: existingReservation.id,
            checkInDate,
            existing: storedCompanions,
            actorId: req.user?.id ?? null
          })
        : storedCompanions.map((row) => ({
            existing: true,
            guest: { id: row.id, reservationId: existingReservation.id, name: row.name, age: row.age, pricingRuleId: row.pricing_rule_id },
            identity: storedToIdentity(row)
          }));
      const guests: ReservationGuest[] = companions.map((companion) => companion.guest);

      if (existingReservation.status === "EmAndamento" || concluded) {
        // Hospedado ou concluída: quem entra agora passa pela regra completa do check-in; quem já
        // estava no quarto antes dela continua só com nome e idade.
        for (const [index, companion] of companions.entries()) {
          const problem = companion.existing
            ? companion.guest.name.trim().length < 2 || companion.guest.age === null
              ? "Complete os nomes e as idades dos acompanhantes antes do check-in."
              : null
            : companionCheckInProblem({ ...companion.guest, ...companion.identity }, index, checkInDate);
          if (problem) throw new HttpError(409, problem);
        }
      }

      const pricingRuleIds = Array.from(
        new Set(
          guests
            .map((guest) => guest.pricingRuleId)
            .filter((id): id is string => Boolean(id))
        )
      );
      const priceRuleRows = await client.query<PricingRuleRow>(
        `SELECT id, name, description, min_age, max_age, price::text AS price, half_board_price::text AS half_board_price, billing_basis, catalog_code
         FROM pricing_rules
         WHERE id = ANY($1::uuid[]) OR catalog_code = $2`,
        [pricingRuleIds, room.tariff_catalog_code]
      );
      applyCatalogGuestRules(guests, room, priceRuleRows.rows);
      const pricingRules = mapPricingRules(priceRuleRows.rows);
      validateReservationGuests(guests, room.capacity, pricingRules);

      const pricingSnapshot = await resolveReservationPricingSnapshot({
        db: client,
        room,
        guests,
        pricingRules,
        checkInDate,
        checkOutDate,
        body: req.body,
        existing: existingReservation,
        pricedByUserId: req.user?.id,
        // Pedaço de estadia dividida: o mínimo de noites já valeu para a estadia inteira.
        relaxMinimumNights: existingReservation.split_piece === true
      });
      const { pricing, overrideReason, pricedBy, inputHash } = pricingSnapshot;

      await client.query(
        `UPDATE reservations
         SET room_id = $1, client_id = $2, check_in_date = $3, check_out_date = $4,
             status = $5, total_price = $6, rate_type = $7, base_daily_rate = $8,
             night_count = $9, additional_daily_total = $10, subtotal_price = $11,
             price_source = $12, discount_amount = $13, price_override_reason = $14,
             priced_by = $15, details_pending = FALSE, version = version + 1, updated_at = NOW(),
             pricing_snapshot = $18, pricing_input_hash = $19
         WHERE id = $16 AND version = $17`,
        [req.body.roomId, req.body.clientId, checkInDate.toISOString(), checkOutDate.toISOString(),
          existingReservation.status, pricing.totalPrice, pricing.rateType, pricing.dailyRate, pricing.nights,
          pricing.additionalDailyTotal, pricing.subtotal, pricing.priceSource, pricing.discountAmount,
          overrideReason, pricedBy, existingReservation.id, req.body.version, JSON.stringify(pricing), inputHash]
      );

      if (guestsProvided) {
        await client.query(
          `DELETE FROM reservation_guests WHERE reservation_id = $1`,
          [existingReservation.id]
        );

        await insertCompanions(client, existingReservation.id, companions);
      }

      await appendReservationEvent(client, {
        reservationId: existingReservation.id,
        actorId: req.user?.id,
        actorType: "user",
        action: "updated",
        previousState: {
          roomId: existingReservation.room_id,
          checkInDate: existingReservation.check_in_date,
          checkOutDate: existingReservation.check_out_date,
          status: existingReservation.status,
          totalPrice: existingReservation.total_price ? Number(existingReservation.total_price) : undefined,
          version: existingReservation.version
        },
        nextState: {
          roomId: req.body.roomId,
          clientId: req.body.clientId,
          checkInDate: checkInDate.toISOString(),
          checkOutDate: checkOutDate.toISOString(),
          totalPrice: pricing.totalPrice,
          status: existingReservation.status,
          version: existingReservation.version! + 1,
          requestFingerprint: operationFingerprint
        },
        reason: req.body.editReason ?? req.body.priceOverrideReason ?? existingReservation.price_override_reason ?? undefined,
        correlationId: req.body.idempotencyKey ?? req.body.correlationId
      });

      await client.query("COMMIT");

      const updatedReservation = await getReservationDetailById(existingReservation.id);
      res.json(updatedReservation);
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  })
);

// Observações: qualquer status, sem mexer em preço, datas ou versão.
reservationsRouter.patch(
  "/reservations/:id/notes",
  validate({ params: reservationIdSchema, body: reservationNotesSchema }),
  asyncHandler(async (req, res) => {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const result = await client.query<{ id: string; notes: string }>(
        `SELECT id, notes FROM reservations WHERE id = $1 FOR UPDATE`,
        [req.params.id]
      );
      const reservation = result.rows[0];
      if (!reservation) throw new HttpError(404, "Reserva nao encontrada.");
      const notes: string = req.body.notes;
      if (notes !== reservation.notes) {
        await client.query(`UPDATE reservations SET notes = $2, updated_at = NOW() WHERE id = $1`, [reservation.id, notes]);
        await appendReservationEvent(client, {
          reservationId: reservation.id,
          actorId: req.user?.id,
          actorType: "user",
          action: "notes_updated",
          previousState: { notes: reservation.notes },
          nextState: { notes }
        });
      }
      await client.query("COMMIT");
      res.json(await getReservationDetailById(reservation.id));
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  })
);

async function cancelReservation(req: Request, res: Response) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const result = await client.query<ReservationReferenceRow>(
      `SELECT id, status, version FROM reservations WHERE id = $1 FOR UPDATE`,
      [req.params.id]
    );
    const reservation = result.rows[0];
    if (!reservation) throw new HttpError(404, "Reserva não encontrada.");
    const operationFingerprint = requestFingerprint(req.body);
    if (req.body.idempotencyKey) {
      const replay = await client.query<{ next_state: { requestFingerprint?: string } | null }>(
        `SELECT next_state FROM reservation_events
         WHERE reservation_id = $1 AND action = 'cancelled' AND correlation_id = $2
         ORDER BY created_at DESC LIMIT 1`,
        [reservation.id, req.body.idempotencyKey]
      );
      if (replay.rows[0]) {
        if (replay.rows[0].next_state?.requestFingerprint !== operationFingerprint) {
          throw new HttpError(409, "A chave de idempotência já foi usada com dados diferentes.");
        }
        await client.query("COMMIT");
        res.status(200).json({ ...(await getReservationDetailById(reservation.id)), idempotent: true });
        return;
      }
    }
    if (reservation.version !== req.body.version) {
      throw new HttpError(409, "A reserva foi alterada por outra operação. Atualize os dados e tente novamente.");
    }
    const currentStatus = normalizeReservationStatus(reservation.status ?? "");
    if (!currentStatus || !canTransitionReservation(currentStatus, "Cancelada")) {
      throw new HttpError(409, "A reserva só pode ser cancelada enquanto estiver Pendente ou Confirmada.");
    }

    await client.query(
      `UPDATE reservations SET status = 'Cancelada', version = version + 1, updated_at = NOW()
       WHERE id = $1 AND version = $2`,
      [reservation.id, reservation.version]
    );
    await appendReservationEvent(client, {
      reservationId: reservation.id,
      actorId: req.user?.id,
      actorType: "user",
      action: "cancelled",
      previousState: { status: reservation.status, version: reservation.version },
      nextState: {
        status: "Cancelada",
        version: reservation.version! + 1,
        requestFingerprint: operationFingerprint
      },
      reason: req.body.reason,
      correlationId: req.body.idempotencyKey ?? req.body.correlationId
    });
    await client.query("COMMIT");
    res.json(await getReservationDetailById(reservation.id));
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

reservationsRouter.post(
  "/reservations/:id/cancel",
  validate({ params: reservationIdSchema, body: cancelReservationSchema }),
  asyncHandler(cancelReservation)
);

reservationsRouter.delete(
  "/Reservations/:id",
  validate({ params: reservationIdSchema, body: cancelReservationSchema }),
  asyncHandler(cancelReservation)
);

reservationsRouter.post(
  "/reservations/:id/transitions",
  validate({ params: reservationIdSchema, body: reservationTransitionSchema }),
  asyncHandler(async (req, res) => {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const existingRows = await client.query<ReservationReferenceRow>(
        `SELECT id, room_id::text AS room_id, status, version, details_pending, check_in_date::text AS check_in_date,
                check_out_date::text AS check_out_date, client_id::text AS client_id
         FROM reservations WHERE id = $1 FOR UPDATE`,
        [req.params.id]
      );
      const reservation = existingRows.rows[0];
      if (!reservation) throw new HttpError(404, "Reserva não encontrada.");
      const operationFingerprint = requestFingerprint(req.body);
      if (req.body.idempotencyKey) {
        const replay = await client.query<{ next_state: { requestFingerprint?: string } | null }>(
          `SELECT next_state FROM reservation_events
           WHERE reservation_id = $1 AND action = 'status_transition' AND correlation_id = $2
           ORDER BY created_at DESC LIMIT 1`,
          [reservation.id, req.body.idempotencyKey]
        );
        if (replay.rows[0]) {
          if (replay.rows[0].next_state?.requestFingerprint !== operationFingerprint) {
            throw new HttpError(409, "A chave de idempotência já foi usada com dados diferentes.");
          }
          await client.query("COMMIT");
          res.status(200).json({ ...(await getReservationDetailById(reservation.id)), idempotent: true });
          return;
        }
      }
      if (reservation.version !== req.body.version) {
        throw new HttpError(409, "A reserva foi alterada por outra operação. Atualize os dados e tente novamente.");
      }
      const currentStatus = normalizeReservationStatus(reservation.status ?? "");
      const targetStatus = normalizeReservationStatus(req.body.targetStatus);
      if (!currentStatus || !targetStatus || !canTransitionReservation(currentStatus, targetStatus)) {
        throw new HttpError(409, "Transição de status inválida.");
      }
      const timingError = transitionTimingError(
        targetStatus,
        new Date(reservation.check_in_date ?? ""),
        new Date(reservation.check_out_date ?? "")
      );
      if (timingError) throw new HttpError(409, timingError);
      if (targetStatus === "EmAndamento") {
        const dataProblem = await checkInDataProblem(client, reservation);
        if (dataProblem) throw new HttpError(409, dataProblem);
        // Ficha de entrada assinada (que bate com os dados de agora) ou "não assinou" com motivo.
        // Vem antes do aviso de quarto ocupado: a confirmação reenvia o mesmo pedido, já com a ficha resolvida.
        const formFingerprint = await checkInFormFingerprint(client, reservation.id);
        if (!(await currentCheckInFormRecord(client, reservation.id, formFingerprint))) {
          const waiver = req.body.checkInFormWaiver;
          if (!waiver) {
            throw new HttpError(409, "Para fazer o check-in, o titular assina a ficha de entrada ou registre por que ele não assinou.", {
              code: "CHECK_IN_FORM_REQUIRED"
            });
          }
          await declineCheckInForm(client, req.user?.id ?? null, reservation.id, waiver.reason);
        }
        await revokePendingCheckInForms(client, reservation.id);
        // Com entrada liberada o dia todo, o hóspede anterior pode ainda não ter saído.
        // É só um aviso: a recepção confirma e o check-in segue.
        if (!req.body.confirmOccupiedRoom) {
          const occupant = (await client.query<{ id: string; name: string | null; check_out_date: string }>(
            `SELECT r.id, c.full_name AS name, r.check_out_date::text AS check_out_date
             FROM reservations r LEFT JOIN clients c ON c.id = r.client_id
             WHERE r.room_id = $1 AND r.id <> $2 AND r.status = 'EmAndamento'
             ORDER BY r.check_out_date ASC LIMIT 1`,
            [reservation.room_id, reservation.id]
          )).rows[0];
          if (occupant) {
            const name = occupant.name?.trim() || "outro hóspede";
            throw new HttpError(409, `O quarto ainda está ocupado por ${name}: o check-out dessa hospedagem não foi feito.`, {
              code: "ROOM_OCCUPIED",
              occupant: { reservationId: occupant.id, name, checkOutDate: new Date(occupant.check_out_date).toISOString() }
            });
          }
        }
      }
      if (targetStatus === "Concluída") {
        // Check-out com consumo: termo assinado (que bate com os consumos de agora) ou "não assinou" com motivo.
        const consumptions = await consumptionsFingerprint(client, reservation.id);
        if (consumptions.count > 0 && !(await currentTermRecord(client, reservation.id, consumptions.fingerprint))) {
          const waiver = req.body.consumptionsSignatureWaiver;
          if (!waiver) {
            throw new HttpError(409, "Para concluir, o hóspede assina o termo de consumos ou registre por que ele não assinou.", {
              code: "CONSUMPTIONS_SIGNATURE_REQUIRED",
              consumptionsTotal: consumptions.total
            });
          }
          await declineSignature(client, req.user?.id ?? null, reservation.id, waiver.reason);
        }
        await revokePendingSignatures(client, reservation.id);
        // Ficha pedida com o hóspede hospedado e não assinada: o link morre no check-out.
        await revokePendingCheckInForms(client, reservation.id);
      }
      await client.query(
        `UPDATE reservations SET status = $1, version = version + 1, updated_at = NOW()
         WHERE id = $2 AND version = $3`,
        [targetStatus, reservation.id, reservation.version]
      );
      await appendReservationEvent(client, {
        reservationId: reservation.id,
        actorId: req.user?.id,
        actorType: "user",
        action: "status_transition",
        previousState: { status: currentStatus, version: reservation.version },
        nextState: {
          status: targetStatus,
          version: reservation.version! + 1,
          requestFingerprint: operationFingerprint
        },
        reason: req.body.reason,
        correlationId: req.body.idempotencyKey ?? req.body.correlationId
      });
      await client.query("COMMIT");
      // Depois do commit: o extrato final vai pelo WhatsApp e a falha só vira aviso na resposta.
      const statementDelivery = targetStatus === "Concluída"
        ? await sendStatementByWhatsapp(req.user?.id ?? null, reservation.id).catch((error: unknown) => {
          console.error("[stay-statement] extrato do check-out não enviado", { reservationId: reservation.id, error: error instanceof Error ? error.message : "unknown" });
          return { status: "failed" as const, reason: "Não foi possível gerar ou enviar o extrato." };
        })
        : undefined;
      res.json({ ...(await getReservationDetailById(reservation.id)), ...(statementDelivery ? { statementDelivery } : {}) });
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  })
);

reservationsRouter.get(
  ["/reservations/:id/payments", "/Reservations/:id/payments"],
  validate({ params: reservationIdSchema }),
  asyncHandler(async (req, res) => {
    const reservation = await getReservationDetailById(req.params.id);
    if (!reservation) {
      throw new HttpError(404, "Reserva nao encontrada.");
    }

    res.json({ items: reservation.payments ?? [] });
  })
);

reservationsRouter.get(
  ["/reservations/:id([0-9a-fA-F-]{36})", "/Reservations/:id([0-9a-fA-F-]{36})"],
  validate({ params: reservationIdSchema }),
  asyncHandler(async (req, res) => {
    const reservation = await getReservationDetailById(req.params.id);
    if (!reservation) throw new HttpError(404, "Reserva não encontrada.");
    res.json(reservation);
  })
);

reservationsRouter.post(
  ["/reservations/:id/payments", "/Reservations/:id/payments"],
  validate({ params: reservationIdSchema, body: createReservationPaymentSchema }),
  asyncHandler(async (req, res) => {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");

      const reservationRows = await client.query<ReservationReferenceRow & { total_price: string }>(
        `
          SELECT
            r.id,
            r.status,
            r.total_price::text AS total_price
          FROM reservations r
          WHERE r.id = $1
          LIMIT 1
          FOR UPDATE
        `,
        [req.params.id]
      );

      const reservation = reservationRows.rows[0];
      if (!reservation) throw new HttpError(404, "Reserva não encontrada.");

      const duplicate = await client.query<{
        id: string;
        stage: ReservationPaymentStage;
        method: ReservationPaymentMethod;
        amount: string;
        note: string;
        entry_type: "payment" | "reversal";
      }>(
        `SELECT id, stage, method, amount::text AS amount, note, entry_type
         FROM reservation_payments
         WHERE reservation_id = $1 AND idempotency_key = $2
         LIMIT 1`,
        [req.params.id, req.body.idempotencyKey]
      );
      if (duplicate.rows[0]) {
        const previous = duplicate.rows[0];
        if (
          previous.entry_type !== "payment" ||
          previous.stage !== req.body.stage ||
          previous.method !== req.body.method ||
          previous.note !== (req.body.note ?? "") ||
          moneyToCents(previous.amount) !== moneyToCents(req.body.amount)
        ) {
          throw new HttpError(409, "A chave de idempotência já foi usada com dados diferentes.");
        }
        await client.query("COMMIT");
        res.status(200).json({ reservation: await getReservationDetailById(req.params.id), idempotent: true });
        return;
      }

      if (reservation.status === "Cancelada") {
        throw new HttpError(400, "Não é possível registrar pagamento para reserva cancelada.");
      }

      const sum = await client.query<{ total_paid: string }>(
        `SELECT COALESCE(SUM(amount), 0)::text AS total_paid
         FROM reservation_payments WHERE reservation_id = $1`,
        [req.params.id]
      );
      const totalPaidCents = moneyToCents(sum.rows[0]?.total_paid ?? "0");
      // A conta inclui os consumos não cancelados: pagar o consumo é um pagamento comum.
      const consumptions = await client.query<{ total: string }>(
        `SELECT COALESCE(consumptions_total, 0)::text AS total FROM reservation_consumption_totals WHERE reservation_id = $1`,
        [req.params.id]
      );
      const balanceDueCents = moneyToCents(reservation.total_price) + moneyToCents(consumptions.rows[0]?.total ?? "0") - totalPaidCents;
      if (moneyToCents(req.body.amount) > Math.max(0, balanceDueCents)) {
        throw new HttpError(409, "O pagamento excede o saldo pendente da reserva.", {
          balanceDue: centsToMoney(Math.max(0, balanceDueCents))
        });
      }

      await client.query(
        `INSERT INTO reservation_payments
           (id, reservation_id, stage, method, amount, note, idempotency_key, entry_type, created_by)
         VALUES ($1, $2, $3, $4, $5, $6, $7, 'payment', $8)`,
        [randomUUID(), req.params.id, req.body.stage, req.body.method, req.body.amount,
          req.body.note ?? "", req.body.idempotencyKey, req.user?.id ?? null]
      );
      await appendReservationEvent(client, {
        reservationId: req.params.id,
        actorId: req.user?.id,
        actorType: "user",
        action: "payment_recorded",
        nextState: {
          amount: req.body.amount,
          balanceDue: centsToMoney(Math.max(0, balanceDueCents - moneyToCents(req.body.amount)))
        },
        correlationId: req.body.correlationId ?? req.body.idempotencyKey
      });

      await client.query("COMMIT");

      const updatedReservation = await getReservationDetailById(req.params.id);
      res.status(201).json({ reservation: updatedReservation });
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  })
);

reservationsRouter.get(
  "/reservations/counter-summary",
  asyncHandler(async (_req, res) => {
    const bounds = hotelDayBounds();
    if (!bounds) throw new HttpError(500, "Não foi possível resolver o dia do hotel.");
    const rows = await query<{
      check_ins_hoje: number;
      check_outs_hoje: number;
      reservas_ativas: number;
      pendencias_vencidas: number;
      occupied_rooms: number;
      total_rooms: number;
    }>(
      `
        SELECT
          -- Troca de quarto de estadia dividida não é chegada (partes) nem saída (original).
          COUNT(*) FILTER (WHERE status <> 'Cancelada' AND split_from_reservation_id IS NULL
            AND check_in_date >= $3::timestamptz AND check_in_date < $4::timestamptz)::int AS check_ins_hoje,
          COUNT(*) FILTER (WHERE status <> 'Cancelada' AND check_out_date >= $3::timestamptz AND check_out_date < $4::timestamptz
            AND NOT EXISTS (
              SELECT 1 FROM reservations part
              WHERE part.split_from_reservation_id = reservations.id AND part.status <> 'Cancelada'
            ))::int AS check_outs_hoje,
          COUNT(*) FILTER (
            WHERE status = ANY($2::text[])
              AND NOT (status IN ('Pendente', 'Confirmada') AND check_out_date < CURRENT_TIMESTAMP)
          )::int AS reservas_ativas,
          COUNT(*) FILTER (
            WHERE status IN ('Pendente', 'Confirmada') AND check_out_date < CURRENT_TIMESTAMP
          )::int AS pendencias_vencidas,
          (
            SELECT COUNT(DISTINCT r.room_id)::int
            FROM reservations r
            INNER JOIN rooms rm ON rm.id = r.room_id
            WHERE rm.status <> $1
              AND r.status = ANY($2::text[])
              AND r.check_in_date < $4::timestamptz
              AND r.check_out_date > $3::timestamptz
          ) AS occupied_rooms,
          (
            SELECT COUNT(*)::int
            FROM rooms
            WHERE status <> $1 AND active
          ) AS total_rooms
        FROM reservations
      `,
      [ROOM_STATUS_MAINTENANCE, ACTIVE_RESERVATION_STATUSES, bounds.start.toISOString(), bounds.end.toISOString()]
    );

    const summary = rows[0] ?? {
      check_ins_hoje: 0,
      check_outs_hoje: 0,
      reservas_ativas: 0,
      pendencias_vencidas: 0,
      occupied_rooms: 0,
      total_rooms: 0
    };

    const monthlyRows = await query<{ month_num: string; taxa: number; quarto_noites: number }>(
      `WITH months AS (
         SELECT date_trunc('month', CURRENT_TIMESTAMP AT TIME ZONE $2)
                  - ((5 - month_offset) * INTERVAL '1 month') AS month_start
         FROM generate_series(0, 5) AS series(month_offset)
       ),
       operational_rooms AS (
         SELECT COUNT(*)::numeric AS room_count
         FROM rooms
         WHERE status <> $1 AND active
       ),
       occupied_nights AS (
         SELECT m.month_start, COUNT(*)::numeric AS nights
         FROM months m
         CROSS JOIN LATERAL generate_series(
           m.month_start,
           m.month_start + INTERVAL '1 month' - INTERVAL '1 day',
           INTERVAL '1 day'
         ) AS days(day_start)
         INNER JOIN reservations r
           ON r.status = ANY($3::text[])
          -- Check-out is a civil-date boundary; noon is not an extra room-night.
          AND (r.check_in_date AT TIME ZONE $2)::date <= days.day_start::date
          AND (r.check_out_date AT TIME ZONE $2)::date > days.day_start::date
         INNER JOIN rooms rm ON rm.id = r.room_id AND rm.status <> $1
         GROUP BY m.month_start
       )
       SELECT
         TO_CHAR(m.month_start, 'MM') AS month_num,
         COALESCE(o.nights, 0)::int AS quarto_noites,
         COALESCE(ROUND(
           COALESCE(o.nights, 0)
           / NULLIF(rooms.room_count * EXTRACT(DAY FROM (m.month_start + INTERVAL '1 month' - m.month_start)), 0)
           * 100,
           1
         ), 0)::float AS taxa
       FROM months m
       LEFT JOIN occupied_nights o ON o.month_start = m.month_start
       CROSS JOIN operational_rooms rooms
       ORDER BY m.month_start`,
      [ROOM_STATUS_MAINTENANCE, HOTEL_TIMEZONE, BLOCKING_RESERVATION_STATUSES]
    );

    const taxaOcupacaoMes = monthlyRows.map((row) => ({
      mes: MONTH_LABELS[row.month_num] ?? row.month_num,
      taxa: row.taxa,
      quartoNoites: row.quarto_noites
    }));

    res.json({
      taxaOcupacaoMes,
      checkInsHoje: summary.check_ins_hoje,
      checkOutsHoje: summary.check_outs_hoje,
      reservasAtivas: summary.reservas_ativas,
      pendenciasVencidas: summary.pendencias_vencidas
    });
  })
);

reservationsRouter.get(
  "/reservations/revenue-summary",
  requireRole("admin"),
  asyncHandler(async (_req, res) => {
    const rows = await query<{
      receita_hoje: string;
      receita_mes_atual: string;
      receita_mes_anterior: string;
      recebida_hoje: string;
      recebida_mes_atual: string;
      recebida_mes_anterior: string;
    }>(
      `
        WITH hotel_clock AS (
          SELECT CURRENT_TIMESTAMP AT TIME ZONE $1 AS now_local
        ),
        reserved AS (
          SELECT
            COALESCE(SUM(r.total_price) FILTER (
              WHERE r.status <> 'Cancelada'
                AND (r.check_in_date AT TIME ZONE $1)::date = now_local::date
            ), 0)::text AS receita_hoje,
            COALESCE(SUM(r.total_price) FILTER (
              WHERE r.status <> 'Cancelada'
                AND date_trunc('month', r.check_in_date AT TIME ZONE $1) = date_trunc('month', now_local)
            ), 0)::text AS receita_mes_atual,
            COALESCE(SUM(r.total_price) FILTER (
              WHERE r.status <> 'Cancelada'
                AND date_trunc('month', r.check_in_date AT TIME ZONE $1) = date_trunc('month', now_local - INTERVAL '1 month')
            ), 0)::text AS receita_mes_anterior
          FROM reservations r CROSS JOIN hotel_clock
        ),
        received AS (
          SELECT
            COALESCE(SUM(p.amount) FILTER (
              WHERE (p.created_at AT TIME ZONE $1)::date = now_local::date
            ), 0)::text AS recebida_hoje,
            COALESCE(SUM(p.amount) FILTER (
              WHERE date_trunc('month', p.created_at AT TIME ZONE $1) = date_trunc('month', now_local)
            ), 0)::text AS recebida_mes_atual,
            COALESCE(SUM(p.amount) FILTER (
              WHERE date_trunc('month', p.created_at AT TIME ZONE $1) = date_trunc('month', now_local - INTERVAL '1 month')
            ), 0)::text AS recebida_mes_anterior
          FROM reservation_payments p CROSS JOIN hotel_clock
        )
        SELECT reserved.*, received.* FROM reserved CROSS JOIN received
      `,
      [HOTEL_TIMEZONE]
    );

    const revenue = rows[0] ?? {
      receita_hoje: "0",
      receita_mes_atual: "0",
      receita_mes_anterior: "0",
      recebida_hoje: "0",
      recebida_mes_atual: "0",
      recebida_mes_anterior: "0"
    };

    const toCivilDate = (value: Date) => {
      const year = value.getUTCFullYear();
      const month = String(value.getUTCMonth() + 1).padStart(2, "0");
      const day = String(value.getUTCDate()).padStart(2, "0");
      return `${year}-${month}-${day}`;
    };
    const currentCivilDate = formatHotelDate(new Date());
    const [currentYear, currentMonth, currentDay] = currentCivilDate.split("-").map(Number);
    const currentMonthStartCivil = toCivilDate(new Date(Date.UTC(currentYear, currentMonth - 1, 1)));
    const nextMonthStartCivil = toCivilDate(new Date(Date.UTC(currentYear, currentMonth, 1)));
    const previousMonthStartCivil = toCivilDate(new Date(Date.UTC(currentYear, currentMonth - 2, 1)));
    const todayEndCivil = toCivilDate(new Date(Date.UTC(currentYear, currentMonth - 1, currentDay + 1)));
    const reportPeriod = (civilFrom: string, civilToExclusive: string) => {
      const from = hotelCivilDateToUtc(civilFrom);
      const to = hotelCivilDateToUtc(civilToExclusive);
      if (!from || !to) throw new HttpError(500, "Não foi possível resolver o período do relatório.");
      return {
        timezone: HOTEL_TIMEZONE,
        civilFrom,
        civilToExclusive,
        from: from.toISOString(),
        to: to.toISOString(),
        interval: "[from,to)"
      };
    };
    const periods = {
      today: reportPeriod(currentCivilDate, todayEndCivil),
      currentMonth: reportPeriod(currentMonthStartCivil, nextMonthStartCivil),
      previousMonth: reportPeriod(previousMonthStartCivil, currentMonthStartCivil)
    };
    const reservedCriterion = "Soma de reservations.total_price para reservas com status diferente de Cancelada, agrupada pela data civil do check-in.";
    const receivedCriterion = "Soma líquida de reservation_payments.amount, incluindo reversões compensatórias, agrupada pela data civil de created_at.";
    const receitaHoje = Number(revenue.receita_hoje);
    const receitaMesAtual = Number(revenue.receita_mes_atual);
    const receitaMesAnterior = Number(revenue.receita_mes_anterior);
    const recebidaHoje = Number(revenue.recebida_hoje);
    const recebidaMesAtual = Number(revenue.recebida_mes_atual);
    const recebidaMesAnterior = Number(revenue.recebida_mes_anterior);

    res.json({
      receitaHoje,
      receitaMesAtual,
      receitaMesAnterior,
      recebidaHoje,
      recebidaMesAtual,
      recebidaMesAnterior,
      metadata: {
        timezone: HOTEL_TIMEZONE,
        indicators: {
          receitaHoje: { value: receitaHoje, period: periods.today, criterion: reservedCriterion },
          receitaMesAtual: { value: receitaMesAtual, period: periods.currentMonth, criterion: reservedCriterion },
          receitaMesAnterior: { value: receitaMesAnterior, period: periods.previousMonth, criterion: reservedCriterion },
          recebidaHoje: { value: recebidaHoje, period: periods.today, criterion: receivedCriterion },
          recebidaMesAtual: { value: recebidaMesAtual, period: periods.currentMonth, criterion: receivedCriterion },
          recebidaMesAnterior: { value: recebidaMesAnterior, period: periods.previousMonth, criterion: receivedCriterion }
        }
      }
    });
  })
);
