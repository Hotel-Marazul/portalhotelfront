"use client";

import { useCallback, useEffect, useState } from "react";
import { FileDown, PenLine, Send } from "lucide-react";
import apiClient from "../../services/api";
import { apiErrorMessage } from "../../utils/api-error";
import DocumentoLinha, { DocumentoAcao } from "../reserva/DocumentoLinha";
import { toast } from "../ui/Toast";
import PedirAssinaturaDialog from "./PedirAssinaturaDialog";
import {
  canUseStatement, deliveryMessage, fileNameFromDisposition, termStatus, type DeliveryResult, type SignatureState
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

  if (!available) return null;
  const situation = termStatus(signature, consumptionsTotal);

  return (
    <DocumentoLinha name="Extrato e termo" status={situation}>
      {canAsk && (
        <DocumentoAcao
          highlight={situation?.tone === "pending"}
          onClick={() => setAsking(true)}
          title="O hóspede confere os consumos e assina o termo pelo celular"
        >
          <PenLine aria-hidden="true" />
          {signature?.state === "signed" ? "Assinar de novo" : "Pedir assinatura"}
        </DocumentoAcao>
      )}
      <DocumentoAcao disabled={downloading} title="Extrato da estadia em PDF" onClick={() => void download()}>
        <FileDown aria-hidden="true" />
        {downloading ? "Gerando…" : "Baixar"}
      </DocumentoAcao>
      <DocumentoAcao disabled={sending} onClick={() => void sendWhatsapp()} title="Manda o extrato em PDF para o WhatsApp do hóspede">
        <Send aria-hidden="true" />
        {sending ? "Enviando…" : "Enviar"}
      </DocumentoAcao>
      <PedirAssinaturaDialog
        reservationId={reservationId}
        open={asking}
        onClose={() => { setAsking(false); loadSignature(); }}
        onSigned={loadSignature}
      />
    </DocumentoLinha>
  );
}
