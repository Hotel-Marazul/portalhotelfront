export function isValidCpf(raw: string): boolean {
  const cpf = raw.replace(/\D/g, "");
  if (cpf.length !== 11 || /^(\d)\1{10}$/.test(cpf)) return false;

  const calc = (digits: string, weights: number[]) =>
    digits.split("").reduce((sum, d, i) => sum + Number(d) * weights[i], 0);

  const w1 = [10, 9, 8, 7, 6, 5, 4, 3, 2];
  const r1 = (calc(cpf.slice(0, 9), w1) * 10) % 11;
  const d1 = r1 >= 10 ? 0 : r1;
  if (d1 !== Number(cpf[9])) return false;

  const w2 = [11, 10, 9, 8, 7, 6, 5, 4, 3, 2];
  const r2 = (calc(cpf.slice(0, 10), w2) * 10) % 11;
  const d2 = r2 >= 10 ? 0 : r2;
  return d2 === Number(cpf[10]);
}

/** CPF como a recepção vê: só os dois últimos dígitos. */
export function maskCpf(cpf: string | null | undefined): string {
  if (!cpf) return "";
  return `***.***.***-${cpf.replace(/\D/g, "").slice(-2)}`;
}

/** O valor mascarado devolvido pela API, reenviado sem alteração. */
export const MASKED_CPF_PATTERN = /^\*{3}\.\*{3}\.\*{3}-\d{2}$/;
