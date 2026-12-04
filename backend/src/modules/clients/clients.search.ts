import { canManage, type UserRole } from "../../types/auth.js";

export interface ClientSearch {
  /** Padrão ILIKE para nome, e-mail e telefone. */
  text: string;
  /** Dígitos do CPF; vazio quando a busca não deve olhar o CPF. */
  cpf: string;
  /** Gerente e Administrador buscam por parte do CPF; a Recepção só pelo CPF inteiro. */
  cpfMatch: "partial" | "exact";
}

/**
 * A resposta mostra o CPF mascarado. Se a Recepção pudesse buscar por pedaços,
 * bastaria acrescentar um dígito por vez para descobrir o CPF inteiro.
 */
export function buildClientSearch(value: unknown, role: UserRole | null | undefined): ClientSearch {
  const cpfMatch = canManage(role) ? "partial" : "exact";
  if (typeof value !== "string") return { text: "", cpf: "", cpfMatch };

  const normalized = value.trim().slice(0, 100);
  const escaped = normalized.replace(/[\\%_]/g, "\\$&");
  const digits = normalized.replace(/\D/g, "");
  const cpf = cpfMatch === "partial" ? (digits ? `%${digits}%` : "") : (digits.length === 11 ? digits : "");
  return { text: escaped ? `%${escaped}%` : "", cpf, cpfMatch };
}
