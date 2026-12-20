"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { useEffect, useState, type ReactNode } from "react";
import Button from "../ui/Button";
import Field from "../ui/Field";
import Textarea from "../ui/Textarea";
import { validEditReason } from "./reserva-data";

interface Props {
  open: boolean;
  /** O que vai mudar (ex.: "Clara: 104 → 105"). */
  description: ReactNode;
  confirmLabel: string;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: (reason: string) => void;
}

// Reserva concluída: toda alteração leva o motivo, que fica no histórico da reserva.
export default function MotivoConcluidaDialog({ open, description, confirmLabel, busy = false, onCancel, onConfirm }: Props) {
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | undefined>();

  useEffect(() => {
    if (open) { setReason(""); setError(undefined); }
  }, [open]);

  const confirm = () => {
    if (!validEditReason(reason)) {
      setError("Escreva o motivo com pelo menos 3 letras.");
      return;
    }
    onConfirm(reason.trim());
  };

  return (
    <Dialog.Root open={open} onOpenChange={(next) => { if (!next && !busy) onCancel(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[1350] bg-overlay" />
        <Dialog.Content className="fixed top-1/2 left-1/2 z-[1350] flex w-[min(440px,calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2 flex-col gap-4 rounded-panel bg-surface p-6 text-fg shadow-sheet">
          <div className="flex flex-col gap-1.5">
            <Dialog.Title className="m-0 text-[17px] font-semibold">Alterar uma reserva já concluída?</Dialog.Title>
            <Dialog.Description className="m-0 text-sm leading-relaxed text-fg-2">
              {description} A reserva continua concluída e nenhuma mensagem vai para o hóspede.
            </Dialog.Description>
          </div>
          <Field label="Por que está alterando uma reserva já concluída?" hint="Fica no histórico da reserva." error={error}>
            <Textarea
              value={reason}
              maxLength={500}
              autoFocus
              placeholder="Ex.: hóspede ficou no 104, a reserva foi criada no 128."
              onChange={(event) => { setReason(event.target.value); setError(undefined); }}
            />
          </Field>
          <div className="flex justify-end gap-2">
            <Dialog.Close asChild>
              <Button variant="ghost" disabled={busy}>Voltar</Button>
            </Dialog.Close>
            <Button variant="primary" onClick={confirm} disabled={busy}>{busy ? "Aguarde…" : confirmLabel}</Button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
