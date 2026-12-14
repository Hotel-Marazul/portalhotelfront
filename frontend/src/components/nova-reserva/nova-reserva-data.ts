// Regras puras da nova reserva e do cadastro de cliente, testadas em tests/nova-reserva-data.test.mjs.
import { validateCPF } from "../../utils/cpf.ts";

/* ---------- Cliente ---------- */

export interface ClientFormData {
  fullName: string;
  cpf: string;
  email: string;
  fone: string;
  automovel: string;
  placa: string;
  /** Rua, número e complemento, texto livre. */
  address: string;
  city: string;
  /** UF: vazia ou duas letras. */
  state: string;
  profession: string;
  /** 8 dígitos; opcional no cadastro, exigido no check-in. */
  cep: string;
  neighborhood: string;
  /** Mora fora do Brasil: sem CEP nem UF, com país. */
  livesAbroad: boolean;
  country: string;
}

export type ClientFormMode = "adicionar" | "editar";
export type ClientFormErrors = Partial<Record<keyof ClientFormData, string>>;

export const emptyClientForm: ClientFormData = {
  fullName: "", cpf: "", email: "", fone: "", automovel: "", placa: "", address: "", city: "", state: "", profession: "",
  cep: "", neighborhood: "", livesAbroad: false, country: "",
};

/** 88010001 → 88010-001 enquanto se digita. */
export function formatCep(value: string): string {
  const digits = value.replace(/\D/g, "").slice(0, 8);
  return digits.length > 5 ? `${digits.slice(0, 5)}-${digits.slice(5)}` : digits;
}

/** Endereço que a busca do CEP devolve (`GET /api/cep/:cep`). */
export interface CepAddress {
  cep: string;
  street: string;
  neighborhood: string;
  city: string;
  state: string;
}

/**
 * Preenche rua, bairro, cidade e UF com o que o CEP trouxe. CEP de cidade
 * inteira vem sem rua: aí a rua digitada fica.
 */
export function cepFields(address: CepAddress): Partial<ClientFormData> {
  return {
    ...(address.street ? { address: address.street } : {}),
    ...(address.neighborhood ? { neighborhood: address.neighborhood } : {}),
    city: address.city,
    state: address.state,
  };
}

/** CPF (000.000.000-00) ou CNPJ (00.000.000/0000-00) enquanto se digita. CPF mascarado pelo backend fica como veio. */
export function formatDocument(value: string): string {
  if (value.includes("*")) return value;
  const digits = value.replace(/\D/g, "");
  if (digits.length <= 11) {
    return digits
      .replace(/^(\d{3})(\d)/, "$1.$2")
      .replace(/^(\d{3})\.(\d{3})(\d)/, "$1.$2.$3")
      .replace(/\.(\d{3})(\d)/, ".$1-$2")
      .slice(0, 14);
  }
  return digits
    .replace(/^(\d{2})(\d)/, "$1.$2")
    .replace(/^(\d{2})\.(\d{3})(\d)/, "$1.$2.$3")
    .replace(/\.(\d{3})(\d)/, ".$1/$2")
    .replace(/(\d{4})(\d)/, "$1-$2")
    .slice(0, 18);
}

// Na edição, o CPF vazio ou mascarado não é enviado: o backend mantém o que tem.
const keepsStoredCpf = (cpf: string, mode: ClientFormMode) => mode === "editar" && (cpf.includes("*") || !cpf.trim());

/** As mesmas regras do `clientBodySchema` do backend: para reservar bastam nome e telefone. */
export function validateClientForm(form: ClientFormData, mode: ClientFormMode = "adicionar"): ClientFormErrors {
  const errors: ClientFormErrors = {};
  if (form.fullName.trim().length < 3) errors.fullName = "Informe o nome completo.";
  if (form.fone.trim().length < 8) errors.fone = "Informe um telefone com DDD.";
  const cpf = form.cpf.replace(/\D/g, "");
  if (!keepsStoredCpf(form.cpf, mode) && cpf && !validateCPF(cpf)) errors.cpf = "CPF inválido.";
  const email = form.email.trim();
  if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) errors.email = "E-mail inválido.";
  const state = form.state.trim();
  if (!form.livesAbroad && state && !/^[A-Za-z]{2}$/.test(state)) errors.state = "UF deve ter duas letras.";
  const cep = form.cep.replace(/\D/g, "");
  if (!form.livesAbroad && cep && cep.length !== 8) errors.cep = "CEP deve ter 8 dígitos.";
  return errors;
}

