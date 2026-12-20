import { z } from "zod";
import { normalizeReservationDateInput } from "../../utils/reservation.js";
import { isValidCpf, MASKED_CPF_PATTERN } from "../../utils/cpf.js";
import { COMPANION_GUARDIANS } from "./companions.js";

const reservationStatusValueSchema = z
  .enum(["Pendente", "Confirmada", "EmAndamento", "Concluída", "Concluida", "Cancelada"])
  .transform((value) => (value === "Concluida" ? "Concluída" : value));

const paymentStageSchema = z.enum(["Confirmacao", "CheckIn", "CheckOut"]);
const paymentMethodSchema = z.enum(["Dinheiro", "Pix", "CartaoDebito", "CartaoCredito"]);
const moneySchema = z.coerce.number()
  .finite()
  .nonnegative()
  .max(1_000_000)
  .refine((value) => Math.abs(value * 100 - Math.round(value * 100)) < 1e-8, {
    message: "Use no máximo duas casas decimais."
  });
const positiveMoneySchema = moneySchema.refine((value) => value > 0, { message: "O valor deve ser maior que zero." });
const uuidSchema = z.string().uuid();

const guestSchema = z.object({
  id: uuidSchema.optional(),
  name: z.string().trim().max(200).refine((value) => value === "" || value.length >= 2, {
    message: "Informe pelo menos dois caracteres ou deixe o nome para o check-in."
  }).default(""),
  age: z.number().int().min(0).max(120).nullable(),
  // Identificação do acompanhante; ausente mantém o que está gravado.
  birthDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a data de nascimento no formato AAAA-MM-DD.")
    .refine((value) => !Number.isNaN(Date.parse(`${value}T12:00:00Z`)) && new Date(`${value}T12:00:00Z`).toISOString().startsWith(value), "Data de nascimento inválida.")
    .nullable().optional(),
  cpf: z.string().trim().max(14)
    .refine((value) => value === "" || MASKED_CPF_PATTERN.test(value) || isValidCpf(value), { message: "CPF do acompanhante inválido." })
    .optional(),
  document: z.string().trim().max(120, "Use no máximo 120 caracteres no documento.").optional(),
  guardian: z.enum(COMPANION_GUARDIANS).nullable().optional(),
  authorizationChecked: z.boolean().optional(),
  pricingRuleId: uuidSchema.nullable().optional()
});

const reservationDateSchema = z
  .string()
  .trim()
  .refine((value) => normalizeReservationDateInput(value, "checkIn") !== null, {
    message: "Data da reserva inválida."
  });

const civilDateSchema = z
  .string()
  .regex(/^\d{4}-\d{2}-\d{2}$/, "Use a data no formato AAAA-MM-DD.")
  .refine((value) => normalizeReservationDateInput(value, "checkIn") !== null, "Data inválida.");

// Observações livres da reserva (pedido do hóspede, combinados). Não entram no preço.
const reservationNotesValueSchema = z.string().trim().max(1000, "Use no máximo 1000 caracteres nas observações.");

const reservationBodySchema = z.object({
  roomId: uuidSchema,
  ratePlanId: uuidSchema.nullable().optional(),
  ratePlanVersion: z.number().int().positive().optional(),
  mealPlan: z.enum(["breakfast", "half_board"]).optional(),
  clientId: uuidSchema,
  checkInDate: reservationDateSchema,
  checkOutDate: reservationDateSchema,
  status: reservationStatusValueSchema.optional().default("Pendente"),
  statusReason: z.string().trim().min(3).max(500).optional(),
  guests: z.array(guestSchema).max(100).default([]),
  deferDetails: z.boolean().optional().default(false),
  dailyRateOverride: positiveMoneySchema.optional(),
  discountAmount: moneySchema.optional(),
  priceOverrideReason: z.string().trim().min(3).max(500).optional(),
  clearDailyRateOverride: z.boolean().optional().default(false),
  notes: reservationNotesValueSchema.optional(),
  idempotencyKey: uuidSchema,
  correlationId: uuidSchema.optional()
});

type PricingAdjustmentData = {
  ratePlanId?: string | null;
  ratePlanVersion?: number;
  dailyRateOverride?: number;
  discountAmount?: number;
  priceOverrideReason?: string;
};

