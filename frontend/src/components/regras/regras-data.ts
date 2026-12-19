// Regras puras do painel "Regras do hotel", testadas em tests/regras-data.test.mjs.

export const MAX_RULES = 30;
export const MIN_RULE_LENGTH = 3;
export const MAX_RULE_LENGTH = 300;

/** Campos vazios somem; os demais vão sem espaços nas pontas, na ordem da tela. */
export function cleanRules(values: string[]): string[] {
  return values.map((value) => value.trim()).filter(Boolean);
}

/** Mesma validação do backend, para avisar antes de salvar. */
export function rulesError(values: string[]): string | null {
  const rules = cleanRules(values);
  if (rules.length === 0) return "Deixe pelo menos uma regra.";
  if (rules.length > MAX_RULES) return `No máximo ${MAX_RULES} regras.`;
  if (rules.some((rule) => rule.length < MIN_RULE_LENGTH)) return `Cada regra precisa de pelo menos ${MIN_RULE_LENGTH} caracteres.`;
  if (rules.some((rule) => rule.length > MAX_RULE_LENGTH)) return `Cada regra tem no máximo ${MAX_RULE_LENGTH} caracteres.`;
  return null;
}
