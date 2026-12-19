"use client";

import { useEffect, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { Check, Copy, Send } from "lucide-react";
import { QRCodeSVG } from "qrcode.react";
import apiClient from "../../services/api";
import { apiErrorMessage } from "../../utils/api-error";
import Button from "../ui/Button";
import { toast } from "../ui/Toast";
import { deliveryMessage, type DeliveryResult, type SignatureState } from "./extrato-data";

/** Textos e rotas de cada documento assinado pelo celular do hóspede. */
const DOCUMENTS = {
  statement: {
    path: "statement",
    title: "Assinatura do termo de consumos",
    description: "O hóspede aponta a câmera do celular para o QR code, confere os consumos e assina com o dedo.",
    hint: "O link vale por 24 horas e só uma vez. Se um consumo for lançado ou cancelado, peça a assinatura de novo.",
    signed: "O termo entra no extrato e o check-out pode ser concluído."
  },
  check_in_form: {
    path: "check-in-form",
    title: "Assinatura da ficha de entrada",
    description: "O titular aponta a câmera do celular para o QR code, confere os dados e as regras e assina com o dedo.",
    hint: "O link vale por 24 horas e só uma vez. Se um dado da ficha for corrigido, peça a assinatura de novo.",
    signed: "A ficha assinada vai para o WhatsApp do titular e fica para baixar na reserva."
  }
} as const;

export type SignatureDocument = keyof typeof DOCUMENTS;

interface PedirAssinaturaDialogProps {
  reservationId: string;
  /** Termo de consumos (check-out) ou ficha de entrada (check-in). */
  kind?: SignatureDocument;
  open: boolean;
  onClose: () => void;
  /** Avisado quando o hóspede assina (a tela atualiza o termo e o saldo). */
  onSigned: () => void;
}

interface SignatureRequest {
  url: string;
  expiresAt: string;
  whatsapp?: DeliveryResult;
}

// Gera o link de assinatura, mostra o QR code e acompanha até o hóspede assinar.
export default function PedirAssinaturaDialog({ reservationId, kind = "statement", open, onClose, onSigned }: PedirAssinaturaDialogProps) {
  const texts = DOCUMENTS[kind];
  const [request, setRequest] = useState<SignatureRequest | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [signed, setSigned] = useState(false);
  const [resending, setResending] = useState(false);

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    setRequest(null);
    setError(null);
    setSigned(false);
    apiClient.post<SignatureRequest>(`/api/reservations/${reservationId}/${texts.path}/signature-requests`)
      .then((response) => { if (!cancelled) setRequest(response.data); })
      .catch((reason) => { if (!cancelled) setError(apiErrorMessage(reason, "Não foi possível gerar o link.")); });
    return () => { cancelled = true; };
  }, [open, reservationId, texts.path]);

  // Enquanto o diálogo está aberto, confere a cada 3 s se o hóspede já assinou.
  useEffect(() => {
    if (!open || !request || signed) return;
    const timer = setInterval(() => {
      apiClient.get<SignatureState>(`/api/reservations/${reservationId}/${texts.path}/signature`)
        .then((response) => {
          if (response.data.state === "signed") {
            setSigned(true);
            onSigned();
          }
        })
        .catch(() => undefined);
    }, 3000);
    return () => clearInterval(timer);
  }, [open, request, signed, reservationId, onSigned, texts.path]);

  // Reenvia o mesmo link (o pendente) para o WhatsApp do cadastro.
  async function resend() {
    if (!request) return;
    setResending(true);
    try {
      const response = await apiClient.post<DeliveryResult>(`/api/reservations/${reservationId}/${texts.path}/signature-link/whatsapp`, { url: request.url });
      const message = deliveryMessage(response.data, "link");
      if (message?.tone === "success") toast.success(message.text);
      else if (message) toast.error(message.text);
    } catch (reason) {
      toast.error(apiErrorMessage(reason, "Não foi possível reenviar o link."));
    } finally {
      setResending(false);
    }
  }

  async function copy() {
    if (!request) return;
    try {
      await navigator.clipboard.writeText(request.url);
      toast.success("Link copiado.");
    } catch {
      toast.error("Não foi possível copiar o link.");
    }
  }

  return (
    <Dialog.Root open={open} onOpenChange={(next) => { if (!next) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[1350] bg-overlay" />
        <Dialog.Content className="fixed top-1/2 left-1/2 z-[1350] flex w-[min(420px,calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2 flex-col gap-4 rounded-panel bg-surface p-6 text-fg shadow-sheet">
          <div className="flex flex-col gap-1">
            <Dialog.Title className="m-0 text-[17px] font-semibold">{texts.title}</Dialog.Title>
            <Dialog.Description className="m-0 text-sm text-fg-2">
              {texts.description}
            </Dialog.Description>
          </div>

          {error && <p role="alert" className="m-0 text-[13px] text-danger">{error}</p>}
          {!error && !request && <p role="status" className="m-0 text-sm text-fg-2">Gerando o link…</p>}

          {request && !signed && (
            <div className="flex flex-col items-center gap-3">
              <div className="rounded-block bg-white p-3">
                <QRCodeSVG value={request.url} size={196} marginSize={0} aria-label="QR code do link de assinatura" />
              </div>
              <p role="status" aria-live="polite" className="m-0 text-sm text-fg-2">Aguardando a assinatura…</p>
              {request.whatsapp && request.whatsapp.status === "sent" && (
                <p className="m-0 text-center text-xs text-accent">{deliveryMessage(request.whatsapp, "link")?.text}</p>
              )}
              {request.whatsapp && request.whatsapp.status !== "sent" && (
                <p className="m-0 text-center text-xs text-fg-2">{deliveryMessage(request.whatsapp, "link")?.text} Use o QR code.</p>
              )}
              <div className="flex flex-wrap justify-center gap-2">
                <Button size="sm" variant="outline" disabled={resending} onClick={() => void resend()}>
                  <Send aria-hidden="true" />{resending ? "Enviando…" : "Reenviar link pelo WhatsApp"}
                </Button>
                <Button size="sm" variant="outline" onClick={() => void copy()}>
                  <Copy aria-hidden="true" />Copiar link
                </Button>
              </div>
              <p className="m-0 text-center text-xs text-fg-3">
                {texts.hint}
              </p>
            </div>
          )}

          {signed && (
            <div role="status" className="flex flex-col items-center gap-2 py-4 text-center">
              <span className="grid size-12 place-items-center rounded-full bg-accent-50 text-accent">
                <Check aria-hidden="true" />
              </span>
              <p className="m-0 font-semibold">Assinado</p>
              <p className="m-0 text-sm text-fg-2">{texts.signed}</p>
            </div>
          )}

          <div className="flex justify-end">
            <Dialog.Close asChild>
              <Button variant={signed ? "primary" : "ghost"}>{signed ? "Concluir" : "Fechar"}</Button>
            </Dialog.Close>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
