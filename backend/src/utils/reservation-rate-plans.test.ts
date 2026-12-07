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
  assert.throws(() => calculateReservationPricing({ ...input, dailyRateOverride: 1 }), /não permite diária manual/i);
  assert.throws(() => calculateReservationPricing({ ...input, ratePlan: { ...plan, active: false } }), /desativada/i);
});

test("pacote fechado rejeita períodos diferentes do cadastrado", () => {
  assert.throws(() => calculateReservationPricing({ ...input, checkOutDate: "2027-01-04",
    ratePlan: { ...plan, billingMode: "package", validFrom: "2026-12-31", validUntil: "2027-01-05" }
  }), /exige as datas/i);
});