function validatePricingAdjustment(
  data: PricingAdjustmentData,
  context: z.RefinementCtx
) {
  if (data.ratePlanId && !data.ratePlanVersion) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["ratePlanId"], message: "Informe a versão da tarifa especial." });
  }
  const hasDiscount = Number(data.discountAmount ?? 0) > 0;
  const hasManualAdjustment = data.dailyRateOverride !== undefined || hasDiscount;

  if (hasManualAdjustment && !data.priceOverrideReason) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["priceOverrideReason"],
      message: "Informe o motivo do ajuste manual de preço."
    });
  }
}

export const reservationQuoteSchema = reservationBodySchema
  .omit({ status: true, statusReason: true, idempotencyKey: true, correlationId: true, deferDetails: true, notes: true })
  .extend({ reservationId: uuidSchema.optional() })
  .superRefine(validatePricingAdjustment);

export const createReservationSchema = reservationBodySchema.superRefine((data, context) => {
  if (data.deferDetails) {
    if (data.status !== "Pendente") {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ["status"], message: "Uma reserva parcial deve iniciar como Pendente." });
    }
    if (data.ratePlanId || data.guests.length > 0 || data.mealPlan !== undefined || data.dailyRateOverride !== undefined || (data.discountAmount ?? 0) > 0 || data.priceOverrideReason !== undefined) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ["deferDetails"], message: "Deixe hóspedes, alimentação e valores para o check-in." });
    }
    return;
  }
  validatePricingAdjustment(data, context);
  if (data.status !== "Pendente" && data.status !== "Confirmada") {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["status"],
      message: "A criação só pode iniciar como Pendente ou Confirmada."
    });
  }
  if (data.status === "Confirmada" && !data.statusReason) {
    context.addIssue({
      code: z.ZodIssueCode.custom,
      path: ["statusReason"],
      message: "Informe a justificativa administrativa para criar Confirmada."
    });
  }
});

// Vários quartos para o mesmo hóspede e período: uma reserva por quarto, criadas juntas.
const groupRoomSchema = reservationBodySchema
  .pick({ roomId: true, ratePlanId: true, ratePlanVersion: true, mealPlan: true, guests: true,
    dailyRateOverride: true, discountAmount: true, priceOverrideReason: true })
  .superRefine(validatePricingAdjustment);

export const createReservationGroupSchema = reservationBodySchema
  .pick({ clientId: true, checkInDate: true, checkOutDate: true, status: true, statusReason: true,
    notes: true, idempotencyKey: true, correlationId: true })
  .extend({ rooms: z.array(groupRoomSchema).min(2, "Escolha pelo menos dois quartos.").max(10) })
  .superRefine((data, context) => {
    if (new Set(data.rooms.map((room) => room.roomId)).size !== data.rooms.length) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ["rooms"], message: "O mesmo quarto foi escolhido duas vezes." });
    }
    if (data.status !== "Pendente" && data.status !== "Confirmada") {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ["status"], message: "A criação só pode iniciar como Pendente ou Confirmada." });
    }
    if (data.status === "Confirmada" && !data.statusReason) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: ["statusReason"], message: "Informe a justificativa administrativa para criar Confirmada." });
    }
  });

export const updateReservationSchema = reservationBodySchema
  .omit({ idempotencyKey: true, status: true, statusReason: true, guests: true, deferDetails: true, notes: true })
  .extend({
    guests: z.array(guestSchema).max(100).optional(),
    version: z.coerce.number().int().positive(),
    idempotencyKey: uuidSchema.optional(),
    /** Reserva concluída: por que está sendo alterada. Vai para o histórico, não para o motivo do preço. */
    editReason: z.string().trim().min(3).max(500).optional()
  })
  .superRefine(validatePricingAdjustment);

export const reservationNotesSchema = z.object({
  notes: reservationNotesValueSchema
});

export const reservationIdSchema = z.object({
  id: uuidSchema
});

const versionSchema = z.coerce.number().int().positive();

