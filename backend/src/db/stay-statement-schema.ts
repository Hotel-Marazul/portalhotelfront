import { pool } from "./client.js";

/** Pedidos e assinaturas do termo de consumos (add-stay-statement-pdf). Só o hash do token é guardado. */
export async function migrateStayStatementSchema() {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(`
      CREATE TABLE IF NOT EXISTS stay_statement_signatures (
        id UUID PRIMARY KEY,
        reservation_id UUID NOT NULL REFERENCES reservations(id) ON DELETE RESTRICT,
        token_hash TEXT NULL UNIQUE,
        status TEXT NOT NULL CHECK (status IN ('pending', 'signed', 'declined', 'revoked')),
        expires_at TIMESTAMPTZ NULL,
        consumptions_fingerprint TEXT NOT NULL,
        consumptions_total NUMERIC(10, 2) NOT NULL,
        signature_png BYTEA NULL,
        content_hash TEXT NULL,
        signed_at TIMESTAMPTZ NULL,
        signer_ip TEXT NULL,
        signer_user_agent TEXT NULL,
        decline_reason TEXT NULL,
        requested_by UUID NULL REFERENCES users(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        revoked_at TIMESTAMPTZ NULL,
        CONSTRAINT stay_statement_signatures_signed_check
          CHECK (status <> 'signed' OR (signature_png IS NOT NULL AND content_hash IS NOT NULL AND signed_at IS NOT NULL)),
        CONSTRAINT stay_statement_signatures_declined_check
          CHECK (status <> 'declined' OR decline_reason IS NOT NULL)
      );
      CREATE INDEX IF NOT EXISTS stay_statement_signatures_reservation_idx
        ON stay_statement_signatures (reservation_id, created_at DESC);
    `);
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
