export interface ClientSearch {
  /** Padrão ILIKE para nome, e-mail e telefone. */
  text: string;
  /** Padrão ILIKE para os dígitos do CPF; vazio quando a busca não tem dígito. */
  cpf: string;
}

/** Todos os perfis veem o CPF inteiro, então todos buscam por parte dele. */
export function buildClientSearch(value: unknown): ClientSearch {
  if (typeof value !== "string") return { text: "", cpf: "" };

  const normalized = value.trim().slice(0, 100);
  const escaped = normalized.replace(/[\\%_]/g, "\\$&");
  const digits = normalized.replace(/\D/g, "");
  return { text: escaped ? `%${escaped}%` : "", cpf: digits ? `%${digits}%` : "" };
}
