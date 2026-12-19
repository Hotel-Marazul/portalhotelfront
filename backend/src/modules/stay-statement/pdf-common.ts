import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import PDFDocument from "pdfkit";
import { env } from "../../config/env.js";
import { HOTEL_INFO } from "./statement.service.js";

/** Peças comuns aos PDFs do hotel (extrato e ficha de entrada): fonte, cores, cabeçalho e rodapé. */

// backend/assets em src/ e em dist/: os dois ficam três níveis abaixo de backend/.
export const DEFAULT_LOGO = fileURLToPath(new URL("../../../assets/logo-marazul.png", import.meta.url));

export const INK = "#1d2327";
export const MUTED = "#5f6b70";
export const RULE = "#d9dee0";
export const ACCENT = "#1f5fa8";
export const SOFT = "#f2f5f7";

// Caracteres além do Latin-1 que a codificação WinAnsi das fontes padrão do PDF tem.
const WIN_ANSI_EXTRA = new Set("€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ");

function isWinAnsi(char: string): boolean {
  const code = char.codePointAt(0) ?? 0;
  return (code >= 0x20 && code <= 0x7e) || (code >= 0xa0 && code <= 0xff) || WIN_ANSI_EXTRA.has(char) || char === "\n";
}

/** Helvetica só desenha WinAnsi: o que falta vira a letra base (ő → o) ou "?". */
export function toWinAnsi(text: string): string {
  let out = "";
  for (const char of text.replace(/[−‐‑]/g, "-")) {
    if (isWinAnsi(char)) {
      out += char;
      continue;
    }
    const base = char.normalize("NFD").replace(/\p{M}/gu, "");
    out += base && [...base].every(isWinAnsi) ? base : "?";
  }
  return out;
}

export const brl = (value: number) => value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" }).replace(/\u00a0/g, " ");

export function day(iso: string): string {
  return new Date(iso).toLocaleDateString("pt-BR", { timeZone: env.HOTEL_TIMEZONE });
}

export function dayTime(iso: string): string {
  return new Date(iso).toLocaleString("pt-BR", {
    timeZone: env.HOTEL_TIMEZONE, day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit"
  }).replace(",", "");
}

export function fullDayTime(iso: string): string {
  const time = new Date(iso).toLocaleTimeString("pt-BR", { timeZone: env.HOTEL_TIMEZONE, hour: "2-digit", minute: "2-digit" });
  return `${day(iso)} às ${time}`;
}

/** Documento A4 com páginas em buffer (para o rodapé "Página X de Y") e a promessa do PDF pronto. */
export function createHotelPdf(title: string) {
  const doc = new PDFDocument({
    size: "A4",
    bufferPages: true,
    margins: { top: 48, bottom: 56, left: 54, right: 54 },
    info: { Title: toWinAnsi(title), Author: HOTEL_INFO.name }
  });
  const chunks: Buffer[] = [];
  const done = new Promise<Buffer>((resolve, reject) => {
    doc.on("data", (chunk: Buffer) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    doc.on("error", reject);
  });
  return { doc, done };
}

/** Logo à esquerda, título e linhas de apoio à direita, e o fio. Devolve o y onde o conteúdo começa. */
export function drawHotelHeader(
  doc: PDFKit.PDFDocument,
  input: { title: string; lines: string[]; logoPath?: string }
): number {
  const t = toWinAnsi;
  const logoPath = input.logoPath ?? DEFAULT_LOGO;
  const left = doc.page.margins.left;
  const width = doc.page.width - left - doc.page.margins.right;
  let y = 44;
  const logoWidth = 130;
  let headerBottom = y + 30;
  if (existsSync(logoPath)) {
    doc.image(logoPath, left, y, { width: logoWidth });
    headerBottom = y + logoWidth * (177 / 520);
  } else {
    doc.font("Helvetica-Bold").fontSize(16).fillColor(ACCENT).text(t(HOTEL_INFO.name), left, y + 6);
  }
  doc.fillColor(INK).font("Helvetica-Bold").fontSize(17).text(t(input.title), left, 50, { width, align: "right" });
  doc.font("Helvetica").fontSize(9).fillColor(MUTED);
  input.lines.forEach((line, index) => {
    if (index === 0) doc.text(t(line), left, 72, { width, align: "right" });
    else doc.text(t(line), { width, align: "right" });
  });
  y = Math.max(headerBottom, doc.y) + 12;
  doc.moveTo(left, y).lineTo(left + width, y).lineWidth(0.8).strokeColor(RULE).stroke();
  return y + 12;
}

/** Endereço do hotel e "Página X de Y" em todas as páginas. Chamar antes de doc.end(). */
export function drawHotelFooter(doc: PDFKit.PDFDocument) {
  const t = toWinAnsi;
  const left = doc.page.margins.left;
  const width = doc.page.width - left - doc.page.margins.right;
  const range = doc.bufferedPageRange();
  for (let index = range.start; index < range.start + range.count; index++) {
    doc.switchToPage(index);
    const footerY = doc.page.height - 38;
    doc.moveTo(left, footerY - 8).lineTo(left + width, footerY - 8).lineWidth(0.5).strokeColor(RULE).stroke();
    doc.font("Helvetica").fontSize(7.5).fillColor(MUTED)
      .text(t(`${HOTEL_INFO.name} · ${HOTEL_INFO.address} · ${HOTEL_INFO.phone}`), left, footerY, { width: width - 60, lineBreak: false, height: 10 })
      .text(`Página ${index + 1} de ${range.count}`, left + width - 60, footerY, { width: 60, align: "right", lineBreak: false, height: 10 });
  }
}
