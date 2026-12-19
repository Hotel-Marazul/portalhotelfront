import type { CompanionGuardian, GuestForm, ReservationGuestDto } from "../../types/reservations";
import { formatCPF } from "../../utils/cpf.ts";

/** Vínculo do menor com o titular (ECA, art. 82). */
export const GUARDIAN_OPTIONS: Array<{ value: CompanionGuardian; label: string }> = [
  { value: "child_of_holder", label: "Filho(a) do titular" },
  { value: "ward_of_holder", label: "Sob guarda ou tutela do titular" },
  { value: "parent_in_group", label: "Pai ou mãe entre os acompanhantes" },
  { value: "authorized", label: "Com autorização dos pais" },
];

export const ADULT_AGE = 18;

/** Idade completa em `onDate` (ambas AAAA-MM-DD), como o backend calcula. */
export function ageOnDate(birthDate: string, onDate: string): number | null {
  const birth = /^(\d{4})-(\d{2})-(\d{2})$/.exec(birthDate);
  const on = /^(\d{4})-(\d{2})-(\d{2})$/.exec(onDate);
  if (!birth || !on) return null;
  const [by, bm, bd] = birth.slice(1).map(Number);
  const [y, m, d] = on.slice(1).map(Number);
  const age = y - by - (m < bm || (m === bm && d < bd) ? 1 : 0);
  return age >= 0 && age <= 120 ? age : null;
}

export const isMinor = (guest: Pick<GuestForm, "age">) => guest.age !== null && guest.age < ADULT_AGE;

/** Do detalhe da reserva para o formulário. */
export function guestToForm(guest: ReservationGuestDto): GuestForm {
  return {
    id: guest.id,
    name: guest.name,
    age: guest.age,
    pricingRuleId: guest.pricingRuleId || null,
    birthDate: guest.birthDate ?? "",
    cpf: guest.cpf ?? "",
    document: guest.document ?? "",
    guardian: guest.guardian ?? null,
    authorizationChecked: Boolean(guest.authorization),
    authorization: guest.authorization ?? null,
  };
}

/**
 * O que vai para o PUT. O CPF mascarado volta como veio e o backend mantém o
 * gravado; vínculo e autorização só fazem sentido para menores.
 */
export function companionPayload(guest: GuestForm) {
  const minor = isMinor(guest);
  const guardian = minor ? guest.guardian ?? null : null;
  return {
    ...(guest.id ? { id: guest.id } : {}),
    name: guest.name,
    age: guest.age,
    pricingRuleId: guest.pricingRuleId || null,
    birthDate: guest.birthDate || null,
    cpf: (guest.cpf ?? "").trim(),
    document: (guest.document ?? "").trim(),
    guardian,
    authorizationChecked: guardian === "authorized" && Boolean(guest.authorizationChecked),
  };
}

/** Só o que muda o preço, para a cotação. */
export function pricingGuest(guest: GuestForm) {
  return { name: guest.name, age: guest.age, birthDate: guest.birthDate || null, pricingRuleId: guest.pricingRuleId || null };
}

function formatBirth(value: string) {
  const [y, m, d] = value.split("-");
  return `${d}/${m}/${y}`;
}

/** Linha de identificação na leitura: nascimento, documentos e vínculo. */
export function companionIdentityLine(guest: GuestForm): string {
  const parts: string[] = [];
  if (guest.birthDate) parts.push(`nasc. ${formatBirth(guest.birthDate)}`);
  if (guest.cpf) parts.push(`CPF ${formatCPF(guest.cpf)}`);
  if (guest.document) parts.push(guest.document);
  if (!guest.cpf && !guest.document) parts.push("documento pendente");
  if (isMinor(guest)) {
    const guardian = GUARDIAN_OPTIONS.find((option) => option.value === guest.guardian);
    parts.push(guardian ? guardian.label : "vínculo pendente");
    if (guest.guardian === "authorized") {
      parts.push(guest.authorization
        ? `autorização conferida${guest.authorization.checkedBy ? ` por ${guest.authorization.checkedBy}` : ""}`
        : "autorização a conferir");
    }
  }
  return parts.join(" · ");
}

/** Erro do check-in que se resolve no cadastro do titular (CEP ou país). */
export function isHolderCheckInError(message: string): boolean {
  return /do titular no cadastro/i.test(message) && /antes do check-in/i.test(message);
}

/** Erro do check-in que se resolve na aba Hóspedes. */
export function isCompanionCheckInError(message: string): boolean {
  return /antes do check-in/i.test(message) && /acompanhante|nascimento|documento|vínculo|autorização/i.test(message);
}

/* ---------- Pendências do check-in por pessoa ---------- */

/** Idade na entrada: pelo nascimento quando houver, senão a informada na reserva. */
export function ageAtCheckIn(guest: Pick<GuestForm, "age" | "birthDate">, checkInDate: string): number | null {
  return guest.birthDate ? ageOnDate(guest.birthDate, checkInDate) ?? guest.age : guest.age;
}

/**
 * O que falta de um acompanhante para o check-in, nas palavras da tela.
 * Espelha `companionCheckInProblem` do backend, mas lista tudo de uma vez.
 */
export function companionMissing(guest: GuestForm, checkInDate: string): string[] {
  const missing: string[] = [];
  if (guest.name.trim().length < 2) missing.push("nome");
  if (!guest.birthDate) missing.push("nascimento");
  if (!(guest.cpf ?? "").trim() && !(guest.document ?? "").trim()) missing.push("documento");
  const age = ageAtCheckIn(guest, checkInDate);
  if (age !== null && age < ADULT_AGE) {
    if (!guest.guardian) missing.push("vínculo");
    else if (guest.guardian === "authorized" && !guest.authorizationChecked) missing.push("autorização");
  }
  return missing;
}

export interface HolderAddress {
  cep: string;
  livesAbroad: boolean;
  country: string;
}

/** O que falta do titular para o check-in (espelha `holderCheckInProblem`). */
export function holderMissing(holder: HolderAddress): string[] {
  if (holder.livesAbroad) return holder.country.trim() ? [] : ["país"];
  return /^\d{8}$/.test(holder.cep.replace(/\D/g, "")) ? [] : ["CEP"];
}

/** Chave de quem está aberto na lista: o titular ou o índice do acompanhante. */
export type PersonKey = "holder" | number;

/** Primeira pessoa com dado faltando, na ordem da lista (titular primeiro). */
export function firstPendingPerson(holder: string[] | null, companions: string[][]): PersonKey | null {
  if (holder && holder.length > 0) return "holder";
  const index = companions.findIndex((missing) => missing.length > 0);
  return index >= 0 ? index : null;
}
