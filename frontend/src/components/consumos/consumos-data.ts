export interface ConsumptionItem {
  id: string;
  name: string;
  unitPrice: number;
  active: boolean;
}

export const brl = (value: number) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

/** "7", "7,5", "7,50" ou "1.250,00" → número; inválido ou zero → null. */
export function parsePrice(text: string): number | null {
  const clean = text.trim().replace(/^R\$\s*/, "");
  if (!clean) return null;
  const normalized = clean.includes(",") ? clean.replace(/\./g, "").replace(",", ".") : clean;
  if (!/^\d+(\.\d{1,2})?$/.test(normalized)) return null;
  const value = Number(normalized);
  return value > 0 ? value : null;
}

export function priceInput(value: number): string {
  return value.toFixed(2).replace(".", ",");
}

export function validateItemForm(name: string, price: string): { ok: true; body: { name: string; unitPrice: number } } | { ok: false; errors: { name?: string; price?: string } } {
  const errors: { name?: string; price?: string } = {};
  if (name.trim().length < 2) errors.name = "Informe o nome.";
  const unitPrice = parsePrice(price);
  if (unitPrice === null) errors.price = "Informe o preço, maior que zero.";
  if (errors.name || errors.price || unitPrice === null) return { ok: false, errors };
  return { ok: true, body: { name: name.trim(), unitPrice } };
}