export function clientPayload(form: ClientFormData, mode: ClientFormMode = "adicionar") {
  const { cpf, ...fields } = form;
  return {
    ...fields,
    fullName: fields.fullName.trim(),
    fone: fields.fone.trim(),
    email: fields.email.trim(),
    address: fields.address.trim(),
    city: fields.city.trim(),
    state: fields.livesAbroad ? "" : fields.state.trim().toUpperCase(),
    profession: fields.profession.trim(),
    cep: fields.livesAbroad ? "" : fields.cep.replace(/\D/g, ""),
    neighborhood: fields.neighborhood.trim(),
    country: fields.livesAbroad ? fields.country.trim() : "",
    ...(keepsStoredCpf(cpf, mode) ? {} : { cpf: cpf.replace(/\D/g, "") }),
  };
}

/* ---------- Pessoas ---------- */

export interface Companion {
  kind: "adult" | "child";
  name: string;
  age: number;
  pricingRuleId: string | null;
}

export interface ReservationGuestInput {
  name: string;
  age: number;
  pricingRuleId: string | null;
}

// Idade usada para acompanhante adulto, como a disponibilidade já faz no backend.
export const ADULT_AGE = 18;
// O primeiro acompanhante completa o casal; os seguintes são cobrados pela regra de idade.
export const INCLUDED_COMPANIONS = 1;

/** Adultos primeiro: assim o acompanhante incluído é um adulto, e as crianças pagam pela idade. */
export function orderCompanions(companions: Companion[]): Companion[] {
  return [...companions.filter((c) => c.kind === "adult"), ...companions.filter((c) => c.kind === "child")];
}

export function companionDefaultName(companion: Companion, position: number): string {
  return companion.kind === "adult" ? `Acompanhante ${position}` : `Criança ${position} (${companion.age} anos)`;
}

/** Nomes pendentes ficam vazios; os rótulos visuais não viram identificação do hóspede. */
export function buildGuests(companions: Companion[]): ReservationGuestInput[] {
  return orderCompanions(companions).map((companion) => {
    const name = companion.name.trim();
    return {
      name,
      age: companion.kind === "adult" ? ADULT_AGE : companion.age,
      pricingRuleId: companion.pricingRuleId || null,
    };
  });
}

/** "2 adultos + criança (4)" / "1 adulto + 2 crianças (4 e 7)". O cliente conta como adulto. */
export function peopleSummary(companions: Companion[]): string {
  const adults = 1 + companions.filter((c) => c.kind === "adult").length;
  const ages = companions.filter((c) => c.kind === "child").map((c) => c.age);
  const adultText = `${adults} ${adults === 1 ? "adulto" : "adultos"}`;
  if (ages.length === 0) return adultText;
  const agesText = ages.length === 1 ? String(ages[0]) : `${ages.slice(0, -1).join(", ")} e ${ages[ages.length - 1]}`;
  return `${adultText} + ${ages.length === 1 ? "criança" : `${ages.length} crianças`} (${agesText})`;
}

/* ---------- Quartos ---------- */

export interface AvailableRoom {
  id: string;
  number: number;
  displayNumber?: string;
  type: string;
  capacity: number;
  categoryId?: string;
  couplePrice?: number | null;
  price?: number;
  /** Colchões extras que o grupo precisa neste quarto (preenchido por groupRooms). */
  extraBeds?: number;
}

/** Pessoas além da capacidade do quarto, em colchão extra (igual ao backend). */
export const EXTRA_BED_LIMIT = 2;

/** Rótulo do valor manual: diária total do quarto, ou total do pacote. */
export const manualRateLabel = (billingMode?: "daily" | "package") =>
  billingMode === "package" ? "Total do pacote" : "Diária total do quarto";
export const MANUAL_RATE_HINT = "Já inclui todos os hóspedes: não soma adicional por idade.";

export const extraBedsLabel = (count: number) => `+${count} ${count === 1 ? "colchão" : "colchões"}`;

export interface RoomGroup {
  key: string;
  name: string;
  couplePrice: number | null;
  rooms: AvailableRoom[];
}

/** Acompanhante com esta idade ou mais completa a diária de casal (igual ao backend). */
export const COUPLE_MIN_AGE = 12;

/** Preços da categoria usados para mostrar a diária ao lado dos quartos. */
export interface CategoryRates {
  id: string;
  name: string;
  couplePrice?: number | null;
  price?: number | null;
  singlePrice?: number | null;
  halfBoardPrice?: number | null;
  singleHalfBoardPrice?: number | null;
}
export interface PlanRate { categoryId: string; mealPlan: "breakfast" | "half_board"; occupancy: "single" | "couple"; amount: number }

/**
 * Diária mostrada ao lado dos quartos, pela mesma escolha do backend: tarifa especial
 * escolhida (ou padrão), alimentação e ocupação. Solteiro sem preço próprio paga o casal.
 * O valor cobrado continua vindo da cotação do backend.
 */
