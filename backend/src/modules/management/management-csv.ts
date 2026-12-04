/** CSV da Gestão para o Excel em pt-BR: BOM UTF-8, separador `;` e vírgula decimal. */

export interface CsvDay {
  date: string;
  revenue: number;
  realized: boolean;
  roomNights: number;
  occupancy: number;
}

export interface CsvCategory {
  name: string;
  rooms: number;
  occupancy: number;
  averageDailyRate: number | null;
  revpar: number | null;
  revenue: number;
}

function cell(value: string | number | null): string {
  if (value === null) return "";
  // Texto que começa com = + - @ (ou tab/CR) vira fórmula no Excel; o apóstrofo deixa como texto.
  const text = typeof value === "number" ? value.toFixed(2).replace(".", ",") : value.replace(/^[=+\-@\t\r]/, "'$&");
  return /[;"\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

function row(values: Array<string | number | null>): string {
  return values.map(cell).join(";");
}

function brDate(civil: string): string {
  const [year, month, day] = civil.split("-");
  return `${day}/${month}/${year}`;
}

export function managementCsv(days: CsvDay[], categories: CsvCategory[]): string {
  const lines = [
    row(["Data", "Realizado", "Já reservado", "Quarto-noites", "Ocupação (%)"]),
    ...days.map((day) =>
      row([brDate(day.date), day.realized ? day.revenue : 0, day.realized ? 0 : day.revenue, String(day.roomNights), day.occupancy])
    ),
    "",
    row(["Categoria", "Quartos", "Ocupação (%)", "Diária média", "RevPAR", "Receita"]),
    ...categories.map((category) =>
      row([category.name, String(category.rooms), category.occupancy, category.averageDailyRate, category.revpar, category.revenue])
    )
  ];
  return `﻿${lines.join("\r\n")}\r\n`;
}
