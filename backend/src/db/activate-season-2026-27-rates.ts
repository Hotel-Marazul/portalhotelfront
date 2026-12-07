import { randomUUID } from "node:crypto";
import { pathToFileURL } from "node:url";
import type { PoolClient } from "pg";
import { pool } from "./client.js";
import { migrateSeasonalPricingSchema } from "./seasonal-pricing-schema.js";
import { migrateRatePlansSchema } from "./rate-plans-schema.js";

/** Folha "Valores temporada 2026/2027", trazida pelo hotel em 2026-12-07. */
export const SEASON_CATALOG_CODE = "marazul-summer-reported-2026-10-26";
export const HOLIDAY_PLAN_NAME = "Natal e Ano Novo 2026/2027";

type MealPrices = { breakfast: number; halfBoard: number };
export interface SeasonCategoryRates {
  category: string;
  couple: MealPrices;
  /** Vazio: o solteiro paga a diária de casal. */
  single: MealPrices | null;
  holidayCouple: MealPrices;
}

export const SEASON_2026_27 = {
  categories: [
    { category: "Super Luxo", couple: { breakfast: 480, halfBoard: 580 }, single: null, holidayCouple: { breakfast: 528, halfBoard: 638 } },
    { category: "Luxo", couple: { breakfast: 450, halfBoard: 550 }, single: null, holidayCouple: { breakfast: 495, halfBoard: 605 } },
    { category: "Standard", couple: { breakfast: 430, halfBoard: 530 }, single: { breakfast: 258, halfBoard: 318 }, holidayCouple: { breakfast: 473, halfBoard: 583 } },
    { category: "Simples", couple: { breakfast: 400, halfBoard: 500 }, single: { breakfast: 240, halfBoard: 300 }, holidayCouple: { breakfast: 440, halfBoard: 550 } }
  ] satisfies SeasonCategoryRates[],
  /** Todos por diária; 0 a 2 anos não paga. */
  additionalGuests: [
    { minAge: 0, maxAge: 2, breakfast: 0, halfBoard: 0 },
    { minAge: 3, maxAge: 5, breakfast: 30, halfBoard: 50 },
    { minAge: 6, maxAge: 11, breakfast: 80, halfBoard: 100 },
    { minAge: 12, maxAge: 120, breakfast: 120, halfBoard: 150 }
  ],
  holiday: { validFrom: "2026-12-20", validUntil: "2027-01-02" }
} as const;

/** Preços da tarifa especial: casal pela tabela de feriado; solteiro igual ao preço padrão, ou casal quando não houver. */
export function holidayPlanRates(categoryIds: Map<string, string>) {
  return SEASON_2026_27.categories.flatMap((rate) => {
    const categoryId = categoryIds.get(rate.category);
    if (!categoryId) throw new Error(`Categoria não encontrada: ${rate.category}`);
    const single = rate.single ?? rate.holidayCouple;
    return [
      { categoryId, mealPlan: "breakfast", occupancy: "couple", amount: rate.holidayCouple.breakfast },
      { categoryId, mealPlan: "half_board", occupancy: "couple", amount: rate.holidayCouple.halfBoard },
      { categoryId, mealPlan: "breakfast", occupancy: "single", amount: single.breakfast },
      { categoryId, mealPlan: "half_board", occupancy: "single", amount: single.halfBoard }
    ] as const;
  });
}

