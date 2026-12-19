import { formatReservationCalendarDate, parseReservationDate } from "../../utils/reservation.ts";

/** Ficha de entrada como a página do titular recebe (rota pública `check-in-form/view`). */
export interface PublicCheckInForm {
  holder: {
    name: string;
    cpf: string;
    phone: string;
    email: string;
    address: string;
    neighborhood: string;
    city: string;
    state: string;
    cep: string;
    country: string;
    livesAbroad: boolean;
    profession: string;
    vehicle: string;
    plate: string;
  };
  companions: Array<{ name: string; age: number | null; guardian: string | null }>;
  room: { label: string; category: string };
  checkInDate: string;
  checkOutDate: string;
  nights: number;
  dailyTotal: number;
  paidTotal: number;
  rules: string[];
  declaration: string;
  consent: string;
}

export interface CheckInFormSignResult {
  signedAt: string;
  holderName: string;
}

/** Situação da ficha, como o backend devolve. */
export type CheckInFormState =
  | { state: "none" }
  | { state: "pending"; expiresAt: string }
  | { state: "signed"; signedAt: string }
  | { state: "declined"; reason: string; declinedAt: string }
  | { state: "stale" };

/** Reserva confirmada no dia da entrada (até a saída): mesma regra do check-in no backend. */
export function isArrivalWindow(checkInDate: string, checkOutDate: string, now = new Date()): boolean {
  const checkOut = parseReservationDate(checkOutDate);
  return formatReservationCalendarDate(now) >= formatReservationCalendarDate(parseReservationDate(checkInDate))
    && now.getTime() < checkOut.getTime();
}

/** A ficha existe a partir do dia da entrada, com o hóspede em casa e depois da saída. */
export function canUseCheckInForm(status: string, checkInDate: string, checkOutDate: string, now = new Date()): boolean {
  if (status === "EmAndamento" || status === "Concluída") return true;
  return status === "Confirmada" && isArrivalWindow(checkInDate, checkOutDate, now);
}

/**
 * A recepção pede a assinatura no dia da entrada, antes do check-in, ou com o hóspede já hospedado
 * enquanto a ficha não estiver assinada (quem entrou antes da ficha existir ou não quis assinar no check-in).
 */
export function canAskCheckInForm(
  status: string, checkInDate: string, checkOutDate: string, form: CheckInFormState | null, now = new Date()
): boolean {
  if (status === "EmAndamento") return form !== null && form.state !== "signed";
  return status === "Confirmada" && isArrivalWindow(checkInDate, checkOutDate, now);
}

/** Rótulo curto da ficha na reserva aberta. */
export function checkInFormLabel(state: CheckInFormState | null): string | null {
  switch (state?.state) {
    case "signed": return "Ficha assinada";
    case "declined": return "Ficha não assinada";
    case "pending": return "Aguardando assinatura da ficha";
    case "stale": return "Dados mudaram: assinar de novo";
    default: return null;
  }
}

/** Endereço numa linha, como o PDF mostra. */
export function holderAddressLine(holder: PublicCheckInForm["holder"]): string {
  const cityState = [holder.city, holder.state].filter(Boolean).join(" — ");
  const cep = /^\d{8}$/.test(holder.cep) ? `CEP ${holder.cep.slice(0, 5)}-${holder.cep.slice(5)}` : holder.cep ? `CEP ${holder.cep}` : "";
  const parts = [holder.address, holder.neighborhood, cityState, cep];
  if (holder.livesAbroad && holder.country) parts.push(holder.country);
  return parts.filter((part) => part.trim() !== "").join(", ");
}

export function companionLine(companion: PublicCheckInForm["companions"][number]): string {
  const age = companion.age === null ? "" : ` · ${companion.age} ${companion.age === 1 ? "ano" : "anos"}`;
  return `${companion.name}${age}${companion.guardian ? ` · ${companion.guardian}` : ""}`;
}

/** Check-in sem a ficha resolvida: o backend responde 409 com este código. */
export function checkInFormRequired(error: unknown): boolean {
  const response = (error as { response?: { status?: number; data?: { details?: { code?: unknown } } } })?.response;
  return response?.status === 409 && response.data?.details?.code === "CHECK_IN_FORM_REQUIRED";
}
