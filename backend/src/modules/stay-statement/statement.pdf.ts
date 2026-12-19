import {
  ACCENT, brl, createHotelPdf, day, dayTime, drawHotelFooter, drawHotelHeader, fullDayTime, INK, MUTED, RULE, SOFT, toWinAnsi
} from "./pdf-common.js";
import { HOTEL_INFO, type StatementData } from "./statement.service.js";

export { toWinAnsi } from "./pdf-common.js";

const STAGE_LABEL: Record<string, string> = { Confirmacao: "Sinal", CheckIn: "Check-in", CheckOut: "Check-out" };
const METHOD_LABEL: Record<string, string> = {
  Pix: "Pix", Dinheiro: "Dinheiro", CartaoDebito: "Cartão de débito", CartaoCredito: "Cartão de crédito"
};

/** Texto do termo, o mesmo da página de assinatura do hóspede. */
export function termText(data: StatementData): string {
  const cpf = data.holder.cpf ? `, CPF ${data.holder.cpf}` : "";
  return `Eu, ${data.holder.name}${cpf}, hóspede titular do quarto ${data.room.label} no período de ${day(data.checkInDate)} a ` +
    `${day(data.checkOutDate)}, declaro que conferi os consumos relacionados neste extrato, no valor total de ` +
    `${brl(data.consumptionsTotal)}, e reconheço que foram feitos por mim ou pelos acompanhantes da minha reserva ` +
    `durante a hospedagem no ${HOTEL_INFO.name}.`;
}

interface Column { label: string; width: number; align?: "left" | "right" }

