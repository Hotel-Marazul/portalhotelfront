"use client";

import { useEffect, useState } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { PenLine } from "lucide-react";
import Button from "../ui/Button";
import Field from "../ui/Field";
import Textarea from "../ui/Textarea";
import { brl } from "../consumos/consumos-data";
import PedirAssinaturaDialog, { type SignatureDocument } from "./PedirAssinaturaDialog";
import { validWaiverReason } from "./extrato-data";

/** Textos de cada etapa: termo de consumos no check-out, ficha de entrada no check-in. */
const STEPS = {
  statement: {
    title: "Termo de consumos",
    lead: "Antes de concluir, o termo precisa ser conferido e assinado pelo celular.",
    waiverLabel: "Hóspede não assinou",
    waiverHint: "Fica no histórico da reserva e no extrato.",
    placeholder: "Ex.: saiu antes da recepção abrir",
    proceed: "Concluir sem assinatura",
    busy: "Concluindo…"
  },
  check_in_form: {
    title: "Ficha de entrada",
    lead: "Antes do check-in, o titular confere os dados e as regras e assina a ficha pelo celular.",
    waiverLabel: "Titular não assinou",
    waiverHint: "Fica no histórico da reserva e na ficha.",
    placeholder: "Ex.: preferiu não assinar",
    proceed: "Fazer check-in sem assinatura",
    busy: "Fazendo check-in…"
  }
} as const;

interface TermoCheckoutDialogProps {
  /** Reserva no check-out (ou no check-in, com a ficha); null fecha o diálogo. */
  target: { reservationId: string; guestName: string; consumptionsTotal: number | null } | null;
  kind?: SignatureDocument;
  busy?: boolean;
  onClose: () => void;
  /** Hóspede assinou: segue o check-out (saldo e conclusão). */
  onSigned: () => void;
  /** Hóspede não assinou: segue o check-out com o motivo. */
  onWaive: (reason: string) => void;
}

// Check-out com consumo: o hóspede assina o termo pelo celular ou a recepção registra por que não assinou.
export default function TermoCheckoutDialog({ target, kind = "statement", busy, onClose, onSigned, onWaive }: TermoCheckoutDialogProps) {
  const texts = STEPS[kind];
  const [asking, setAsking] = useState(false);
  const [signed, setSigned] = useState(false);
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState<string | undefined>();

  useEffect(() => {
    setAsking(false);
    setSigned(false);
    setReason("");
    setReasonError(undefined);
  }, [target?.reservationId]);

  function waive() {
    if (!validWaiverReason(reason)) {
      setReasonError("Escreva o motivo (de 3 a 300 caracteres).");
      return;
    }
    onWaive(reason.trim());
  }

  return (
    <>
      <Dialog.Root open={target !== null && !asking} onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-[1350] bg-overlay" />
          <Dialog.Content className="fixed top-1/2 left-1/2 z-[1350] flex w-[min(440px,calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2 flex-col gap-4 rounded-panel bg-surface p-6 text-fg shadow-sheet">
            <div className="flex flex-col gap-1">
              <Dialog.Title className="m-0 text-[17px] font-semibold">{texts.title}</Dialog.Title>
              <Dialog.Description className="m-0 text-sm text-fg-2">
                {kind === "statement" ? (
                  <>
                    {target?.guestName ?? "O hóspede"} tem
                    {target?.consumptionsTotal ? <> <span className="font-mono">{brl(target.consumptionsTotal)}</span></> : ""} em consumos.{" "}
                  </>
                ) : <>{target?.guestName ?? "Titular"}. </>}
                {texts.lead}
              </Dialog.Description>
            </div>

            <Button variant="primary" onClick={() => setAsking(true)} disabled={busy}>
              <PenLine aria-hidden="true" />Pedir assinatura
            </Button>

            <div className="flex flex-col gap-2 border-t border-rule pt-4">
              <Field label={texts.waiverLabel} hint={texts.waiverHint} error={reasonError}>
                <Textarea
                  value={reason}
                  maxLength={300}
                  placeholder={texts.placeholder}
                  onChange={(event) => { setReason(event.target.value); setReasonError(undefined); }}
                />
              </Field>
              <div className="flex justify-end gap-2">
                <Dialog.Close asChild>
                  <Button variant="ghost" disabled={busy}>Voltar</Button>
                </Dialog.Close>
                <Button onClick={waive} disabled={busy}>{busy ? texts.busy : texts.proceed}</Button>
              </div>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>

      {target && (
        <PedirAssinaturaDialog
          reservationId={target.reservationId}
          kind={kind}
          open={asking}
          onSigned={() => setSigned(true)}
          onClose={() => {
            setAsking(false);
            if (signed) onSigned();
          }}
        />
      )}
    </>
  );
}
