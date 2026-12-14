import assert from "node:assert/strict";
import test from "node:test";
import { calculateReservationPricing, type ReservationPricingInput } from "./reservation.js";

const guest = (age: number, rule: string | null = null) => ({
  id: `g-${age}`, reservationId: "", name: `Hóspede ${age}`, age, pricingRuleId: rule
});
const input: ReservationPricingInput = {
  checkInDate: "2026-12-20", checkOutDate: "2026-12-25",
  singlePrice: null, couplePrice: 473, halfBoardPrice: 583,
  rateValidFrom: "2026-12-01", rateValidUntil: "2027-03-01",
  guests: [guest(35)],
  pricingRules: [
    { id: "free", name: "Bebê", description: "", minAge: 0, maxAge: 2, price: 0 },
    { id: "child", name: "Criança", description: "", minAge: 3, maxAge: 5, price: 100, billingBasis: "per_stay" },
    { id: "older", name: "Criança", description: "", minAge: 6, maxAge: 11, price: 120 },
    { id: "adult", name: "Adicional", description: "", minAge: 12, maxAge: 120, price: 200 }
  ]
};

test("casal por cinco diárias com café e meia pensão", () => {
  assert.equal(calculateReservationPricing(input).totalPrice, 2365);
  assert.equal(calculateReservationPricing({ ...input, mealPlan: "half_board" }).totalPrice, 2915);
});

test("criança 3–5 paga cem uma vez, nos dois regimes e por criança", () => {
  for (const mealPlan of ["breakfast", "half_board"] as const) {
    const pricing = calculateReservationPricing({ ...input, mealPlan, guests: [...input.guests, guest(4, "child"), guest(5, "child")] });
    assert.equal(pricing.totalPrice, (mealPlan === "breakfast" ? 2365 : 2915) + 200);
    assert.equal(pricing.additionalStayTotal, 200);
    assert.equal(pricing.additionalDailyTotal, 0);
  }
});

test("limites de idade e adicionais por diária", () => {
  for (const [age, rule, extra] of [[0, "free", 0], [2, "free", 0], [3, "child", 100], [5, "child", 100], [6, "older", 600], [11, "older", 600], [12, "adult", 1000]] as const) {
    assert.equal(calculateReservationPricing({ ...input, guests: [...input.guests, guest(age, rule)] }).totalPrice, 2365 + extra);
  }
});

test("datas fora da validade usam a diária atual da categoria", () => {
  for (const [checkInDate, checkOutDate, nights] of [["2027-02-28", "2027-03-01", 1], ["2026-11-30", "2026-12-02", 2], ["2027-02-28", "2027-03-02", 2], ["2027-12-20", "2027-12-25", 5]] as const) {
    assert.equal(calculateReservationPricing({ ...input, checkInDate, checkOutDate }).totalPrice, 473 * nights);
  }
});

test("meia pensão ausente não utiliza o preço do café", () => {
  assert.throws(() => calculateReservationPricing({ ...input, mealPlan: "half_board", halfBoardPrice: null }), /meia pensão/i);
});

test("diária manual é o total do quarto: não soma adicionais, mas valida as regras de idade", () => {
  const pricing = calculateReservationPricing({ ...input, guests: [...input.guests, guest(4, "child"), guest(8, "older")], dailyRateOverride: 400, discountAmount: 50 });
  assert.equal(pricing.totalPrice, 400 * 5 - 50);
  assert.equal(pricing.additionalDailyTotal, 0);
  assert.equal(pricing.additionalStayTotal, undefined);
  assert.throws(() => calculateReservationPricing({ ...input, guests: [...input.guests, guest(8, "child")], dailyRateOverride: 400 }), /compatível/i);
  assert.throws(() => calculateReservationPricing({ ...input, guests: [...input.guests, guest(8, "child")] }), /compatível/i);
  assert.throws(() => calculateReservationPricing({ ...input, discountAmount: 9999 }), /desconto/i);
});

test("criança não completa o casal: adulto com criança de 9 paga solteiro mais a regra", () => {
  const withSingle = { ...input, singlePrice: 286, couplePrice: 440, guests: [guest(9, "older")] };
  const pricing = calculateReservationPricing(withSingle);
  assert.equal(pricing.rateType, "single");
  assert.equal(pricing.totalPrice, (286 + 120) * 5);
});

test("o primeiro acompanhante de 12 anos ou mais completa o casal, em qualquer posição", () => {
  const base = { ...input, singlePrice: 286, couplePrice: 440 };
  assert.equal(calculateReservationPricing({ ...base, guests: [guest(13)] }).totalPrice, 440 * 5);
  const mixed = calculateReservationPricing({ ...base, guests: [guest(9, "older"), guest(35)] });
  assert.equal(mixed.rateType, "couple");
  assert.equal(mixed.totalPrice, (440 + 120) * 5);
  assert.throws(() => calculateReservationPricing({ ...base, guests: [guest(9)] }), /regra de preço/i);
});

