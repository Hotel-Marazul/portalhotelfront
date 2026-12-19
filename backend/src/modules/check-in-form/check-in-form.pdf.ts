import {
  ACCENT, brl, createHotelPdf, day, drawHotelFooter, drawHotelHeader, fullDayTime, INK, MUTED, toWinAnsi
} from "../stay-statement/pdf-common.js";
import type { CheckInFormContent, CheckInFormTerm } from "./check-in-form.service.js";

/** Endereço numa linha, como o titular confere. */
export function holderAddressLine(holder: CheckInFormContent["holder"]): string {
  const cityState = [holder.city, holder.state].filter(Boolean).join(" — ");
  const parts = [holder.address, holder.neighborhood, cityState, holder.cep ? `CEP ${holder.cep.replace(/^(\d{5})(\d{3})$/, "$1-$2")}` : ""];
  if (holder.livesAbroad && holder.country) parts.push(holder.country);
  return parts.filter((part) => part.trim() !== "").join(", ");
}

export function companionLine(companion: CheckInFormContent["companions"][number]): string {
  const age = companion.age === null ? "" : ` · ${companion.age} ${companion.age === 1 ? "ano" : "anos"}`;
  return `${companion.name}${age}${companion.guardian ? ` · ${companion.guardian}` : ""}`;
}

/** Desenha a ficha de entrada em uma página A4. Textos corridos saem justificados. */
export function renderCheckInFormPdf(
  form: CheckInFormContent,
  term: CheckInFormTerm,
  options: { issuedAt?: Date; logoPath?: string } = {}
): Promise<Buffer> {
  const issuedAt = (options.issuedAt ?? new Date()).toISOString();
  const { doc, done } = createHotelPdf(`Ficha de entrada - quarto ${form.room.label}`);
  const t = toWinAnsi;
  const left = doc.page.margins.left;
  const width = doc.page.width - left - doc.page.margins.right;
  const bottomLimit = () => doc.page.height - doc.page.margins.bottom - 10;
  let y = drawHotelHeader(doc, {
    title: "Ficha de entrada",
    lines: [`Reserva ${form.reservationCode}`, `Emitida em ${fullDayTime(issuedAt)}`],
    logoPath: options.logoPath
  });

  const ensureSpace = (needed: number) => {
    if (y + needed > bottomLimit()) {
      doc.addPage();
      y = doc.page.margins.top;
    }
  };
  const sectionTitle = (title: string) => {
    doc.font("Helvetica-Bold").fontSize(8).fillColor(ACCENT).text(title.toUpperCase(), left, y, { characterSpacing: 0.6 });
    y = doc.y + 6;
  };

  // Titular e estadia em duas colunas.
  const colWidth = (width - 20) / 2;
  const block = (x: number, title: string, rows: Array<[string, string]>) => {
    doc.font("Helvetica-Bold").fontSize(8).fillColor(ACCENT).text(title.toUpperCase(), x, y, { width: colWidth, characterSpacing: 0.6 });
    let rowY = y + 14;
    for (const [label, value] of rows) {
      doc.font("Helvetica").fontSize(9).fillColor(MUTED).text(t(label), x, rowY, { width: 78 });
      doc.font("Helvetica").fontSize(9.5).fillColor(INK).text(t(value || "—"), x + 80, rowY, { width: colWidth - 80 });
      rowY = doc.y + 4;
    }
    return rowY;
  };
  const holder = form.holder;
  const vehicle = [holder.vehicle, holder.plate ? `placa ${holder.plate}` : ""].filter(Boolean).join(" · ");
  const leftBottom = block(left, "Titular", [
    ["Nome", holder.name],
    ["CPF", holder.cpf],
    ["Telefone", holder.phone],
    ["E-mail", holder.email],
    ["Endereço", holderAddressLine(holder)],
    ["Profissão", holder.profession],
    ["Veículo", vehicle]
  ]);
  const rightBottom = block(left + colWidth + 20, "Estadia", [
    ["Acomodação", `Quarto ${form.room.label}${form.room.category ? ` · ${form.room.category}` : ""}`],
    ["Entrada", day(form.checkInDate)],
    ["Saída", day(form.checkOutDate)],
    ["Noites", String(form.nights)],
    ["Diárias", brl(form.dailyTotal)],
    ["Pago", brl(form.paidTotal)]
  ]);
  y = Math.max(leftBottom, rightBottom) + 8;

  sectionTitle("Acompanhantes");
  doc.font("Helvetica").fontSize(9.5).fillColor(form.companions.length ? INK : MUTED)
    .text(t(form.companions.length ? form.companions.map(companionLine).join("\n") : "Sem acompanhantes."), left, y, { width, lineGap: 2 });
  y = doc.y + 14;

  sectionTitle("Regras do hotel");
  doc.font("Helvetica").fontSize(9.5).fillColor(INK);
  for (const rule of form.rules) {
    ensureSpace(20);
    doc.text("•", left, y, { width: 10 });
    doc.text(t(rule), left + 12, y, { width: width - 12, align: "justify", lineGap: 1.5 });
    y = doc.y + 4;
  }
  y += 10;

  const paragraph = (title: string, text: string) => {
    doc.font("Helvetica").fontSize(10);
    ensureSpace(doc.heightOfString(t(text), { width, align: "justify", lineGap: 2.5 }) + 24);
    sectionTitle(title);
    doc.font("Helvetica").fontSize(10).fillColor(INK).text(t(text), left, y, { width, align: "justify", lineGap: 2.5 });
    y = doc.y + 14;
  };
  paragraph("Uso dos dados", form.consent);
  paragraph("Declaração", form.declaration);

  ensureSpace(100);
  const signer = holder.cpf ? `${holder.name} · CPF ${holder.cpf}` : holder.name;
  if (term.kind === "signed") {
    doc.image(term.signaturePng, left + 10, y, { fit: [240, 64] });
    y += 68;
    doc.moveTo(left, y).lineTo(left + 300, y).lineWidth(0.8).strokeColor(INK).stroke();
    doc.font("Helvetica").fontSize(9).fillColor(INK).text(t(signer), left, y + 5, { width: 320 });
    doc.fillColor(MUTED).text(t(`Assinado pelo celular do hóspede em ${fullDayTime(term.signedAt)}`), left, doc.y + 1, { width: 320 });
  } else if (term.kind === "declined") {
    doc.font("Helvetica-Bold").fontSize(10).fillColor(INK).text(t(`Não assinado: ${term.reason}`), left, y + 4, { width, align: "justify" });
    doc.font("Helvetica").fontSize(9).fillColor(MUTED).text(t(`Registrado pela recepção em ${fullDayTime(term.declinedAt)}`), left, doc.y + 2, { width });
  } else {
    y += 44;
    doc.moveTo(left, y).lineTo(left + 300, y).lineWidth(0.8).strokeColor(INK).stroke();
    doc.font("Helvetica").fontSize(9).fillColor(INK).text(t(signer), left, y + 5, { width: 320 });
    doc.fillColor(MUTED).text("Assinatura do hóspede", left, doc.y + 1, { width: 320 });
  }

  drawHotelFooter(doc);
  doc.end();
  return done;
}

export function checkInFormFileName(form: Pick<CheckInFormContent, "room" | "checkInDate">): string {
  const room = form.room.label.replace(/[^0-9A-Za-z]+/g, "-");
  return `ficha-quarto-${room}-${form.checkInDate.slice(0, 10)}.pdf`;
}
