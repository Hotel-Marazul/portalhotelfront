import { pool } from './client.js';

/** Apenas DDL aditivo. Não cria exemplos ou políticas do hotel. */
export async function migrateWhatsappKnowledgeSchema() {
  const db = await pool.connect();
  try {
    await db.query('BEGIN');
    await db.query(`
      CREATE TABLE IF NOT EXISTS whatsapp_quick_replies (
        id UUID PRIMARY KEY, shortcut TEXT NOT NULL UNIQUE CHECK (shortcut ~ '^[a-z0-9-]{2,40}$'),
        title TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 100),
        body TEXT NOT NULL CHECK (length(body) BETWEEN 1 AND 4000),
        active BOOLEAN NOT NULL DEFAULT TRUE, version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0),
        updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE TABLE IF NOT EXISTS whatsapp_hotel_facts (
        id UUID PRIMARY KEY, key TEXT NOT NULL UNIQUE CHECK (key ~ '^[a-z][a-z0-9_-]{1,59}$'),
        title TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 100),
        value TEXT NOT NULL CHECK (length(value) BETWEEN 1 AND 2000),
        visibility TEXT NOT NULL DEFAULT 'public' CHECK (visibility IN ('public', 'internal')),
        active BOOLEAN NOT NULL DEFAULT TRUE, version INTEGER NOT NULL DEFAULT 1 CHECK (version > 0),
        updated_by UUID REFERENCES users(id) ON DELETE SET NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(), updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      );
      CREATE TABLE IF NOT EXISTS whatsapp_quick_reply_expansions (
        id UUID PRIMARY KEY, conversation_id UUID NOT NULL REFERENCES whatsapp_conversations(id) ON DELETE CASCADE,
        user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
        reply_id UUID NOT NULL REFERENCES whatsapp_quick_replies(id),
        reservation_id UUID REFERENCES reservations(id) ON DELETE CASCADE,
        snapshot TEXT NOT NULL, gaps JSONB NOT NULL DEFAULT '[]',
        expires_at TIMESTAMPTZ NOT NULL DEFAULT (NOW() + INTERVAL '24 hours')
      );
      ALTER TABLE whatsapp_reply_suggestions ADD COLUMN IF NOT EXISTS hotel_knowledge_snapshot TEXT NULL;
      CREATE INDEX IF NOT EXISTS whatsapp_expansions_expiry_idx ON whatsapp_quick_reply_expansions(expires_at);
    `);
    await db.query('COMMIT');
  } catch (error) {
    await db.query('ROLLBACK');
    throw error;
  } finally { db.release(); }
}
