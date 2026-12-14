import { randomUUID } from "crypto";
import type { ReservationGuest } from "../../domain/models.js";
import { MASKED_CPF_PATTERN } from "../../utils/cpf.js";
import { HttpError } from "../../utils/http-error.js";
import { formatHotelDate } from "../../utils/reservation.js";

/** Vínculo do menor com o titular (ECA, art. 82). */
export const COMPANION_GUARDIANS = ["child_of_holder", "ward_of_holder", "parent_in_group", "authorized"] as const;
export type CompanionGuardian = (typeof COMPANION_GUARDIANS)[number];
export const ADULT_AGE = 18;

/** Acompanhante como chega na API. Campos ausentes mantêm o que está gravado. */
export interface CompanionInput {
  id?: string;
  name: string;
  age: number | null;
  birthDate?: string | null;
  cpf?: string;
  document?: string;
  guardian?: CompanionGuardian | null;
  authorizationChecked?: boolean;
  pricingRuleId?: string | null;
}

/** Acompanhante gravado (colunas de identificação de reservation_guests). */
export interface StoredCompanion {
  id: string;
  name: string;
  age: number | null;
  birth_date: string | null;
  cpf: string | null;
  document: string;
  guardian: CompanionGuardian | null;
  authorization_checked_by: string | null;
  authorization_checked_at: string | null;
}

export interface CompanionIdentity {
  birthDate: string | null;
  cpf: string | null;
  document: string;
  guardian: CompanionGuardian | null;
  authorizationCheckedBy: string | null;
  authorizationCheckedAt: string | null;
}

export interface ResolvedCompanion {
  guest: ReservationGuest;
  identity: CompanionIdentity;
  /** Já existia nesta reserva (mesmo id). */
  existing: boolean;
}

/** Idade completa em `onDate` (ambas AAAA-MM-DD). */
export function ageOnDate(birthDate: string, onDate: string): number {
  const [by, bm, bd] = birthDate.split("-").map(Number);
  const [y, m, d] = onDate.split("-").map(Number);
  return y - by - (m < bm || (m === bm && d < bd) ? 1 : 0);
}

function companionLabel(name: string, index: number): string {
  return name.trim().length >= 2 ? name.trim() : `acompanhante ${index + 1}`;
}

/**
 * Monta os acompanhantes a gravar. Ids de acompanhantes desta reserva preservam
 * CPF, documento, vínculo e autorização que não vieram no corpo; a idade sai da
 * data de nascimento, na data de entrada.
 */
export function resolveCompanions(
  inputs: CompanionInput[],
  context: { reservationId: string; checkInDate: Date; existing?: StoredCompanion[]; actorId?: string | null; now?: Date }
): ResolvedCompanion[] {
  const checkInCivil = formatHotelDate(context.checkInDate);
  const existing = new Map((context.existing ?? []).map((row) => [row.id, row]));
  const used = new Set<string>();
  const now = (context.now ?? new Date()).toISOString();

  return inputs.map((input, index) => {
    const previous = input.id && !used.has(input.id) ? existing.get(input.id) ?? null : null;
    const id = previous ? previous.id : randomUUID();
    used.add(id);
    const label = companionLabel(input.name, index);

    const birthDate = input.birthDate === undefined ? previous?.birth_date ?? null : input.birthDate;
    let age = input.age;
    if (birthDate) {
      age = ageOnDate(birthDate, checkInCivil);
      if (age < 0) throw new HttpError(400, `A data de nascimento de ${label} é posterior à entrada.`);
      if (age > 120) throw new HttpError(400, `Confira a data de nascimento de ${label}.`);
    }

    const cpfInput = input.cpf;
    const cpf = cpfInput === undefined || MASKED_CPF_PATTERN.test(cpfInput)
      ? previous?.cpf ?? null
      : cpfInput.replace(/\D/g, "") || null;
    const document = input.document === undefined ? previous?.document ?? "" : input.document.trim();
    const guardian = input.guardian === undefined ? previous?.guardian ?? null : input.guardian;

    let authorizationCheckedBy: string | null = null;
    let authorizationCheckedAt: string | null = null;
    if (guardian === "authorized") {
      const kept = previous?.guardian === "authorized" && previous.authorization_checked_at
        ? { by: previous.authorization_checked_by, at: previous.authorization_checked_at }
        : null;
      if (input.authorizationChecked === undefined || input.authorizationChecked === true) {
        if (kept) {
          authorizationCheckedBy = kept.by;
          authorizationCheckedAt = kept.at;
        } else if (input.authorizationChecked === true) {
          authorizationCheckedBy = context.actorId ?? null;
          authorizationCheckedAt = now;
        }
      }
    }

    return {
      existing: Boolean(previous),
      guest: { id, reservationId: context.reservationId, name: input.name, age, pricingRuleId: input.pricingRuleId ?? null },
      identity: { birthDate, cpf, document, guardian, authorizationCheckedBy, authorizationCheckedAt }
    };
  });
}

/** O que falta para o check-in deste acompanhante, ou null. */
export function companionCheckInProblem(
  companion: { name: string; age: number | null } & Pick<CompanionIdentity, "birthDate" | "cpf" | "document" | "guardian" | "authorizationCheckedAt">,
  index: number,
  checkInDate: Date
): string | null {
  if (companion.name.trim().length < 2) return `Informe o nome do acompanhante ${index + 1} antes do check-in.`;
  const label = companion.name.trim();
  if (!companion.birthDate) return `Informe a data de nascimento de ${label} antes do check-in.`;
  if (!companion.cpf && !companion.document.trim()) return `Informe o CPF ou outro documento de ${label} antes do check-in.`;
  const age = ageOnDate(companion.birthDate, formatHotelDate(checkInDate));
  if (age < ADULT_AGE) {
    if (!companion.guardian) return `Informe o vínculo de ${label} (menor de 18 anos) com o titular antes do check-in.`;
    if (companion.guardian === "authorized" && !companion.authorizationCheckedAt) {
      return `Confira a autorização dos pais de ${label} antes do check-in.`;
    }
  }
  return null;
}

export function companionsCheckInError(
  companions: Array<Parameters<typeof companionCheckInProblem>[0]>,
  checkInDate: Date
): string | null {
  for (const [index, companion] of companions.entries()) {
    const problem = companionCheckInProblem(companion, index, checkInDate);
    if (problem) return problem;
  }
  return null;
}

export function storedToIdentity(row: StoredCompanion): CompanionIdentity {
  return {
    birthDate: row.birth_date,
    cpf: row.cpf,
    document: row.document ?? "",
    guardian: row.guardian,
    authorizationCheckedBy: row.authorization_checked_by,
    authorizationCheckedAt: row.authorization_checked_at
  };
}

export const STORED_COMPANION_COLUMNS = `id, name, age, birth_date::text AS birth_date, cpf, document, guardian,
  authorization_checked_by, authorization_checked_at::text AS authorization_checked_at`;

/** Endereço do titular no check-in: CEP, ou país para quem mora fora do Brasil. */
export function holderCheckInProblem(holder: { cep: string; lives_abroad: boolean; country: string } | undefined): string | null {
  if (!holder) return null;
  if (holder.lives_abroad) {
    return holder.country.trim() ? null : "Informe o país do titular no cadastro do hóspede antes do check-in.";
  }
  return /^\d{8}$/.test(holder.cep) ? null : "Informe o CEP do titular no cadastro do hóspede antes do check-in (ou marque que mora fora do Brasil).";
}
