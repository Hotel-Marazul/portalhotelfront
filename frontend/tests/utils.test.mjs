import assert from "node:assert/strict";
import test from "node:test";
import { calculateNights, formatCurrency, formatPhone, formatPhoneInput } from "../src/utils/format.ts";
import { formatCPF, maskCPF, validateCPF } from "../src/utils/cpf.ts";

test("formata moeda e calcula noites por data civil", () => {
  assert.equal(formatCurrency(1234.5).replace(/\u00a0/g, " "), "R$ 1.234,50");
  assert.equal(formatCurrency(null), "R$ 0,00");
  assert.equal(calculateNights("2039-01-31", "2039-02-01"), 1);
  assert.equal(calculateNights("2039-02-01", "2039-02-07"), 6);
});

test("valida e formata CPF, preservando máscara redigida", () => {
  assert.equal(validateCPF("529.982.247-25"), true);
  assert.equal(validateCPF("529.982.247-24"), false);
  assert.equal(maskCPF("52998224725"), "529.982.247-25");
  assert.equal(formatCPF("52998224725"), "529.982.247-25");
  assert.equal(formatCPF("***.***.***-25"), "***.***.***-25");
});

test("telefone aparece separado: DDD, número e hífen", () => {
  for (const raw of ["51998568783", "(51) 99856-8783", "+55 (51) 99856-8783", "5551998568783", "+5551998568783"]) {
    assert.equal(formatPhone(raw), "51 99856-8783", raw);
  }
  assert.equal(formatPhone("5133334444"), "51 3333-4444");
  assert.equal(formatPhone("+351 912 345 678"), "+351 912 345 678");
  assert.equal(formatPhone("123"), "123");
  assert.equal(formatPhone(null), "");
});

test("máscara do telefone enquanto digita", () => {
  assert.equal(formatPhoneInput("51"), "51");
  assert.equal(formatPhoneInput("519985"), "51 9985");
  assert.equal(formatPhoneInput("5199856878"), "51 9985-6878");
  assert.equal(formatPhoneInput("51998568783"), "51 99856-8783");
  assert.equal(formatPhoneInput("51 99856-87839"), "51 99856-8783");
  assert.equal(formatPhoneInput("+351 912"), "+351 912");
});
