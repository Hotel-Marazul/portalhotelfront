"use client";

import { useCallback, useEffect, useState } from "react";
import { ClipboardSignature, FileDown, Send } from "lucide-react";
import apiClient from "../../services/api";
import { apiErrorMessage } from "../../utils/api-error";
import DocumentoLinha, { DocumentoAcao } from "../reserva/DocumentoLinha";
import { toast } from "../ui/Toast";
import PedirAssinaturaDialog from "../extrato/PedirAssinaturaDialog";
import { deliveryMessage, fileNameFromDisposition, type DeliveryResult } from "../extrato/extrato-data";
import { canAskCheckInForm, canUseCheckInForm, checkInFormStatus, type CheckInFormState } from "./ficha-data";

interface FichaAcoesProps {
  reservationId: string;
  status: string;
  checkInDate: string;
  checkOutDate: string;
}

// Ficha de entrada na reserva aberta: pedir a assinatura do titular (no dia da entrada ou já hospedado) e baixar o PDF.
export default function FichaAcoes({ reservationId, status, checkInDate, checkOutDate }: FichaAcoesProps) {
  const [downloading, setDownloading] = useState(false);
  const [asking, setAsking] = useState(false);
  const [sending, setSending] = useState(false);
  const [form, setForm] = useState<CheckInFormState | null>(null);
  const available = canUseCheckInForm(status, checkInDate, checkOutDate);

  const loadForm = useCallback(() => {
    if (!canUseCheckInForm(status, checkInDate, checkOutDate)) {
      setForm(null);
      return;
    }
    apiClient.get<CheckInFormState>(`/api/reservations/${reservationId}/check-in-form/signature`)
      .then((response) => setForm(response.data))
      .catch(() => setForm(null));
  }, [reservationId, status, checkInDate, checkOutDate]);

  useEffect(() => { loadForm(); }, [loadForm]);

  async function download() {
    setDownloading(true);
    try {
      const response = await apiClient.get<Blob>(`/api/reservations/${reservationId}/check-in-form.pdf`, { responseType: "blob" });
      const url = URL.createObjectURL(response.data);
      const link = document.createElement("a");
      link.href = url;
      link.download = fileNameFromDisposition(response.headers["content-disposition"] as string | undefined, "ficha.pdf");
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (error) {
      toast.error(apiErrorMessage(error, "Não foi possível gerar a ficha."));
    } finally {
      setDownloading(false);
    }
  }

  async function sendWhatsapp() {
    setSending(true);
    try {
      const response = await apiClient.post<DeliveryResult>(`/api/reservations/${reservationId}/check-in-form/whatsapp`);
      const message = deliveryMessage(response.data, "ficha");
      if (message?.tone === "success") toast.success(message.text);
      else if (message) toast.error(message.text);
    } catch (error) {
      toast.error(apiErrorMessage(error, "Não foi possível enviar a ficha."));
    } finally {
      setSending(false);
    }
  }

  if (!available) return null;
  const canAsk = canAskCheckInForm(status, checkInDate, checkOutDate, form);
  const situation = checkInFormStatus(form, status);

  return (
    <DocumentoLinha name="Ficha de entrada" status={situation}>
      {canAsk && (
        <DocumentoAcao
          highlight={situation?.tone === "pending"}
          onClick={() => setAsking(true)}
          title="O titular confere os dados e assina a ficha pelo celular"
        >
          <ClipboardSignature aria-hidden="true" />
          {form?.state === "signed" ? "Assinar de novo" : "Pedir assinatura"}
        </DocumentoAcao>
      )}
      <DocumentoAcao disabled={downloading} title="Ficha de entrada em PDF" onClick={() => void download()}>
        <FileDown aria-hidden="true" />
        {downloading ? "Gerando…" : "Baixar"}
      </DocumentoAcao>
      {(form?.state === "signed" || form?.state === "declined" || status !== "Confirmada") && (
        <DocumentoAcao disabled={sending} onClick={() => void sendWhatsapp()} title="Manda a ficha em PDF para o WhatsApp do titular">
          <Send aria-hidden="true" />
          {sending ? "Enviando…" : "Enviar"}
        </DocumentoAcao>
      )}
      <PedirAssinaturaDialog
        reservationId={reservationId}
        kind="check_in_form"
        open={asking}
        onClose={() => { setAsking(false); loadForm(); }}
        onSigned={loadForm}
      />
    </DocumentoLinha>
  );
}