// Temporada 2026/2027 (openspec/changes/update-season-rates-and-guest-address).
const season = (category: "simples" | "standard" | "luxo", extra: Partial<ReservationPricingInput> = {}): ReservationPricingInput => ({
  checkInDate: "2027-01-10", checkOutDate: "2027-01-13",
  ...{
    simples: { singlePrice: 240, singleHalfBoardPrice: 300, couplePrice: 400, halfBoardPrice: 500 },
    standard: { singlePrice: 258, singleHalfBoardPrice: 318, couplePrice: 430, halfBoardPrice: 530 },
    luxo: { singlePrice: null, singleHalfBoardPrice: null, couplePrice: 450, halfBoardPrice: 550 }
  }[category],
  guests: [],
  pricingRules: [
    { id: "baby", name: "0 a 2", description: "", minAge: 0, maxAge: 2, price: 0, halfBoardPrice: 0 },
    { id: "kid", name: "3 a 5", description: "", minAge: 3, maxAge: 5, price: 30, halfBoardPrice: 50 },
    { id: "older", name: "6 a 11", description: "", minAge: 6, maxAge: 11, price: 80, halfBoardPrice: null }
  ],
  ...extra
});

test("solteiro no Simples com meia pensão paga a meia pensão de solteiro", () => {
  const pricing = calculateReservationPricing(season("simples", { mealPlan: "half_board" }));
  assert.equal(pricing.rateType, "single");
  assert.equal(pricing.dailyRate, 300);
});

test("solteiro no Standard com café paga o café de solteiro", () => {
  assert.equal(calculateReservationPricing(season("standard", { mealPlan: "breakfast" })).dailyRate, 258);
  assert.equal(calculateReservationPricing(season("standard")).dailyRate, 258);
});

test("categoria sem preço de solteiro cobra o de casal no mesmo regime", () => {
  assert.equal(calculateReservationPricing(season("luxo", { mealPlan: "half_board" })).dailyRate, 550);
  assert.equal(calculateReservationPricing(season("luxo")).dailyRate, 450);
  assert.equal(calculateReservationPricing(season("simples", { mealPlan: "half_board", singleHalfBoardPrice: undefined })).dailyRate, 500);
});

test("casal não muda com o preço de solteiro", () => {
  const pricing = calculateReservationPricing(season("simples", { mealPlan: "half_board", guests: [guest(30)] }));
  assert.equal(pricing.rateType, "couple");
  assert.equal(pricing.dailyRate, 500);
  assert.equal(calculateReservationPricing(season("simples", { guests: [guest(30)] })).dailyRate, 400);
});

test("criança de 4 anos por 3 noites no Standard: café 1.380 e meia pensão 1.740", () => {
  const guests = [guest(30), guest(4, "kid")];
  assert.equal(calculateReservationPricing(season("standard", { guests })).totalPrice, 1380);
  const halfBoard = calculateReservationPricing(season("standard", { guests, mealPlan: "half_board" }));
  assert.equal(halfBoard.additionalDailyTotal, 50);
  assert.equal(halfBoard.totalPrice, 1740);
});

test("bebê não acrescenta valor em nenhum regime", () => {
  for (const mealPlan of ["breakfast", "half_board"] as const) {
    const pricing = calculateReservationPricing(season("standard", { mealPlan, guests: [guest(30), guest(1, "baby")] }));
    assert.equal(pricing.additionalDailyTotal, 0);
    assert.equal(pricing.totalPrice, (mealPlan === "breakfast" ? 430 : 530) * 3);
  }
});

test("regra sem valor de meia pensão usa o valor com café", () => {
  const pricing = calculateReservationPricing(season("standard", { mealPlan: "half_board", guests: [guest(30), guest(8, "older")] }));
  assert.equal(pricing.additionalDailyTotal, 80);
  assert.equal(pricing.totalPrice, (530 + 80) * 3);
});

test("tarifa especial com meia pensão cobra o adicional de meia pensão da regra", () => {
  const ratePlan = {
    id: "natal", version: 1, name: "Natal e Ano Novo", billingMode: "daily" as const, active: true,
    validFrom: null, validUntil: null, minimumNights: 1,
    rates: [{ categoryId: "standard", mealPlan: "half_board" as const, occupancy: "couple" as const, amount: 583 }]
  };
  const pricing = calculateReservationPricing(season("standard", {
    checkInDate: "2026-12-24", checkOutDate: "2026-12-26", mealPlan: "half_board", ratePlan, categoryId: "standard",
    guests: [guest(30), guest(4, "kid")]
  }));
  assert.equal(pricing.dailyRate, 583);
  assert.equal(pricing.additionalDailyTotal, 50);
  assert.equal(pricing.totalPrice, (583 + 50) * 2);
});
