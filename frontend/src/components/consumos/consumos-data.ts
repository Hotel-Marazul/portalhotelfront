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

export interface ConsumptionLaunch {
  id: string;
  itemId: string;
  itemName: string;
  unitPrice: number;
  quantity: number;
  amount: number;
  createdAt: string;
  createdBy: string | null;
  cancelledAt: string | null;
  cancelledBy: string | null;
  cancelReason: string | null;
}

export interface ConsumptionList {
  items: ConsumptionLaunch[];
  /** Soma dos não cancelados. */
  total: number;
}

export const MAX_QUANTITY = 99;

/** Consumo só depois do check-in: hospedada ou concluída. */
export function canLaunchConsumption(status: string | null | undefined): boolean {
  return status === "EmAndamento" || status === "Concluída" || status === "Concluida";
}

export function clampQuantity(value: number): number {
  if (!Number.isFinite(value)) return 1;
  return Math.min(MAX_QUANTITY, Math.max(1, Math.round(value)));
}

/** Valor em centavos para não errar 3 × 0,10. */
export function launchAmount(unitPrice: number, quantity: number): number {
  return (Math.round(unitPrice * 100) * quantity) / 100;
}
