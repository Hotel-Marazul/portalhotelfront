import { createHash } from "node:crypto";
import { query } from "../../db/client.js";
import { HttpError } from "../../utils/http-error.js";
import { getReservationDetailsByIds } from "../reservations/reservations.routes.js";

/** Situações em que o extrato existe: hóspede em casa ou estadia encerrada. */
export const STATEMENT_STATUSES = ["EmAndamento", "Concluída"];

export const HOTEL_INFO = {
  name: "Hotel Marazul",
  address: "Avenida Aimoré, 250 · Curumim, Capão da Canoa — RS",
  phone: "(51) 9 8218-0262"
};

export type StatementTerm =
  | { kind: "none" }
  | { kind: "blank" }
  | { kind: "signed"; signedAt: string; signaturePng: Buffer }
  | { kind: "declined"; reason: string; declinedAt: string };

export interface StatementConsumption {
  id: string;
  createdAt: string;
  itemName: string;
  quantity: number;
  unitPrice: number;
  amount: number;
}

export interface StatementPayment {
  createdAt: string;
  stage: string;
  method: string;
  amount: number;
  reversal: boolean;
}

/** Tudo o que o PDF, a página do hóspede e o hash da assinatura mostram. */
export interface StatementData {
  reservationId: string;
  reservationCode: string;
  status: string;
  holder: { name: string; cpf: string; phone: string; phoneE164: string | null };
  companions: string[];
  room: { label: string; category: string };
  checkInDate: string;
  checkOutDate: string;
  nights: number;
  dailyTotal: number;
  consumptions: StatementConsumption[];
  consumptionsTotal: number;
  payments: StatementPayment[];
  paidTotal: number;
  balanceDue: number;
  term: StatementTerm;
}

export function formatCpf(raw: string | null | undefined): string {
  const digits = String(raw ?? "").replace(/\D/g, "");
  return digits.length === 11 ? digits.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4") : "";
}

const cents = (value: number | string) => Math.round(Number(value) * 100);

interface ExtraRow {
  cpf: string | null;
  fone: string;
  fone_e164: string | null;
  category: string | null;
}

/**
 * Monta o extrato a partir do detalhe da reserva (mesmo saldo da aba Pagamentos),
 * dos consumos não cancelados e do CPF completo do titular.
 */
export async function loadStatementData(reservationId: string, term: StatementTerm = { kind: "none" }): Promise<StatementData> {
  const [detail] = await getReservationDetailsByIds([reservationId]);
  if (!detail) throw new HttpError(404, "Reserva não encontrada.");
  const [extra] = await query<ExtraRow>(
    `SELECT c.cpf, c.fone, c.fone_e164, cat.name AS category
     FROM reservations r
     JOIN clients c ON c.id = r.client_id
     LEFT JOIN rooms ro ON ro.id = r.room_id
     LEFT JOIN categories cat ON cat.id = ro.category_id
     WHERE r.id = $1`,
    [reservationId]
  );
  const consumptions = await query<{ id: string; created_at: Date; item_name: string; quantity: number; unit_price: string; amount: string }>(
    `SELECT id, created_at, item_name, quantity, unit_price::text AS unit_price, amount::text AS amount
     FROM reservation_consumptions
     WHERE reservation_id = $1 AND cancelled_at IS NULL
     ORDER BY created_at, id`,
    [reservationId]
  );

  const payments = [...(detail.payments ?? [])]
    .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)))
    .map((payment) => ({
      createdAt: new Date(payment.createdAt).toISOString(),
      stage: payment.stage,
      method: payment.method,
      amount: Number(payment.amount),
      reversal: payment.entryType === "reversal"
    }));
  const paidCents = payments.reduce((sum, payment) => sum + cents(payment.amount), 0);
  const checkIn = new Date(detail.checkInDate);
  const checkOut = new Date(detail.checkOutDate);
  const nights = detail.pricing?.nights ?? Math.max(1, Math.round((checkOut.getTime() - checkIn.getTime()) / 86_400_000));

  return {
    reservationId: detail.id,
    reservationCode: detail.id.slice(0, 8).toUpperCase(),
    status: detail.status,
    holder: {
      name: detail.client?.fullName ?? "",
      cpf: formatCpf(extra?.cpf),
      phone: extra?.fone ?? "",
      phoneE164: extra?.fone_e164 ?? null
    },
    companions: detail.guests.map((guest) => guest.name).filter((name) => name.trim() !== ""),
    room: { label: detail.room?.displayNumber ?? "", category: extra?.category ?? detail.room?.type ?? "" },
    checkInDate: checkIn.toISOString(),
    checkOutDate: checkOut.toISOString(),
    nights,
    dailyTotal: Number(detail.totalPrice),
    consumptions: consumptions.map((row) => ({
      id: row.id,
      createdAt: new Date(row.created_at).toISOString(),
      itemName: row.item_name,
      quantity: row.quantity,
      unitPrice: Number(row.unit_price),
      amount: Number(row.amount)
    })),
    consumptionsTotal: Number(detail.consumptionsTotal),
    payments,
    paidTotal: paidCents / 100,
    balanceDue: Number(detail.balanceDue),
    term: consumptions.length === 0 ? { kind: "none" } : term
  };
}

export function assertStatementAvailable(data: Pick<StatementData, "status">) {
  if (!STATEMENT_STATUSES.includes(data.status)) {
    throw new HttpError(409, "O extrato fica disponível depois do check-in.");
  }
}

/**
 * Hash do que o hóspede conferiu: titular, estadia, consumos e conta.
 * Fica fora o que muda sem alterar o termo (assinatura, horário do documento).
 */
export function statementContentHash(data: StatementData): string {
  const canonical = {
    reservationId: data.reservationId,
    holder: { name: data.holder.name, cpf: data.holder.cpf },
    room: data.room,
    checkInDate: data.checkInDate,
    checkOutDate: data.checkOutDate,
    nights: data.nights,
    dailyTotal: data.dailyTotal,
    consumptions: data.consumptions.map(({ id, itemName, quantity, unitPrice, amount }) => ({ id, itemName, quantity, unitPrice, amount })),
    consumptionsTotal: data.consumptionsTotal,
    paidTotal: data.paidTotal,
    balanceDue: data.balanceDue
  };
  return createHash("sha256").update(JSON.stringify(canonical)).digest("hex");
}