export function groupDailyRate(
  category: CategoryRates | undefined,
  options: { mealPlan: "breakfast" | "half_board"; single: boolean; planRates?: PlanRate[] | null },
): { amount: number | null; occupancy: "single" | "couple" } {
  const occupancy = options.single ? "single" : "couple";
  if (!category) return { amount: null, occupancy };
  if (options.planRates) {
    const rate = options.planRates.find((r) => r.categoryId === category.id && r.mealPlan === options.mealPlan && r.occupancy === occupancy);
    return { amount: rate?.amount ?? null, occupancy };
  }
  const couple = options.mealPlan === "half_board" ? category.halfBoardPrice ?? null : category.couplePrice ?? category.price ?? null;
  if (!options.single) return { amount: couple, occupancy };
  const single = options.mealPlan === "half_board" ? category.singleHalfBoardPrice : category.singlePrice;
  return { amount: single ?? couple, occupancy };
}

export const roomLabel = (room: AvailableRoom) => room.displayNumber ?? String(room.number);

/**
 * Agrupa os quartos livres por categoria e separa os que não comportam o grupo,
 * pelo mesmo critério do backend (`capacity + EXTRA_BED_LIMIT >= guestCount`).
 * Quarto que só comporta com colchão leva `extraBeds`.
 */
export function groupRooms(rooms: AvailableRoom[], guestCount: number, categoryNames: Record<string, string> = {}) {
  const fits = rooms
    .filter((room) => room.capacity + EXTRA_BED_LIMIT >= guestCount)
    .map((room) => guestCount > room.capacity ? { ...room, extraBeds: guestCount - room.capacity } : room);
  const excluded = rooms.filter((room) => room.capacity + EXTRA_BED_LIMIT < guestCount).sort((a, b) => a.number - b.number);
  const groups = new Map<string, RoomGroup>();
  for (const room of [...fits].sort((a, b) => a.number - b.number)) {
    const key = room.categoryId ?? room.type;
    const group = groups.get(key) ?? {
      key,
      name: (room.categoryId && categoryNames[room.categoryId]) || room.type,
      couplePrice: room.couplePrice ?? room.price ?? null,
      rooms: [],
    };
    group.rooms.push(room);
    groups.set(key, group);
  }
  return {
    groups: [...groups.values()].sort((a, b) => a.name.localeCompare(b.name, "pt-BR")),
    excluded,
  };
}

const joinPt = (items: string[]) => items.length === 1 ? items[0] : `${items.slice(0, -1).join(", ")} e ${items[items.length - 1]}`;

/** "O 102 não aparece porque comporta só 2 pessoas, mais 2 em colchão." — uma frase por capacidade. */
export function excludedRoomsMessage(excluded: AvailableRoom[]): string {
  const byCapacity = new Map<number, AvailableRoom[]>();
  for (const room of excluded) byCapacity.set(room.capacity, [...(byCapacity.get(room.capacity) ?? []), room]);
  return [...byCapacity.entries()]
    .sort(([a], [b]) => a - b)
    .map(([capacity, rooms]) => {
      const people = `${capacity} ${capacity === 1 ? "pessoa" : "pessoas"}, mais ${EXTRA_BED_LIMIT} em colchão`;
      return rooms.length === 1
        ? `O ${roomLabel(rooms[0])} não aparece porque comporta só ${people}.`
        : `Os quartos ${joinPt(rooms.map(roomLabel))} não aparecem porque comportam só ${people}.`;
    })
    .join(" ");
}

/* ---------- Preço e período ---------- */

export interface PriceAdjustment {
  dailyRateOverride: string;
  discountAmount: string;
  priceOverrideReason: string;
}

export const hasPriceAdjustment = (adjustment: PriceAdjustment) =>
  adjustment.dailyRateOverride.trim() !== "" || Number(adjustment.discountAmount.replace(",", ".")) > 0;

const toAmount = (value: string) => value.trim() ? Number(value.trim().replace(",", ".")) : undefined;

