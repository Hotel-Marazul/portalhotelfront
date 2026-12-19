"use client";

import { useCallback, useEffect, useState } from "react";
import { FileDown, PenLine, Send } from "lucide-react";
import apiClient from "../../services/api";
import { apiErrorMessage } from "../../utils/api-error";
import Button from "../ui/Button";
import { toast } from "../ui/Toast";
import PedirAssinaturaDialog from "./PedirAssinaturaDialog";
import {
  canUseStatement, deliveryMessage, fileNameFromDisposition, signatureLabel, type DeliveryResult, type SignatureState
} from "./extrato-data";

interface ExtratoAcoesProps {
  reservationId: string;
  status: string;
  /** Consumos ativos da reserva: sem eles não há termo para assinar. */
  consumptionsTotal: number;
}

// Ações do extrato da estadia na reserva aberta: baixar o PDF e pedir a assinatura do termo.
export default function ExtratoAcoes({ reservationId, status, consumptionsTotal }: ExtratoAcoesProps) {
  const [downloading, setDownloading] = useState(false);
  const [asking, setAsking] = useState(false);
  const [sending, setSending] = useState(false);
  const [signature, setSignature] = useState<SignatureState | null>(null);
  const available = canUseStatement(status);
  const canAsk = status === "EmAndamento" && consumptionsTotal > 0;

  const loadSignature = useCallback(() => {
    // Depende do status, não só de "available": o check-out muda o termo (ex.: "não assinou").
    if (consumptionsTotal <= 0 || !canUseStatement(status)) {
      setSignature(null);
      return;
    }
    apiClient.get<SignatureState>(`/api/reservations/${reservationId}/statement/signature`)
      .then((response) => setSignature(response.data))
      .catch(() => setSignature(null));
  }, [reservationId, consumptionsTotal, status]);

  useEffect(() => { loadSignature(); }, [loadSignature]);

  async function download() {
    setDownloading(true);
    try {
      const response = await apiClient.get<Blob>(`/api/reservations/${reservationId}/statement.pdf`, { responseType: "blob" });
      const url = URL.createObjectURL(response.data);
      const link = document.createElement("a");
      link.href = url;
      link.download = fileNameFromDisposition(response.headers["content-disposition"] as string | undefined);
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 10_000);
    } catch (error) {
      toast.error(apiErrorMessage(error, "Não foi possível gerar o extrato."));
    } finally {
      setDownloading(false);
    }
  }

  async function sendWhatsapp() {
    setSending(true);
    try {
      const response = await apiClient.post<DeliveryResult>(`/api/reservations/${reservationId}/statement/whatsapp`);
      const message = deliveryMessage(response.data, "extrato");
      if (message?.tone === "success") toast.success(message.text);
      else if (message) toast.error(message.text);
    } catch (error) {
      toast.error(apiErrorMessage(error, "Não foi possível enviar o extrato."));
    } finally {
      setSending(false);
    }
  }

  const label = signatureLabel(signature);

  return (
    <>
      <Button
        size="sm"
        disabled={!available || downloading}
        title={available ? "Extrato da estadia em PDF" : "Disponível depois do check-in"}
        onClick={() => void download()}
      >
        <FileDown aria-hidden="true" />
        <span className="max-[639px]:sr-only">{downloading ? "Gerando…" : "Baixar extrato"}</span>
      </Button>
      {available && (
        <Button size="sm" disabled={sending} onClick={() => void sendWhatsapp()} title="Manda o extrato em PDF para o WhatsApp do hóspede">
          <Send aria-hidden="true" />
          <span className="max-[639px]:sr-only">{sending ? "Enviando…" : "Enviar extrato"}</span>
        </Button>
      )}
      {canAsk && (
        <Button size="sm" onClick={() => setAsking(true)} title={label ?? "O hóspede assina o termo de consumos pelo celular"}>
          <PenLine aria-hidden="true" />
          <span className="max-[639px]:sr-only">{signature?.state === "signed" ? "Assinar termo de novo" : "Pedir assinatura do termo"}</span>
        </Button>
      )}
      {label && (
        <span className={signature?.state === "signed" ? "self-center text-xs text-accent" : "self-center text-xs text-fg-2"}>{label}</span>
      )}
      <PedirAssinaturaDialog
        reservationId={reservationId}
        open={asking}
        onClose={() => { setAsking(false); loadSignature(); }}
        onSigned={loadSignature}
      />
    </>
  );
}
