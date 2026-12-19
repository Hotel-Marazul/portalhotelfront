/** O que a página do hóspede recebe do backend (rotas públicas de assinatura). */
export interface PublicStatement {
  holder: { name: string; cpf: string };
  room: { label: string; category: string };
  checkInDate: string;
  checkOutDate: string;
  nights: number;
  consumptions: Array<{ createdAt: string; itemName: string; quantity: number; unitPrice: number; amount: number }>;
  consumptionsTotal: number;
  dailyTotal: number;
  paidTotal: number;
  balanceDue: number;
  termText: string;
  expiresAt: string | null;
}

export interface SignResult {
  signedAt: string;
  holderName: string;
  holderCpf: string;
  balanceDue: number;
}

const TIME_ZONE = "America/Sao_Paulo";

export const brl = (value: number) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export function shortDate(iso: string): string {
  return new Date(iso).toLocaleDateString("pt-BR", { timeZone: TIME_ZONE, day: "2-digit", month: "2-digit" });
}

export function fullDate(iso: string): string {
  return new Date(iso).toLocaleDateString("pt-BR", { timeZone: TIME_ZONE });
}

export function dayAndTime(iso: string): string {
  const time = new Date(iso).toLocaleTimeString("pt-BR", { timeZone: TIME_ZONE, hour: "2-digit", minute: "2-digit" });
  return `${shortDate(iso)} às ${time}`;
}

export function firstName(name: string): string {
  return name.trim().split(/\s+/)[0] ?? "";
}

/** Link usado, vencido, revogado ou desconhecido: a página mostra sempre a mesma tela. */
export function isInvalidLinkStatus(status: number): boolean {
  return status === 400 || status === 404 || status === 410;
}

/**
 * Encaixa o desenho (largura × altura da tela) num quadro de 600×200 sem distorcer:
 * devolve a escala e o deslocamento para centralizar.
 */
export function fitInto(width: number, height: number, target = { width: 600, height: 200 }) {
  const scale = Math.min(target.width / width, target.height / height);
  return { scale, dx: (target.width - width * scale) / 2, dy: (target.height - height * scale) / 2 };
}
