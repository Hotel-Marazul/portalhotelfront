/** Situações da reserva em que o extrato existe (mesma regra do backend). */
export const STATEMENT_STATUSES = ["EmAndamento", "Concluída"];

export function canUseStatement(status: string): boolean {
  return STATEMENT_STATUSES.includes(status);
}

/** Nome do arquivo vindo do Content-Disposition, ou um padrão. */
export function fileNameFromDisposition(header: string | null | undefined, fallback = "extrato.pdf"): string {
  const match = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(header ?? "");
  if (!match) return fallback;
  try {
    return decodeURIComponent(match[1].trim());
  } catch {
    return match[1].trim();
  }
}
