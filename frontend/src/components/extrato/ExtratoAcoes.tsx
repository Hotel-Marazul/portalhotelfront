"use client";

import { useState } from "react";
import { FileDown } from "lucide-react";
import apiClient from "../../services/api";
import { apiErrorMessage } from "../../utils/api-error";
import Button from "../ui/Button";
import { toast } from "../ui/Toast";
import { canUseStatement, fileNameFromDisposition } from "./extrato-data";

interface ExtratoAcoesProps {
  reservationId: string;
  status: string;
}

// Ações do extrato da estadia na reserva aberta.
export default function ExtratoAcoes({ reservationId, status }: ExtratoAcoesProps) {
  const [downloading, setDownloading] = useState(false);
  const available = canUseStatement(status);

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

  return (
    <Button
      size="sm"
      disabled={!available || downloading}
      title={available ? "Extrato da estadia em PDF" : "Disponível depois do check-in"}
      onClick={() => void download()}
    >
      <FileDown aria-hidden="true" />
      <span className="max-[639px]:sr-only">{downloading ? "Gerando…" : "Baixar PDF"}</span>
    </Button>
  );
}