/** Campos do ajuste já convertidos, ou a mensagem do primeiro erro. */
export function parsePriceAdjustment(adjustment: PriceAdjustment):
  | { error: string }
  | { error: null; dailyRateOverride?: number; discountAmount?: number; priceOverrideReason?: string } {
  const dailyRateOverride = toAmount(adjustment.dailyRateOverride);
  const discountAmount = toAmount(adjustment.discountAmount);
  if (dailyRateOverride !== undefined && (!Number.isFinite(dailyRateOverride) || dailyRateOverride <= 0)) {
    return { error: "Informe uma diária válida." };
  }
  if (discountAmount !== undefined && (!Number.isFinite(discountAmount) || discountAmount < 0)) {
    return { error: "Informe um desconto válido." };
  }
  const reason = adjustment.priceOverrideReason.trim();
  if ((dailyRateOverride !== undefined || (discountAmount ?? 0) > 0) && !reason) {
    return { error: "Informe o motivo do ajuste manual de preço." };
  }
  if (reason && reason.length < 3) return { error: "O motivo do ajuste precisa de pelo menos 3 letras." };
  return {
    error: null,
    ...(dailyRateOverride !== undefined ? { dailyRateOverride } : {}),
    ...(discountAmount !== undefined ? { discountAmount } : {}),
    ...(reason ? { priceOverrideReason: reason } : {}),
  };
}

/** Datas no formato AAAA-MM-DD do calendário do hotel. */
export function periodError(checkIn: string | null, checkOut: string | null): string | null {
  if (!checkIn || !checkOut) return null;
  return checkOut <= checkIn ? "O check-out deve ser posterior ao check-in." : null;
}

/* ---------- Vários quartos ---------- */

/** Um quarto a mais do grupo: ocupação, alimentação, tarifa, quarto e ajuste próprios. */
export interface ExtraRoom {
  key: string;
  companions: Companion[];
  mealPlan: "breakfast" | "half_board";
  ratePlan: { id: string; version: number; name?: string; billingMode?: "daily" | "package" } | null;
  roomId: string;
  adjustment: PriceAdjustment;
}

export const emptyExtraRoom = (): ExtraRoom => ({
  key: crypto.randomUUID(),
  // O responsável do quarto conta como o primeiro adulto; um acompanhante adulto completa o casal.
  companions: [{ kind: "adult", name: "", age: 18, pricingRuleId: null }],
  mealPlan: "breakfast",
  ratePlan: null,
  roomId: "",
  adjustment: { dailyRateOverride: "", discountAmount: "", priceOverrideReason: "" },
});

/** Campos do quarto prontos para a API, ou o erro que impede. */
export function extraRoomPayload(room: ExtraRoom) {
  const adjustment = parsePriceAdjustment(room.adjustment);
  if (adjustment.error !== null) return { error: adjustment.error } as const;
  return {
    error: null,
    body: {
      roomId: room.roomId,
      mealPlan: room.mealPlan,
      ...(room.ratePlan ? { ratePlanId: room.ratePlan.id, ratePlanVersion: room.ratePlan.version } : { ratePlanId: null }),
      guests: buildGuests(room.companions),
      ...(adjustment.dailyRateOverride !== undefined ? { dailyRateOverride: adjustment.dailyRateOverride } : {}),
      ...(adjustment.discountAmount !== undefined ? { discountAmount: adjustment.discountAmount } : {}),
      ...(adjustment.priceOverrideReason ? { priceOverrideReason: adjustment.priceOverrideReason } : {}),
    },
  } as const;
}

const QUERY_DAY = /^\d{4}-\d{2}-\d{2}$/;
const QUERY_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const queryDate = (value: string | null) => {
  if (!value || !QUERY_DAY.test(value)) return null;
  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(year, month - 1, day, 12);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day ? date : null;
};

/**
 * `/reservas?nova=1&quarto=<id>&entrada=AAAA-MM-DD&saida=AAAA-MM-DD` (atalho do assistente).
 * Valor estranho é ignorado: o modal abre vazio nesse campo.
 */
export function newReservationFromQuery(params: { get(name: string): string | null }) {
  const checkInDate = queryDate(params.get("entrada"));
  const checkOutDate = queryDate(params.get("saida"));
  const datesOk = Boolean(checkInDate && checkOutDate && checkOutDate > checkInDate);
  const room = params.get("quarto");
  return {
    ...(datesOk ? { checkInDate, checkOutDate } : {}),
    ...(datesOk && room && QUERY_UUID.test(room) ? { roomId: room } : {})
  };
}

/** "Ana · 10 anos" e a faixa da regra "(6 a 11 anos)", para o resumo da Nova reserva. */
export function additionalGuestLabel(guest: { name: string; age: number | null; rule: { minAge: number; maxAge: number } | null }, index: number) {
  const name = guest.name.trim() || `Acompanhante ${index + 1}`;
  const age = guest.age === null ? "" : ` · ${guest.age} ${guest.age === 1 ? "ano" : "anos"}`;
  const rule = guest.rule
    ? guest.rule.maxAge >= 99 ? `${guest.rule.minAge}+ anos` : `${guest.rule.minAge} a ${guest.rule.maxAge} anos`
    : "";
  return { title: `${name}${age}`, range: rule };
}
