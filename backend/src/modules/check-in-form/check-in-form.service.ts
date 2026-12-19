import { createHash, randomBytes, randomUUID } from "node:crypto";
import type { PoolClient } from "pg";
import { pool } from "../../db/client.js";
import { HttpError } from "../../utils/http-error.js";
import { formatHotelDate } from "../../utils/reservation.js";
import { transitionTimingError } from "../../utils/reservation-lifecycle.js";
import { getHotelRules } from "../hotel-rules/hotel-rules.service.js";
import { checkInDataProblem } from "../reservations/check-in-data.js";
import { ADULT_AGE, ageOnDate, type CompanionGuardian } from "../reservations/companions.js";
import {
  appendEvent, decodeSignaturePng, hashToken, inTransaction, LINK_INVALID_MESSAGE, publicAppUrl, SIGNATURE_LINK_HOURS,
  type Db
} from "../signatures/common.js";
import { HOTEL_INFO } from "../stay-statement/hotel-info.js";
import { formatCpf, loadStatementData } from "../stay-statement/statement.service.js";

/** Vínculo do menor com o titular, como aparece na ficha. */
const GUARDIAN_LABEL: Record<CompanionGuardian, string> = {
  child_of_holder: "Filho(a) do titular",
  ward_of_holder: "Sob guarda ou tutela do titular",
  parent_in_group: "Pai ou mãe entre os acompanhantes",
  authorized: "Com autorização dos pais"
};

export const CONSENT_TEXT =
  `Autorizo o ${HOTEL_INFO.name} a guardar e usar os dados desta ficha para a minha hospedagem, para cumprir ` +
  "obrigações legais e para falar comigo sobre a estadia, conforme a Lei Geral de Proteção de Dados (Lei 13.709/2018).";