export const reservationTransitionSchema = z.object({
  targetStatus: reservationStatusValueSchema,
  version: versionSchema,
  reason: z.string().trim().min(3).max(500).optional(),
  idempotencyKey: uuidSchema.optional(),
  correlationId: uuidSchema.optional(),
  /** A recepção viu o aviso de quarto ainda ocupado e decidiu iniciar mesmo assim. */
  confirmOccupiedRoom: z.boolean().optional(),
  /** Check-out com consumo sem a assinatura do termo: a recepção registra por que o hóspede não assinou. */
  consumptionsSignatureWaiver: z.object({ reason: z.string().trim().min(3).max(300) }).strict().optional(),
  /** Check-in sem a ficha de entrada assinada: a recepção registra por que o titular não assinou. */
  checkInFormWaiver: z.object({ reason: z.string().trim().min(3).max(300) }).strict().optional()
}).superRefine((data, context) => {
  if (data.targetStatus === "Cancelada" && !data.reason) {
    context.addIssue({ code: z.ZodIssueCode.custom, path: ["reason"], message: "Informe o motivo do cancelamento." });
  }
});

export const cancelReservationSchema = z.object({
  version: versionSchema,
  reason: z.string().trim().min(3).max(500),
  idempotencyKey: uuidSchema.optional(),
  correlationId: uuidSchema.optional()
});

export const createReservationPaymentSchema = z.object({
  stage: paymentStageSchema,
  method: paymentMethodSchema,
  amount: positiveMoneySchema,
  note: z.string().trim().max(500).optional().default(""),
  idempotencyKey: uuidSchema,
  correlationId: uuidSchema.optional()
});

export const reverseReservationPaymentSchema = z.object({
  amount: positiveMoneySchema,
  reason: z.string().trim().min(3).max(500),
  idempotencyKey: uuidSchema,
  correlationId: uuidSchema.optional()
});

const reservationStatusFilterSchema = z.preprocess(
  (value) => {
    if (value === undefined) return undefined;
    const values = Array.isArray(value) ? value : [value];
    return values
      .filter((item): item is string => typeof item === "string")
      .flatMap((item) => item.split(","))
      .map((item) => item.trim())
      .filter(Boolean);
  },
  z.array(reservationStatusValueSchema).min(1).max(5)
);

export const reservationListQuerySchema = z.object({
  page: z.coerce.number().int().min(1).max(10_000).default(1),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  pageSize: z.coerce.number().int().min(1).max(100).optional(),
  status: reservationStatusFilterSchema.optional(),
  search: z.string().trim().max(100).optional(),
  q: z.string().trim().max(100).optional(),
  roomId: uuidSchema.optional(),
  checkInFrom: civilDateSchema.optional(),
  checkInTo: civilDateSchema.optional(),
  checkOutFrom: civilDateSchema.optional(),
  checkOutTo: civilDateSchema.optional()
}).superRefine((data, context) => {
  const ranges: Array<[keyof typeof data, keyof typeof data, string]> = [
    ["checkInFrom", "checkInTo", "checkInTo"],
    ["checkOutFrom", "checkOutTo", "checkOutTo"]
  ];
  for (const [fromKey, toKey, path] of ranges) {
    const from = data[fromKey];
    const to = data[toKey];
    if (from && to && to < from) {
      context.addIssue({ code: z.ZodIssueCode.custom, path: [path], message: "Data final deve ser posterior à inicial." });
    }
  }
});

// Divisão de estadia: ajuste de preço de cada parte (ausente = herda da original).
const splitPriceSchema = z.object({
  dailyRateOverride: positiveMoneySchema.optional(),
  discountAmount: moneySchema.optional(),
  priceOverrideReason: z.string().trim().min(3).max(500).optional()
}).strict();

export const splitReservationSchema = z.object({
  version: versionSchema,
  idempotencyKey: uuidSchema,
  splitDate: civilDateSchema,
  holderMoves: z.boolean().default(false),
  movingGuestIds: z.array(uuidSchema).max(100).default([]),
  destination: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("room"), roomId: uuidSchema }),
    z.object({ kind: z.literal("leave") })
  ]),
  newHolder: z.object({ clientId: uuidSchema, guestId: uuidSchema }).optional(),
  prices: z.object({
    original: splitPriceSchema.optional(),
    stay: splitPriceSchema.optional(),
    move: splitPriceSchema.optional()
  }).default({})
});

export const splitHandoverSchema = z.object({
  version: versionSchema
});
