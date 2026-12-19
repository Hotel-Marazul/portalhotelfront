"use client";

import { useCallback, useEffect, useState } from "react";
import { FileDown, PenLine } from "lucide-react";
import apiClient from "../../services/api";
import { apiErrorMessage } from "../../utils/api-error";
import Button from "../ui/Button";
import { toast } from "../ui/Toast";
import PedirAssinaturaDialog from "./PedirAssinaturaDialog";
import { canUseStatement, fileNameFromDisposition, signatureLabel, type SignatureState } from "./extrato-data";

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
  const [signature, setSignature] = useState<SignatureState | null>(null);
  const available = canUseStatement(status);
  const canAsk = status === "EmAndamento" && consumptionsTotal > 0;

  const loadSignature = useCallback(() => {
    if (consumptionsTotal <= 0 || !available) {
      setSignature(null);
      return;
    }
    apiClient.get<SignatureState>(`/api/reservations/${reservationId}/statement/signature`)
      .then((response) => setSignature(response.data))
      .catch(() => setSignature(null));
  }, [reservationId, consumptionsTotal, available]);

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
        <span className="max-[639px]:sr-only">{downloading ? "Gerando…" : "Baixar PDF"}</span>
      </Button>
      {canAsk && (
        <Button size="sm" onClick={() => setAsking(true)} title={label ?? "O hóspede assina o termo de consumos pelo celular"}>
          <PenLine aria-hidden="true" />
          <span className="max-[639px]:sr-only">{signature?.state === "signed" ? "Assinar de novo" : "Pedir assinatura"}</span>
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