/** O que o titular confere e assina. É o retrato gravado na assinatura e o que o PDF desenha. */
export interface CheckInFormContent {
  reservationId: string;
  reservationCode: string;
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
  /** Sem CPF nem documento: a ficha não mostra documento de acompanhante. */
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

export type CheckInFormTerm =
  | { kind: "blank" }
  | { kind: "signed"; signedAt: string; signaturePng: Buffer }
  | { kind: "declined"; reason: string; declinedAt: string };

export type CheckInFormState =
  | { state: "none" }
  | { state: "pending"; expiresAt: string }
  | { state: "signed"; signedAt: string }
  | { state: "declined"; reason: string; declinedAt: string }
  | { state: "stale" };

interface SourceRow {
  id: string;
  status: string;
  room_id: string;
  check_in_date: string;
  check_out_date: string;
  total_price: string;
  details_pending: boolean;
  client_id: string;
  full_name: string;
  cpf: string | null;
  fone: string;
  email: string;
  address: string;
  cep: string;
  neighborhood: string;
  city: string;
  state: string;
  country: string;
  lives_abroad: boolean;
  profession: string;
  automovel: string;
  placa: string;
}

interface CompanionRow {
  id: string;
  name: string;
  age: number | null;
  birth_date: string | null;
  cpf: string | null;
  document: string;
  guardian: CompanionGuardian | null;
}

interface FormRow {
  id: string;
  reservation_id: string;
  status: "pending" | "signed" | "declined" | "revoked";
  expires_at: Date | null;
  fingerprint: string;
  rules_snapshot: unknown;
  content: CheckInFormContent | null;
  signature_png: Buffer | null;
  signed_at: Date | null;
  decline_reason: string | null;
  created_at: Date;
}

const FORM_COLUMNS = `id, reservation_id, status, expires_at, fingerprint, rules_snapshot, content, signature_png,
  signed_at, decline_reason, created_at`;

/** Dados de cadastro que a ficha mostra, lidos na conexão dada (dentro da transação quando houver). */
async function loadSource(db: Db, reservationId: string) {
  const reservation = (await db.query<SourceRow>(
    `SELECT r.id, r.status, r.room_id::text AS room_id, r.check_in_date::text AS check_in_date,
            r.check_out_date::text AS check_out_date, r.total_price::text AS total_price, r.details_pending,
            r.client_id::text AS client_id, c.full_name, c.cpf, c.fone, c.email, c.address, c.cep, c.neighborhood,
            c.city, c.state, c.country, c.lives_abroad, c.profession, c.automovel, c.placa
     FROM reservations r JOIN clients c ON c.id = r.client_id
     WHERE r.id = $1`,
    [reservationId]
  )).rows[0];
  if (!reservation) throw new HttpError(404, "Reserva não encontrada.");
  const companions = (await db.query<CompanionRow>(
    `SELECT id, name, age, birth_date::text AS birth_date, cpf, document, guardian
     FROM reservation_guests WHERE reservation_id = $1 ORDER BY created_at, id`,
    [reservationId]
  )).rows;
  return { reservation, companions };
}

/**
 * Impressão dos dados que derrubam a assinatura: titular, acompanhantes, quarto, datas e total.
 * Pagamentos e regras ficam fora (o hóspede paga depois; as regras vão no retrato).
 */
function fingerprintOf({ reservation: r, companions }: Awaited<ReturnType<typeof loadSource>>): string {
  const canonical = {
    reservation: [r.id, r.room_id, r.check_in_date, r.check_out_date, r.total_price],
    holder: [r.full_name, r.cpf ?? "", r.fone, r.email, r.address, r.cep, r.neighborhood, r.city, r.state, r.country,
      r.lives_abroad, r.profession, r.automovel, r.placa],
    companions: companions.map((c) => [c.id, c.name, c.age, c.birth_date, c.cpf ?? "", c.document, c.guardian])
  };
  return createHash("sha256").update(JSON.stringify(canonical)).digest("hex");
}

export async function checkInFormFingerprint(db: Db, reservationId: string): Promise<string> {
  return fingerprintOf(await loadSource(db, reservationId));
}

export function declarationText(holder: { name: string; cpf: string }): string {
  const cpf = holder.cpf ? `, CPF ${holder.cpf}` : "";
  return `Eu, ${holder.name}${cpf}, declaro que conferi os dados desta ficha, que eles estão corretos e que li e ` +
    `aceito as regras do ${HOTEL_INFO.name} listadas acima.`;
}

async function buildContent(db: Db, reservationId: string, rules: string[]): Promise<CheckInFormContent> {
  const { reservation: r, companions } = await loadSource(db, reservationId);
  const stay = await loadStatementData(reservationId);
  const checkInDay = formatHotelDate(new Date(r.check_in_date));
  const holder = { name: r.full_name, cpf: formatCpf(r.cpf) };
  return {
    reservationId: r.id,
    reservationCode: stay.reservationCode,
    holder: {
      ...holder,
      phone: r.fone,
      email: r.email,
      address: r.address,
      neighborhood: r.neighborhood,
      city: r.city,
      state: r.state,
      cep: r.cep,
      country: r.country,
      livesAbroad: r.lives_abroad,
      profession: r.profession,
      vehicle: r.automovel,
      plate: r.placa
    },
    companions: companions
      .filter((companion) => companion.name.trim() !== "")
      .map((companion) => {
        const age = companion.birth_date ? ageOnDate(companion.birth_date, checkInDay) : companion.age;
        const minor = age !== null && age < ADULT_AGE;
        return { name: companion.name, age, guardian: minor && companion.guardian ? GUARDIAN_LABEL[companion.guardian] : null };
      }),
    room: stay.room,
    checkInDate: stay.checkInDate,
    checkOutDate: stay.checkOutDate,
    nights: stay.nights,
    dailyTotal: stay.dailyTotal,
    paidTotal: stay.paidTotal,
    rules,
    declaration: declarationText(holder),
    consent: CONSENT_TEXT
  };
}

export function contentHash(content: CheckInFormContent): string {
  return createHash("sha256").update(JSON.stringify(content)).digest("hex");
}

function rulesOf(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((rule): rule is string => typeof rule === "string") : [];
}

/** A ficha existe na reserva confirmada a partir do dia da entrada, com o hóspede em casa e depois da saída. */
export function checkInFormAvailable(reservation: { status: string; check_in_date: string; check_out_date: string }, now = new Date()) {
  if (reservation.status === "EmAndamento" || reservation.status === "Concluída") return true;
  return reservation.status === "Confirmada" && isArrivalWindow(reservation, now);
}

function isArrivalWindow(reservation: { check_in_date: string; check_out_date: string }, now = new Date()) {
  return transitionTimingError("EmAndamento", new Date(reservation.check_in_date), new Date(reservation.check_out_date), now) === null;
}

/** Ficha assinada ou "não assinou" que bate com os dados de agora (o que o check-in aceita). */
export async function currentCheckInFormRecord(db: Db, reservationId: string, fingerprint: string) {
  const result = await db.query<FormRow>(
    `SELECT ${FORM_COLUMNS} FROM check_in_form_signatures
     WHERE reservation_id = $1 AND status IN ('signed', 'declined') AND fingerprint = $2
     ORDER BY created_at DESC LIMIT 1`,
    [reservationId, fingerprint]
  );
  return result.rows[0] ?? null;
}

/**
 * O que o PDF desenha. Assinada: o retrato da assinatura. Sem assinatura: os dados e as regras de agora.
 * Depois do check-in vale o registro resolvido no balcão, mesmo que o cadastro mude.
 */
export async function loadCheckInFormForPdf(reservationId: string): Promise<{ content: CheckInFormContent; term: CheckInFormTerm }> {
  const source = await loadSource(pool, reservationId);
  if (!checkInFormAvailable(source.reservation)) {
    throw new HttpError(409, "A ficha de entrada fica disponível a partir do dia da entrada.");
  }
  const latest = (await pool.query<FormRow>(
    `SELECT ${FORM_COLUMNS} FROM check_in_form_signatures
     WHERE reservation_id = $1 AND status IN ('signed', 'declined')
     ORDER BY created_at DESC LIMIT 1`,
    [reservationId]
  )).rows[0];
  const stillValid = latest && (source.reservation.status !== "Confirmada" || latest.fingerprint === fingerprintOf(source));
  if (stillValid && latest.status === "signed" && latest.content && latest.signature_png && latest.signed_at) {
    return { content: latest.content, term: { kind: "signed", signedAt: latest.signed_at.toISOString(), signaturePng: latest.signature_png } };
  }
  const content = await buildContent(pool, reservationId, await getHotelRules());
  if (stillValid && latest.status === "declined" && latest.decline_reason) {
    return { content, term: { kind: "declined", reason: latest.decline_reason, declinedAt: latest.created_at.toISOString() } };
  }
  return { content, term: { kind: "blank" } };
}

/** Situação da ficha para a recepção acompanhar. */
export async function getCheckInFormState(reservationId: string): Promise<CheckInFormState> {
  const fingerprint = await checkInFormFingerprint(pool, reservationId);
  const latest = (await pool.query<FormRow>(
    `SELECT ${FORM_COLUMNS} FROM check_in_form_signatures
     WHERE reservation_id = $1 AND status <> 'revoked'
     ORDER BY created_at DESC LIMIT 1`,
    [reservationId]
  )).rows[0];
  if (!latest) return { state: "none" };
  if (latest.fingerprint !== fingerprint) return { state: "stale" };
  if (latest.status === "signed" && latest.signed_at) return { state: "signed", signedAt: latest.signed_at.toISOString() };
  if (latest.status === "declined") {
    return { state: "declined", reason: latest.decline_reason ?? "", declinedAt: latest.created_at.toISOString() };
  }
  if (latest.status === "pending" && latest.expires_at && latest.expires_at > new Date()) {
    return { state: "pending", expiresAt: latest.expires_at.toISOString() };
  }
  return { state: "none" };
}

/**
 * Pedido de assinatura: reserva confirmada no dia da entrada, ou hóspede já hospedado (quem entrou antes
 * da ficha existir ou não quis assinar no check-in), sempre com os dados do check-in completos.
 * Revoga o pendente anterior, guarda as regras do momento e devolve o link (o banco guarda só o hash).
 */
export async function requestCheckInFormSignature(actorId: string | null, reservationId: string) {
  return inTransaction(async (client) => {
    const reservation = (await client.query<{
      id: string; status: string; details_pending: boolean; client_id: string; check_in_date: string; check_out_date: string;
    }>(
      `SELECT id, status, details_pending, client_id::text AS client_id, check_in_date::text AS check_in_date,
              check_out_date::text AS check_out_date
       FROM reservations WHERE id = $1 FOR UPDATE`,
      [reservationId]
    )).rows[0];
    if (!reservation) throw new HttpError(404, "Reserva não encontrada.");
    if (!SIGNABLE_STATUSES.has(reservation.status)) {
      throw new HttpError(409, "A assinatura da ficha só pode ser pedida com a reserva confirmada ou com o hóspede hospedado.");
    }
    if (reservation.status === "Confirmada" && !isArrivalWindow(reservation)) {
      throw new HttpError(409, "A assinatura da ficha só pode ser pedida no dia da entrada.");
    }
    const problem = await checkInDataProblem(client, reservation);
    if (problem) throw new HttpError(409, problem);

    await revokePendingCheckInForms(client, reservationId);
    const rules = await getHotelRules(client);
    const fingerprint = await checkInFormFingerprint(client, reservationId);
    const token = randomBytes(32).toString("base64url");
    const expiresAt = new Date(Date.now() + SIGNATURE_LINK_HOURS * 3_600_000);
    const id = randomUUID();
    await client.query(
      `INSERT INTO check_in_form_signatures
         (id, reservation_id, token_hash, status, expires_at, fingerprint, rules_snapshot, requested_by)
       VALUES ($1, $2, $3, 'pending', $4, $5, $6::jsonb, $7)`,
      [id, reservationId, hashToken(token), expiresAt, fingerprint, JSON.stringify(rules), actorId]
    );
    await appendEvent(client, {
      reservationId, actorId, action: "check_in_form_signature_requested",
      nextState: { signatureId: id, expiresAt: expiresAt.toISOString() }
    });
    return { signatureId: id, url: `${publicAppUrl()}/ficha/${token}`, expiresAt: expiresAt.toISOString() };
  });
}

/** Reserva em que o titular pode assinar a ficha: antes do check-in ou já hospedado. */
const SIGNABLE_STATUSES: ReadonlySet<string> = new Set(["Confirmada", "EmAndamento"]);

/** Revoga os pedidos pendentes (novo pedido, check-in concluído). */
export async function revokePendingCheckInForms(db: Db, reservationId: string) {
  await db.query(
    "UPDATE check_in_form_signatures SET status = 'revoked', revoked_at = now() WHERE reservation_id = $1 AND status = 'pending'",
    [reservationId]
  );
}

/** "Hóspede não assinou" no check-in: vale para os dados de agora e aparece no PDF. */
export async function declineCheckInForm(db: Db, actorId: string | null, reservationId: string, reason: string) {
  const fingerprint = await checkInFormFingerprint(db, reservationId);
  await revokePendingCheckInForms(db, reservationId);
  await db.query(
    `INSERT INTO check_in_form_signatures (id, reservation_id, status, fingerprint, rules_snapshot, decline_reason, requested_by)
     VALUES ($1, $2, 'declined', $3, $4::jsonb, $5, $6)`,
    [randomUUID(), reservationId, fingerprint, JSON.stringify(await getHotelRules(db)), reason, actorId]
  );
  await appendEvent(db, { reservationId, actorId, action: "check_in_form_declined", reason });
}

/**
 * Trava o pedido do token e confere se ainda vale. Todos os motivos, inclusive link já usado
 * (token apagado), dão a mesma resposta.
 */
async function lockValidRequest(client: PoolClient, token: string) {
  const row = (await client.query<FormRow & { reservation_status: string }>(
    `SELECT s.id, s.reservation_id, s.status, s.expires_at, s.fingerprint, s.rules_snapshot, s.created_at,
            r.status AS reservation_status
     FROM check_in_form_signatures s
     JOIN reservations r ON r.id = s.reservation_id
     WHERE s.token_hash = $1
     FOR UPDATE OF s`,
    [hashToken(token)]
  )).rows[0];
  const valid = row
    && row.status === "pending"
    && row.expires_at !== null && row.expires_at > new Date()
    && SIGNABLE_STATUSES.has(row.reservation_status)
    && row.fingerprint === await checkInFormFingerprint(client, row.reservation_id);
  if (!row || !valid) throw new HttpError(410, LINK_INVALID_MESSAGE, { code: "link_invalid" });
  return row;
}

export async function viewCheckInFormByToken(token: string) {
  return inTransaction(async (client) => {
    const row = await lockValidRequest(client, token);
    const form = await buildContent(client, row.reservation_id, rulesOf(row.rules_snapshot));
    return { form, expiresAt: row.expires_at?.toISOString() ?? null };
  });
}

export async function signCheckInFormByToken(token: string, signature: string, signer: { ip: string | null; userAgent: string | null }) {
  const png = decodeSignaturePng(signature);
  return inTransaction(async (client) => {
    const row = await lockValidRequest(client, token);
    const content = await buildContent(client, row.reservation_id, rulesOf(row.rules_snapshot));
    const hash = contentHash(content);
    const signed = await client.query<{ signed_at: Date }>(
      `UPDATE check_in_form_signatures
       SET status = 'signed', signature_png = $2, content = $3::jsonb, content_hash = $4, signed_at = now(),
           signer_ip = $5, signer_user_agent = $6, token_hash = NULL
       WHERE id = $1 RETURNING signed_at`,
      [row.id, png, JSON.stringify(content), hash, signer.ip, signer.userAgent?.slice(0, 300) ?? null]
    );
    await appendEvent(client, {
      reservationId: row.reservation_id, actorId: null, action: "check_in_form_signed",
      nextState: { signatureId: row.id, contentHash: hash }
    });
    return { reservationId: row.reservation_id, signedAt: signed.rows[0].signed_at.toISOString(), holderName: content.holder.name };
  });
}
