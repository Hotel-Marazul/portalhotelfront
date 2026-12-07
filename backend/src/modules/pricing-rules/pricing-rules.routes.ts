import { randomUUID } from "crypto";
import { Router } from "express";
import type { PoolClient } from "pg";
import { pool, query } from "../../db/client.js";
import { requireRole } from "../../middlewares/require-role.js";
import { validate } from "../../middlewares/validate.js";
import { asyncHandler } from "../../utils/async-handler.js";
import { HttpError } from "../../utils/http-error.js";
import { pricingRuleBodySchema, pricingRuleIdParamSchema, type PricingRuleBody } from "./pricing-rules.schema.js";
import { auditActor, diffFields, recordAudit } from "../audit/audit.service.js";

interface PricingRuleRow {
  id: string;
  name: string;
  description: string;
  min_age: number;
  max_age: number;
  price: string;
  half_board_price: string | null;
  catalog_code: string | null;
  billing_basis: "per_daily" | "per_stay";
}

function mapPricingRule(row: PricingRuleRow) {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    minAge: row.min_age,
    maxAge: row.max_age,
    price: Number(row.price),
    halfBoardPrice: row.half_board_price == null ? null : Number(row.half_board_price),
    billingBasis: row.billing_basis,
    catalogCode: row.catalog_code
  };
}

export const pricingRulesRouter = Router();

pricingRulesRouter.get(
  "/GuestPricingRule",
  asyncHandler(async (_req, res) => {
    const rows = await query<PricingRuleRow>(
      `
        SELECT id, name, description, min_age, max_age, price::text AS price, half_board_price::text AS half_board_price, billing_basis, catalog_code
        FROM pricing_rules
        ORDER BY catalog_code NULLS LAST, min_age ASC
      `
    );
    res.json(rows.map(mapPricingRule));
  })
);

pricingRulesRouter.get(
  "/pricing-rules",
  asyncHandler(async (_req, res) => {
    const rows = await query<PricingRuleRow>(
      `
        SELECT id, name, description, min_age, max_age, price::text AS price, half_board_price::text AS half_board_price, billing_basis, catalog_code
        FROM pricing_rules
        ORDER BY catalog_code NULLS LAST, min_age ASC
      `
    );
    res.json(rows.map(mapPricingRule));
  })
);


const DUPLICATE_NAME_MESSAGE = "Já existe uma regra com esse nome.";
const RETURNING = "RETURNING id, name, description, min_age, max_age, price::text AS price, half_board_price::text AS half_board_price, billing_basis, catalog_code";

function isUniqueViolation(error: unknown) {
  return typeof error === "object" && error !== null && (error as { code?: string }).code === "23505";
}

/** Campos da regra que entram no histórico (a descrição fica de fora). */
function rulePriceFields(rule: {
  name: string; minAge: number; maxAge: number; price: number | string; halfBoardPrice: number | string | null; billingBasis: string;
}) {
  return { name: rule.name, minAge: rule.minAge, maxAge: rule.maxAge, price: rule.price, halfBoardPrice: rule.halfBoardPrice, billingBasis: rule.billingBasis };
}

// Criar e editar regra: só gerente. As reservas já criadas guardam o próprio total
// (total_price e pricing_snapshot), então mudar uma regra só vale para novas cotações.
pricingRulesRouter.post(
  "/pricing-rules",
  requireRole("admin"),
  validate({ body: pricingRuleBodySchema }),
  asyncHandler(async (req, res) => {
    const body = req.body as PricingRuleBody;
    const client = await pool.connect();
    let transactionStarted = false;

    try {
      await client.query("BEGIN");
      transactionStarted = true;

      const duplicate = await client.query<{ id: string }>(
        `SELECT id FROM pricing_rules WHERE LOWER(name) = LOWER($1) LIMIT 1`,
        [body.name]
      );
      if (duplicate.rowCount && duplicate.rowCount > 0) {
        throw new HttpError(409, DUPLICATE_NAME_MESSAGE);
      }

      // Categorias com catálogo só usam as regras dele; a regra nova entra no catálogo
      // quando há um só, para valer nas cotações.
      const catalogs = await client.query<{ code: string }>(
        `SELECT DISTINCT tariff_catalog_code AS code FROM categories WHERE tariff_catalog_code IS NOT NULL`
      );
      const catalogCode = catalogs.rows.length === 1 ? catalogs.rows[0].code : null;
      if (catalogCode) await assertNoAgeOverlap(client, catalogCode, null, body);

      const rows = await client.query<PricingRuleRow>(
        `INSERT INTO pricing_rules (id, name, description, min_age, max_age, price, billing_basis, catalog_code, half_board_price)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
         ${RETURNING}`,
        [randomUUID(), body.name, body.description, body.minAge, body.maxAge, body.price, body.billingBasis, catalogCode, body.halfBoardPrice ?? null]
      );
      await recordAudit(client, auditActor(req), {
        action: "pricing_rule_changed",
        target: { type: "pricing_rule", id: rows.rows[0].id },
        details: { label: body.name, changes: diffFields(null, rulePriceFields({ ...body, halfBoardPrice: body.halfBoardPrice ?? null })) }
      });

      await client.query("COMMIT");
      transactionStarted = false;
      res.status(201).json(mapPricingRule(rows.rows[0]));
    } catch (error) {
      if (transactionStarted) {
        await client.query("ROLLBACK");
      }
      if (isUniqueViolation(error)) throw new HttpError(409, DUPLICATE_NAME_MESSAGE);
      throw error;
    } finally {
      client.release();
    }
  })
);