/** Desenha o extrato em uma página A4 (mais páginas só com muitos lançamentos). */
export function renderStatementPdf(
  data: StatementData,
  options: { issuedAt?: Date; logoPath?: string } = {}
): Promise<Buffer> {
  const issuedAt = (options.issuedAt ?? new Date()).toISOString();
  const { doc, done } = createHotelPdf(`Extrato da estadia - quarto ${data.room.label}`);

  const t = toWinAnsi;
  const left = doc.page.margins.left;
  const width = doc.page.width - left - doc.page.margins.right;
  const bottomLimit = () => doc.page.height - doc.page.margins.bottom - 10;
  let y = drawHotelHeader(doc, {
    title: "Extrato da estadia",
    lines: [`Reserva ${data.reservationCode}`, `Emitido em ${fullDayTime(issuedAt)}`],
    logoPath: options.logoPath
  });

  // Hóspede e estadia em duas colunas.
  const colWidth = (width - 20) / 2;
  const block = (x: number, title: string, rows: Array<[string, string]>) => {
    doc.font("Helvetica-Bold").fontSize(8).fillColor(ACCENT).text(title.toUpperCase(), x, y, { width: colWidth, characterSpacing: 0.6 });
    let rowY = y + 14;
    for (const [label, value] of rows) {
      doc.font("Helvetica").fontSize(9).fillColor(MUTED).text(t(label), x, rowY, { width: 78 });
      doc.font("Helvetica").fontSize(9.5).fillColor(INK).text(t(value), x + 80, rowY, { width: colWidth - 80 });
      rowY = doc.y + 4;
    }
    return rowY;
  };
  const holderRows: Array<[string, string]> = [["Titular", data.holder.name]];
  if (data.holder.cpf) holderRows.push(["CPF", data.holder.cpf]);
  holderRows.push(["Acompanhantes", data.companions.length ? data.companions.join("\n") : "—"]);
  if (data.holder.phone) holderRows.push(["Telefone", data.holder.phone]);
  const leftBottom = block(left, "Hóspede", holderRows);
  const rightBottom = block(left + colWidth + 20, "Estadia", [
    ["Acomodação", `Quarto ${data.room.label}${data.room.category ? ` · ${data.room.category}` : ""}`],
    ["Entrada", day(data.checkInDate)],
    ["Saída", day(data.checkOutDate)],
    ["Noites", String(data.nights)]
  ]);
  y = Math.max(leftBottom, rightBottom) + 6;

  const ensureSpace = (needed: number) => {
    if (y + needed > bottomLimit()) {
      doc.addPage();
      y = doc.page.margins.top;
    }
  };

  const table = (title: string, columns: Column[], rows: string[][], totalLabel: string, total: number, note?: string) => {
    ensureSpace(60);
    doc.font("Helvetica-Bold").fontSize(8).fillColor(ACCENT).text(title.toUpperCase(), left, y, { characterSpacing: 0.6 });
    y = doc.y + 6;
    const header = () => {
      doc.rect(left, y, width, 16).fill(SOFT);
      let x = left + 6;
      for (const column of columns) {
        doc.font("Helvetica-Bold").fontSize(8.5).fillColor(MUTED).text(t(column.label), x, y + 4, { width: column.width - 12, align: column.align ?? "left" });
        x += column.width;
      }
      y += 16;
    };
    header();
    if (rows.length === 0) {
      doc.font("Helvetica").fontSize(9.5).fillColor(MUTED).text("Nenhum lançamento.", left + 6, y + 5);
      y += 20;
    }
    for (const row of rows) {
      if (y + 18 > bottomLimit()) {
        doc.addPage();
        y = doc.page.margins.top;
        header();
      }
      let x = left + 6;
      row.forEach((cell, index) => {
        doc.font("Helvetica").fontSize(9.5).fillColor(INK).text(t(cell), x, y + 5, {
          width: columns[index].width - 12, align: columns[index].align ?? "left", lineBreak: false, ellipsis: true
        });
        x += columns[index].width;
      });
      y += 18;
      doc.moveTo(left, y).lineTo(left + width, y).lineWidth(0.5).strokeColor(RULE).stroke();
    }
    if (note) doc.font("Helvetica").fontSize(8).fillColor(MUTED).text(t(note), left, y + 7, { width: 260 });
    doc.font("Helvetica-Bold").fontSize(9.5).fillColor(INK)
      .text(t(totalLabel), left, y + 6, { width: width - 96, align: "right" })
      .text(brl(total), left + width - 96, y + 6, { width: 90, align: "right" });
    y += 26;
  };

  table(
    "Diárias",
    [{ label: "Descrição", width: width - 102 }, { label: "Valor", width: 102, align: "right" }],
    [[`Hospedagem no quarto ${data.room.label} · ${data.nights} ${data.nights === 1 ? "noite" : "noites"}, de ${day(data.checkInDate)} a ${day(data.checkOutDate)}`, brl(data.dailyTotal)]],
    "Total de diárias",
    data.dailyTotal
  );
  table(
    "Consumos",
    [
      { label: "Data", width: 92 },
      { label: "Item", width: width - 92 - 50 - 90 - 102 },
      { label: "Qtd.", width: 50, align: "right" },
      { label: "Unitário", width: 90, align: "right" },
      { label: "Valor", width: 102, align: "right" }
    ],
    data.consumptions.map((item) => [dayTime(item.createdAt), item.itemName, String(item.quantity), brl(item.unitPrice), brl(item.amount)]),
    "Total de consumos",
    data.consumptionsTotal,
    "Lançamentos cancelados não aparecem neste extrato."
  );
  table(
    "Pagamentos",
    [{ label: "Data", width: 92 }, { label: "Etapa", width: 110 }, { label: "Forma", width: width - 92 - 110 - 102 }, { label: "Valor", width: 102, align: "right" }],
    data.payments.map((payment) => [
      dayTime(payment.createdAt),
      payment.reversal ? "Estorno" : STAGE_LABEL[payment.stage] ?? payment.stage,
      METHOD_LABEL[payment.method] ?? payment.method,
      brl(payment.amount)
    ]),
    "Total pago",
    data.paidTotal
  );

  // Resumo da conta.
  ensureSpace(90);
  const boxWidth = 250;
  const boxX = left + width - boxWidth;
  const lines: Array<[string, string]> = [["Diárias", brl(data.dailyTotal)], ["Consumos", brl(data.consumptionsTotal)], ["Pago", `- ${brl(data.paidTotal)}`]];
  doc.rect(boxX, y, boxWidth, 18 * lines.length + 30).lineWidth(0.8).strokeColor(RULE).stroke();
  let boxY = y + 9;
  for (const [label, value] of lines) {
    doc.font("Helvetica").fontSize(10).fillColor(MUTED).text(label, boxX + 14, boxY, { width: 120 });
    doc.fillColor(INK).text(value, boxX + 120, boxY, { width: boxWidth - 134, align: "right" });
    boxY += 18;
  }
  doc.moveTo(boxX + 14, boxY - 4).lineTo(boxX + boxWidth - 14, boxY - 4).lineWidth(0.6).strokeColor(RULE).stroke();
  doc.font("Helvetica-Bold").fontSize(12).fillColor(data.balanceDue > 0 ? ACCENT : INK)
    .text(data.balanceDue > 0 ? "Saldo a pagar" : "Saldo", boxX + 14, boxY + 4, { width: 120 })
    .text(brl(data.balanceDue), boxX + 120, boxY + 4, { width: boxWidth - 134, align: "right" });
  y = boxY + 34;

  // Termo de reconhecimento de consumos.
  if (data.term.kind !== "none") {
    const paragraph = t(termText(data));
    doc.font("Helvetica").fontSize(10);
    const paragraphHeight = doc.heightOfString(paragraph, { width, align: "justify", lineGap: 2.5 });
    ensureSpace(paragraphHeight + 110);
    doc.font("Helvetica-Bold").fontSize(8).fillColor(ACCENT).text("TERMO DE RECONHECIMENTO DE CONSUMOS", left, y, { characterSpacing: 0.6 });
    y = doc.y + 8;
    doc.font("Helvetica").fontSize(10).fillColor(INK).text(paragraph, left, y, { width, align: "justify", lineGap: 2.5 });
    y = doc.y + 10;

    const signer = data.holder.cpf ? `${data.holder.name} · CPF ${data.holder.cpf}` : data.holder.name;
    if (data.term.kind === "signed") {
      doc.image(data.term.signaturePng, left + 10, y, { fit: [240, 64] });
      y += 68;
      doc.moveTo(left, y).lineTo(left + 300, y).lineWidth(0.8).strokeColor(INK).stroke();
      doc.font("Helvetica").fontSize(9).fillColor(INK).text(t(signer), left, y + 5, { width: 320 });
      doc.fillColor(MUTED).text(t(`Assinado pelo celular do hóspede em ${fullDayTime(data.term.signedAt)}`), left, doc.y + 1, { width: 320 });
    } else if (data.term.kind === "declined") {
      doc.font("Helvetica-Bold").fontSize(10).fillColor(INK).text(t(`Não assinado: ${data.term.reason}`), left, y + 4, { width, align: "justify" });
      doc.font("Helvetica").fontSize(9).fillColor(MUTED).text(t(`Registrado pela recepção em ${fullDayTime(data.term.declinedAt)}`), left, doc.y + 2, { width });
    } else {
      y += 44;
      doc.moveTo(left, y).lineTo(left + 300, y).lineWidth(0.8).strokeColor(INK).stroke();
      doc.font("Helvetica").fontSize(9).fillColor(INK).text(t(signer), left, y + 5, { width: 320 });
      doc.fillColor(MUTED).text("Assinatura do hóspede", left, doc.y + 1, { width: 320 });
    }
  }

  drawHotelFooter(doc);
  doc.end();
  return done;
}

export function statementFileName(data: StatementData): string {
  const room = data.room.label.replace(/[^0-9A-Za-z]+/g, "-");
  return `extrato-quarto-${room}-${data.checkInDate.slice(0, 10)}.pdf`;
}
