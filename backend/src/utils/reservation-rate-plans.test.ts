import assert from "node:assert/strict";
import test from "node:test";
import type { RatePlan } from "../modules/rate-plans/rate-plans.schema.js";
import { calculateReservationPricing, type ReservationPricingInput } from "./reservation.js";

const plan: RatePlan = {
  id: "plan", version: 1, name: "Ano Novo", billingMode: "daily", active: true,
  validFrom: null, validUntil: null, minimumNights: 2,
  rates: [{ categoryId: "category", mealPlan: "breakfast", occupancy: "single", amount: 500 }]
};
const input: ReservationPricingInput = {
  checkInDate: "2026-12-31", checkOutDate: "2027-01-05", categoryId: "category",
  guests: [], pricingRules: [], singlePrice: 100, couplePrice: null, ratePlan: plan
};

test("diária especial cobra o valor por noite e preserva a versão no snapshot", () => {
  const pricing = calculateReservationPricing(input);
  assert.equal(pricing.nights, 5);
  assert.equal(pricing.dailyRate, 500);
  assert.equal(pricing.baseTotal, 2500);
  assert.equal(pricing.totalPrice, 2500);
  assert.equal(pricing.ratePlan?.version, 1);
});

test("pacote cobra o preço fechado uma vez e adicionais conforme a regra", () => {
  const pricing = calculateReservationPricing({ ...input,
    ratePlan: { ...plan, billingMode: "package", validFrom: "2026-12-31", validUntil: "2027-01-05" },
    guests: [{ id: "child", reservationId: "", name: "Criança", age: 8, pricingRuleId: "child" }],
    pricingRules: [{ id: "child", name: "Criança", description: "", minAge: 6, maxAge: 11, price: 50 }]
  });
  assert.equal(pricing.dailyRate, null);
  assert.equal(pricing.baseTotal, 500);
  assert.equal(pricing.totalPrice, 750);
});

test("diária especial vale em qualquer data: a recepção escolhe quando usar", () => {
  const pricing = calculateReservationPricing({ ...input, checkInDate: "2027-03-10", checkOutDate: "2027-03-12" });
  assert.equal(pricing.totalPrice, 1000);
});

test("tarifa especial exige estadia mínima, categoria e regime cadastrados", () => {
  assert.throws(() => calculateReservationPricing({ ...input, checkOutDate: "2027-01-01" }), /pelo menos 2/i);
  assert.throws(() => calculateReservationPricing({ ...input, categoryId: "other" }), /não há valor/i);
  assert.throws(() => calculateReservationPricing({ ...input, mealPlan: "half_board" }), /não há valor/i);
  assert.throws(() => calculateReservationPricing({ ...input, ratePlan: { ...plan, active: false } }), /desativada/i);
});

test("diária especial com valor manual: total do quarto por noite, mesmo sem valor cadastrado", () => {
  const family = [
    { id: "a", reservationId: "", name: "", age: 35, pricingRuleId: null },
    { id: "c1", reservationId: "", name: "", age: 4, pricingRuleId: "child" },
    { id: "c2", reservationId: "", name: "", age: 8, pricingRuleId: "child" }
  ];
  const pricingRules = [{ id: "child", name: "Criança", description: "", minAge: 3, maxAge: 11, price: 50 }];
  // Casal não tem valor cadastrado nesta tarifa: sem valor manual, recusa; com ele, cobra a folha.
  assert.throws(() => calculateReservationPricing({ ...input, guests: family, pricingRules }), /não há valor/i);
  const pricing = calculateReservationPricing({ ...input, guests: family, pricingRules, dailyRateOverride: 900 });
  assert.equal(pricing.priceSource, "manual");
  assert.equal(pricing.dailyRate, 900);
  assert.equal(pricing.totalPrice, 900 * 5);
  assert.equal(pricing.ratePlan?.id, "plan");
  assert.throws(() => calculateReservationPricing({ ...input, checkOutDate: "2027-01-01", dailyRateOverride: 900 }), /pelo menos 2/i);
});

test("pacote com valor manual: total do pacote para o grupo, nas datas dele", () => {
  const packagePlan = { ...plan, billingMode: "package" as const, validFrom: "2026-12-31", validUntil: "2027-01-05" };
  const pricing = calculateReservationPricing({ ...input, ratePlan: packagePlan, dailyRateOverride: 5000,
    guests: [{ id: "child", reservationId: "", name: "", age: 8, pricingRuleId: "child" }],
    pricingRules: [{ id: "child", name: "Criança", description: "", minAge: 6, maxAge: 11, price: 50 }] });
  assert.equal(pricing.dailyRate, null);
  assert.equal(pricing.baseTotal, 5000);
  assert.equal(pricing.totalPrice, 5000);
  assert.throws(() => calculateReservationPricing({ ...input, ratePlan: packagePlan, dailyRateOverride: 5000, checkOutDate: "2027-01-04" }), /exige as datas/i);
});

test("pacote fechado rejeita períodos diferentes do cadastrado", () => {
  assert.throws(() => calculateReservationPricing({ ...input, checkOutDate: "2027-01-04",
    ratePlan: { ...plan, billingMode: "package", validFrom: "2026-12-31", validUntil: "2027-01-05" }
  }), /exige as datas/i);
});