// Regras do mesmo catálogo são escolhidas pela idade; duas faixas sobrepostas
// fariam a reserva falhar com "Não há uma regra de idade única".
async function assertNoAgeOverlap(
  client: PoolClient,
  catalogCode: string,
  ruleId: string | null,
  body: Pick<PricingRuleBody, "minAge" | "maxAge">
) {
  const overlap = await client.query<{ name: string; min_age: number; max_age: number }>(
    `SELECT name, min_age, max_age FROM pricing_rules
     WHERE catalog_code = $1 AND ($2::uuid IS NULL OR id <> $2) AND min_age <= $4 AND max_age >= $3
     ORDER BY min_age LIMIT 1`,
    [catalogCode, ruleId, body.minAge, body.maxAge]
  );
  const rule = overlap.rows[0];
  if (rule) {
    throw new HttpError(
      409,
      `A faixa de idade se sobrepõe à regra "${rule.name}" (${rule.min_age} a ${rule.max_age} anos). Ajuste a faixa dela antes.`
    );
  }
}

pricingRulesRouter.put(
  "/pricing-rules/:id",
  requireRole("admin"),
  validate({ params: pricingRuleIdParamSchema, body: pricingRuleBodySchema }),
  asyncHandler(async (req, res) => {
    const body = req.body as PricingRuleBody;
    const client = await pool.connect();
    let transactionStarted = false;

    try {
      await client.query("BEGIN");
      transactionStarted = true;

      const existing = await client.query<{
        id: string; catalog_code: string | null; name: string; min_age: number; max_age: number; price: string;
        half_board_price: string | null; billing_basis: string;
      }>(
        `SELECT id, catalog_code, name, min_age, max_age, price::text AS price, half_board_price::text AS half_board_price, billing_basis
         FROM pricing_rules WHERE id = $1 FOR UPDATE`,
        [req.params.id]
      );
      if (existing.rowCount === 0) {
        throw new HttpError(404, "Regra não encontrada.");
      }

      const duplicate = await client.query<{ id: string }>(
        `SELECT id FROM pricing_rules WHERE LOWER(name) = LOWER($1) AND id <> $2 LIMIT 1`,
        [body.name, req.params.id]
      );
      if (duplicate.rowCount && duplicate.rowCount > 0) {
        throw new HttpError(409, DUPLICATE_NAME_MESSAGE);
      }

      const catalogCode = existing.rows[0].catalog_code;
      if (catalogCode) await assertNoAgeOverlap(client, catalogCode, req.params.id, body);
      // Cliente antigo não manda o valor com meia pensão: mantém o atual. null limpa.
      const halfBoardPrice = body.halfBoardPrice !== undefined
        ? body.halfBoardPrice
        : existing.rows[0].half_board_price == null ? null : Number(existing.rows[0].half_board_price);

      const updated = await client.query<PricingRuleRow>(
        `UPDATE pricing_rules
         SET name = $1, description = $2, min_age = $3, max_age = $4, price = $5, billing_basis = $6, half_board_price = $8
         WHERE id = $7
         ${RETURNING}`,
        [body.name, body.description, body.minAge, body.maxAge, body.price, body.billingBasis, req.params.id, halfBoardPrice]
      );
      const previous = existing.rows[0];
      const changes = diffFields(
        rulePriceFields({
          name: previous.name, minAge: previous.min_age, maxAge: previous.max_age, price: previous.price,
          halfBoardPrice: previous.half_board_price, billingBasis: previous.billing_basis
        }),
        rulePriceFields({ ...body, halfBoardPrice })
      );
      if (Object.keys(changes).length > 0) {
        await recordAudit(client, auditActor(req), {
          action: "pricing_rule_changed",
          target: { type: "pricing_rule", id: req.params.id },
          details: { label: body.name, changes }
        });
      }

      await client.query("COMMIT");
      transactionStarted = false;
      res.json(mapPricingRule(updated.rows[0]));
    } catch (error) {
      if (transactionStarted) {
        await client.query("ROLLBACK");
      }
      if (isUniqueViolation(error)) throw new HttpError(409, DUPLICATE_NAME_MESSAGE);
      throw error;
    } finally {
      client.release();
    }
  })
);
