export type ReservationStatus =
  | "Pendente"
  | "Confirmada"
  | "EmAndamento"
  | "Concluída"
  | "Concluida"
  | "Cancelada";

export type ReservationPaymentStage = "Confirmacao" | "CheckIn" | "CheckOut";
export type ReservationPaymentMethod = "Dinheiro" | "Pix" | "CartaoDebito" | "CartaoCredito";

export type CompanionGuardian = "child_of_holder" | "ward_of_holder" | "parent_in_group" | "authorized";

export interface CompanionAuthorization {
  checkedAt: string;
  checkedBy: string;
}

export interface GuestForm {
  id?: string;
  name: string;
  age: number | null;
  pricingRuleId: string | null;
  /** AAAA-MM-DD; com ela, a idade sai da data de entrada. */
  birthDate?: string;
  /** Digitado, ou o mascarado que veio da API (mantém o gravado). */
  cpf?: string;
  document?: string;
  guardian?: CompanionGuardian | null;
  authorizationChecked?: boolean;
  authorization?: CompanionAuthorization | null;
}

export interface ReservationGuestDto {
  id: string;
  reservationId: string;
  name: string;
  age: number | null;
  birthDate?: string | null;
  /** CPF gravado (só dígitos); telas antigas podem reenviar o mascarado ***.***.***-25. */
  cpf?: string;
  document?: string;
  guardian?: CompanionGuardian | null;
  authorization?: CompanionAuthorization | null;
  pricingRuleId?: string | null;
  pricingRule?: {
    id: string;
    name: string;
    description?: string;
    price?: number;
  };
}

export interface ReservationPaymentDto {
  id: string;
  reservationId: string;
  stage: ReservationPaymentStage;
  method: ReservationPaymentMethod;
  amount: number;
  note: string;
  entryType?: "payment" | "reversal";
  idempotencyKey?: string | null;
  reversedPaymentId?: string | null;
  createdAt: string;
}

export interface ReservationPricingDto {
  mealPlan?: "breakfast" | "half_board";
  additionalStayTotal?: number;
  rateType: "single" | "couple";
  dailyRate: number | null;
  baseTotal?: number;
  ratePlan?: { id: string; version: number; name: string; billingMode: "daily" | "package"; validFrom: string | null; validUntil: string | null; categoryId: string; amount: number };
  priceSource: "catalog" | "manual";
  nights: number;
  additionalDailyTotal: number;
  subtotal: number;
  discountAmount: number;
  totalPrice: number;
  overrideReason?: string;
}

/** Linha do resumo: quanto um acompanhante paga pela regra de idade (cotação). */
export interface AdditionalGuestChargeDto {
  name: string;
  age: number | null;
  rule: { name: string; minAge: number; maxAge: number } | null;
  amount: number;
  basis: "per_daily" | "per_stay";
}

/** Reserva do mesmo grupo, como o Resumo mostra (campos novos são opcionais em respostas antigas). */
export interface ReservationGroupItemDto {
  id: string;
  roomLabel: string;
  roomType?: string;
  checkInDate?: string;
  checkOutDate?: string;
  status: ReservationStatus;
  /** Diárias mais consumos. */
  totalPrice: number;
  balanceDue: number;
  /** De qual reserva do grupo esta saiu numa divisão de estadia. */
  splitFromReservationId?: string | null;
  people?: number;
  nights?: number | null;
  rateType?: "single" | "couple" | null;
  priceSource?: "catalog" | "manual" | null;
  billingMode?: "daily" | "package" | null;
  dailyRate?: number | null;
  additionalDailyTotal?: number;
  consumptionsTotal?: number;
}

export interface PricingRule {
  id: string;
  name: string;
  description?: string;
  price: number;
  minAge?: number;
  maxAge?: number;
}

export interface ReservationDto {
  id: string;
  roomId: string;
  clientId: string;
  checkInDate: string;
  checkOutDate: string;
  status: ReservationStatus;
  version: number;
  detailsPending?: boolean;
  createdAt?: string;
  updatedAt?: string;
  audit?: {
    action: string;
    actorType: "user" | "agents-service" | "system" | null;
    occurredAt: string | null;
    /** Motivo gravado na última alteração (ex.: por que uma concluída foi alterada). */
    reason?: string | null;
  };
  totalPrice?: number | null;
  notes?: string;
  bookingGroupId?: string | null;
  /** Quartos reservados juntos para o mesmo hóspede (só no detalhe). */
  group?: {
    id: string;
    totalPrice: number;
    /** Pago em todas as reservas do grupo (sem as canceladas). */
    paidTotal?: number;
    balanceDue: number;
    reservations: ReservationGroupItemDto[];
  } | null;
  /** Adicionais por hóspede como foram cobrados; vazio quando a conta não bate com o gravado. */
  additionalGuests?: AdditionalGuestChargeDto[];
  /** Parte de uma estadia dividida: saiu da reserva indicada. */
  splitFromReservationId?: string | null;
  /** Partes criadas a partir desta reserva (vazio se não foi dividida). */
  splitInto?: string[];
  pricing?: ReservationPricingDto | null;
  room?: {
    displayNumber?: string;
    id: string;
    name?: string;
    number?: number;
    type?: string;
    dailyPrice?: number | null;
  };
  client?: {
    id: string;
    name: string;
    fullName?: string;
    cpf: string;
  };
  guests: ReservationGuestDto[];
  payments?: ReservationPaymentDto[];
  totalPaid?: number;
  /** Consumos não cancelados (diárias ficam em totalPrice). */
  consumptionsTotal?: number;
  balanceDue?: number;
  financialException?: {
    type: "overpaid" | "invalid_total";
    amount: number;
  } | null;
}

export interface ReservationsResponse {
  items: ReservationDto[];
  total: number;
  page: number;
  pageSize: number;
}

export interface ReservationsFilters {
  page?: number;
  pageSize?: number;
  search?: string;
  status?: ReservationStatus[];
  roomId?: string;
  checkInFrom?: string;
  checkInTo?: string;
  checkOutFrom?: string;
  checkOutTo?: string;
}

export interface ReservationPaymentInput {
  stage: ReservationPaymentStage;
  method: ReservationPaymentMethod;
  amount: number;
  note?: string;
  idempotencyKey: string;
  correlationId?: string;
}

export interface UpdateReservationStatusDto {
  targetStatus: ReservationStatus;
  version: number;
  reason?: string;
  idempotencyKey?: string;
  correlationId?: string;
}

export interface CreateReservationDto {
  ratePlanId?: string | null;
  ratePlanVersion?: number;
  deferDetails?: boolean;
  mealPlan?: "breakfast" | "half_board";
  roomId: string;
  clientId: string;
  checkInDate: string;
  checkOutDate: string;
  status?: ReservationStatus;
  guests: Array<{
    name: string;
    age: number | null;
    pricingRuleId?: string | null;
  }>;
  dailyRateOverride?: number;
  discountAmount?: number;
  priceOverrideReason?: string;
  clearDailyRateOverride?: boolean;
  notes?: string;
  idempotencyKey: string;
  correlationId?: string;
}

export interface UpdateReservationDto extends Omit<CreateReservationDto, "idempotencyKey"> {
  id: string;
  version: number;
  idempotencyKey?: string;
  correlationId?: string;
}
