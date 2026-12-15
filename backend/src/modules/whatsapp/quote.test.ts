import assert from "node:assert/strict";
import test from "node:test";
import type { PricingRule, ReservationGuest } from "../../domain/models.js";
import { calculateReservationPricing } from "../../utils/reservation.js";
import { validateSuggestionParts } from "./suggestions.service.js";
import { quoteBreakdown, quotedRatePlan, weekdayName } from "./quote.js";

const holiday = {
  id: "natal", name: "Natal e Ano Novo", billingMode: "daily" as const, active: true,
  festiveFrom: "2026-12-20", festiveUntil: "2027-01-05", weekendMaxNights: 3
};
const pack = { id: "carnaval", name: "Carnaval", billingMode: "package" as const, active: true, festiveFrom: null, festiveUntil: null, weekendMaxNights: null };

test("dia da semana das datas civis", () => {
  assert.equal(weekdayName("2026-12-15"), "terça-feira");
  assert.equal(weekdayName("2026-12-18"), "sexta-feira");
  assert.equal(weekdayName("2026-12-20"), "domingo");
});

test("tarifa cotada: festas, fim de semana curto ou tabela padrão", () => {
  // Em 15/12, de sexta 18 a domingo 20: fim de semana de 2 diárias.
  assert.equal(quotedRatePlan([pack, holiday], "2026-12-18", "2026-12-20")?.id, "natal");
  // Entrada nas festas: qualquer duração, mesmo passando do fim do período.
  assert.equal(quotedRatePlan([holiday], "2026-12-28", "2027-01-08")?.id, "natal");
  assert.equal(quotedRatePlan([holiday], "2027-01-05", "2027-01-15")?.id, "natal");
  // Fora das festas: 5 diárias em fevereiro, padrão; terça a quinta, padrão; quinta a domingo, especial.
  assert.equal(quotedRatePlan([holiday], "2027-02-08", "2027-02-13"), null);
  assert.equal(quotedRatePlan([holiday], "2027-02-09", "2027-02-11"), null);
  assert.equal(quotedRatePlan([holiday], "2027-02-11", "2027-02-14")?.id, "natal");
  // Sábado a terça (3 noites, com sábado): especial; sexta a terça (4 noites): padrão.
  assert.equal(quotedRatePlan([holiday], "2027-02-13", "2027-02-16")?.id, "natal");
  assert.equal(quotedRatePlan([holiday], "2027-02-12", "2027-02-16"), null);
  // Sem regra cadastrada, ou desativada: padrão.
  assert.equal(quotedRatePlan([{ ...holiday, festiveFrom: null, festiveUntil: null, weekendMaxNights: null }], "2026-12-28", "2026-12-30"), null);
  assert.equal(quotedRatePlan([{ ...holiday, active: false }], "2026-12-28", "2026-12-30"), null);
});

const rules: PricingRule[] = [
  { id: "bebe", name: "0 a 2", description: "0 a 2", minAge: 0, maxAge: 2, price: 0, halfBoardPrice: 0 },
  { id: "crianca", name: "6 a 11", description: "6 a 11", minAge: 6, maxAge: 11, price: 80, halfBoardPrice: 100 },
  { id: "adulto", name: "adulto", description: "adulto", minAge: 12, maxAge: 120, price: 120, halfBoardPrice: 150 }
];
const guest = (id: string, age: number, rule: string): ReservationGuest => ({ id, reservationId: "", name: "", age, pricingRuleId: rule });

test("detalhe: casal + criança de 11 anos, só café, 3 diárias", () => {
  const guests = [guest("a", 18, "adulto"), guest("c", 11, "crianca")];
  const pricing = calculateReservationPricing({
    checkInDate: "2027-02-10", checkOutDate: "2027-02-13", guests, pricingRules: rules, mealPlan: "breakfast",
    singlePrice: 240, couplePrice: 400, legacyDailyPrice: 400
  });
  const detail = quoteBreakdown(pricing, guests, rules, "breakfast");
  assert.deepEqual(detail, {
    base: { occupancy: "casal", perNight: "400.00" },
    additionals: [{ label: "criança de 11 anos", perNight: "80.00" }],
    dailyTotal: "480.00"
  });
  assert.equal(pricing.totalPrice, 1440);

  // Sugestão pode citar a diária base, o adicional, a diária total e o total; outro valor é recusado.
  const facts = { prices: [{ total: "1440.00", ...detail }] };
  const text = "Temos 1 quarto Simples disponível. Só café: casal R$ 400,00 + criança de 11 anos R$ 80,00 = R$ 480,00 por diária. Total das 3 diárias: R$ 1.440,00. Qual opção prefere?";
  assert.equal(validateSuggestionParts([{ text, gap: false }], facts).text, text);
  assert.throws(() => validateSuggestionParts([{ text: "Diária R$ 490,00.", gap: false }], facts));
});

test("detalhe: terceiro adulto e bebê que não paga", () => {
  const guests = [guest("a", 18, "adulto"), guest("b", 18, "adulto"), guest("c", 2, "bebe")];
  const pricing = calculateReservationPricing({
    checkInDate: "2027-02-10", checkOutDate: "2027-02-12", guests, pricingRules: rules, mealPlan: "half_board",
    singlePrice: 240, couplePrice: 400, legacyDailyPrice: 400, halfBoardPrice: 500
  });
  assert.deepEqual(quoteBreakdown(pricing, guests, rules, "half_board"), {
    base: { occupancy: "casal", perNight: "500.00" },
    additionals: [{ label: "adulto adicional", perNight: "150.00" }, { label: "criança de 2 anos", free: true }],
    dailyTotal: "650.00"
  });
});