export async function applySeason202627Rates(client: PoolClient) {
  await client.query("SET LOCAL lock_timeout = '5s'");
  await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1, 0))", [SEASON_CATALOG_CODE]);
  const catalog = await client.query("SELECT 1 FROM hotel_seasonal_rate_catalogs WHERE code = $1 FOR UPDATE", [SEASON_CATALOG_CODE]);
  if (catalog.rowCount !== 1) throw new Error("Catálogo da temporada não encontrado.");

  const before = {
    categories: (await client.query(
      "SELECT id, name, price, single_price, single_half_board_price, couple_price, half_board_price FROM categories ORDER BY name"
    )).rows,
    pricingRules: (await client.query(
      "SELECT id, name, min_age, max_age, price, half_board_price, billing_basis FROM pricing_rules WHERE catalog_code = $1 ORDER BY min_age", [SEASON_CATALOG_CODE]
    )).rows
  };

  const categoryIds = new Map<string, string>();
  for (const rate of SEASON_2026_27.categories) {
    const found = await client.query<{ id: string }>("SELECT id FROM categories WHERE lower(name) = lower($1) FOR UPDATE", [rate.category]);
    if (found.rows.length !== 1) throw new Error(`Categoria ausente ou ambígua: ${rate.category}`);
    const id = found.rows[0].id;
    categoryIds.set(rate.category, id);
    await client.query(
      `UPDATE categories SET price = $2, couple_price = $2, half_board_price = $3,
         single_price = $4, single_half_board_price = $5 WHERE id = $1`,
      [id, rate.couple.breakfast, rate.couple.halfBoard, rate.single?.breakfast ?? null, rate.single?.halfBoard ?? null]
    );
    await client.query("UPDATE rooms SET daily_price = $2 WHERE category_id = $1", [id, rate.couple.breakfast]);
  }

  for (const rule of SEASON_2026_27.additionalGuests) {
    const updated = await client.query(
      `UPDATE pricing_rules SET price = $4, half_board_price = $5, billing_basis = 'per_daily',
         description = CASE WHEN $4::numeric = 0 THEN 'Gratuito' ELSE 'Valor por hóspede por diária' END
       WHERE catalog_code = $1 AND min_age = $2 AND max_age = $3`,
      [SEASON_CATALOG_CODE, rule.minAge, rule.maxAge, rule.breakfast, rule.halfBoard]
    );
    if (updated.rowCount !== 1) throw new Error(`Faixa de idade ${rule.minAge}–${rule.maxAge} ausente ou repetida.`);
  }

  const existing = await client.query<{ id: string }>("SELECT id FROM rate_plans WHERE name = $1 FOR UPDATE", [HOLIDAY_PLAN_NAME]);
  const planId = existing.rows[0]?.id ?? randomUUID();
  if (existing.rows.length === 0) {
    await client.query(
      `INSERT INTO rate_plans (id, name, billing_mode, valid_from, valid_until, minimum_nights, active)
       VALUES ($1, $2, 'daily', $3, $4, 1, TRUE)`,
      [planId, HOLIDAY_PLAN_NAME, SEASON_2026_27.holiday.validFrom, SEASON_2026_27.holiday.validUntil]
    );
  } else {
    await client.query(
      `UPDATE rate_plans SET billing_mode = 'daily', valid_from = $2, valid_until = $3, minimum_nights = 1,
         active = TRUE, version = version + 1, updated_at = NOW() WHERE id = $1`,
      [planId, SEASON_2026_27.holiday.validFrom, SEASON_2026_27.holiday.validUntil]
    );
    await client.query("DELETE FROM rate_plan_prices WHERE plan_id = $1", [planId]);
  }
  for (const rate of holidayPlanRates(categoryIds)) {
    await client.query(
      "INSERT INTO rate_plan_prices (plan_id, category_id, meal_plan, occupancy, amount) VALUES ($1, $2, $3, $4, $5)",
      [planId, rate.categoryId, rate.mealPlan, rate.occupancy, rate.amount]
    );
  }

  // Valores anteriores guardados para revisão e para desfazer à mão.
  await client.query(
    `UPDATE hotel_seasonal_rate_catalogs SET payload = jsonb_set(payload, '{season202627Activation}', $2::jsonb) WHERE code = $1`,
    [SEASON_CATALOG_CODE, JSON.stringify({ appliedAt: new Date().toISOString(), reportedOn: "2026-12-07", before, holidayPlanId: planId })]
  );
  return { planId };
}

async function main() {
  await migrateSeasonalPricingSchema();
  await migrateRatePlansSchema();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { planId } = await applySeason202627Rates(client);
    await client.query("COMMIT");
    console.log(`Temporada 2026/2027 aplicada: 4 categorias, 4 faixas de idade, tarifa "${HOLIDAY_PLAN_NAME}" (${planId}).`);
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : "Falha ao aplicar a temporada 2026/2027.");
    process.exitCode = 1;
  }).finally(() => pool.end());
}
