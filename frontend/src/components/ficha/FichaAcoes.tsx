"use client";

import { useCallback, useEffect, useState } from "react";
import { ClipboardSignature, FileDown, Send } from "lucide-react";
import apiClient from "../../services/api";
import { apiErrorMessage } from "../../utils/api-error";
import Button from "../ui/Button";
import { toast } from "../ui/Toast";
import PedirAssinaturaDialog from "../extrato/PedirAssinaturaDialog";
import { deliveryMessage, fileNameFromDisposition, type DeliveryResult } from "../extrato/extrato-data";
import { canAskCheckInForm, canUseCheckInForm, checkInFormLabel, type CheckInFormState } from "./ficha-data";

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
  // Depois do check-in, o que vale é o registro do balcão: "Dados mudaram" não se aplica mais.
  const label = status === "Confirmada" ? checkInFormLabel(form) : checkInFormLabel(form?.state === "stale" ? null : form);

  return (
    <>
      <Button size="sm" disabled={downloading} title="Ficha de entrada em PDF" onClick={() => void download()}>
        <FileDown aria-hidden="true" />
        <span className="max-[639px]:sr-only">{downloading ? "Gerando…" : "Baixar ficha"}</span>
      </Button>
      {(form?.state === "signed" || form?.state === "declined" || status !== "Confirmada") && (
        <Button size="sm" disabled={sending} onClick={() => void sendWhatsapp()} title="Manda a ficha em PDF para o WhatsApp do titular">
          <Send aria-hidden="true" />
          <span className="max-[639px]:sr-only">{sending ? "Enviando…" : "Enviar ficha"}</span>
        </Button>
      )}
      {canAsk && (
        <Button size="sm" onClick={() => setAsking(true)} title={label ?? "O titular confere os dados e assina a ficha pelo celular"}>
          <ClipboardSignature aria-hidden="true" />
          <span className="max-[639px]:sr-only">{form?.state === "signed" ? "Assinar ficha de novo" : "Pedir assinatura da ficha"}</span>
        </Button>
      )}
      {label && (
        <span className={form?.state === "signed" ? "self-center text-xs text-accent" : "self-center text-xs text-fg-2"}>{label}</span>
      )}
      <PedirAssinaturaDialog
        reservationId={reservationId}
        kind="check_in_form"
        open={asking}
        onClose={() => { setAsking(false); loadForm(); }}
        onSigned={loadForm}
      />
    </>
  );
}
