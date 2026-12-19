import type { PoolClient } from "pg";
import {
  companionsCheckInError, holderCheckInProblem, storedToIdentity, STORED_COMPANION_COLUMNS, type StoredCompanion
} from "./companions.js";

/**
 * O que falta nos dados para o check-in, na ordem em que a recepção resolve:
 * detalhes da reserva, endereço do titular e documentos dos acompanhantes.
 * Usada pela transição para "EmAndamento" e pelo pedido de assinatura da ficha de entrada.
 */
export async function checkInDataProblem(
  db: Pick<PoolClient, "query">,
  reservation: { id: string; details_pending?: boolean | null; client_id?: string | null; check_in_date?: string | null }
): Promise<string | null> {
  if (reservation.details_pending) return "Preencha preço, alimentação e ocupação antes do check-in.";
  const holder = (await db.query<{ cep: string; lives_abroad: boolean; country: string }>(
    "SELECT cep, lives_abroad, country FROM clients WHERE id = $1",
    [reservation.client_id]
  )).rows[0];
  const holderMissing = holderCheckInProblem(holder);
  if (holderMissing) return holderMissing;
  const companionRows = await db.query<StoredCompanion>(
    `SELECT ${STORED_COMPANION_COLUMNS} FROM reservation_guests
     WHERE reservation_id = $1 ORDER BY created_at ASC`,
    [reservation.id]
  );
  return companionsCheckInError(
    companionRows.rows.map((row) => ({ name: row.name, age: row.age, ...storedToIdentity(row) })),
    new Date(reservation.check_in_date ?? "")
  );
}
