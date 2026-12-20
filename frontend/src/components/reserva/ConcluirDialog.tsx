"use client";

import ConfirmDialog from "../ui/ConfirmDialog";
import type { ConclusionPrompt } from "./reserva-data";

interface Props {
  prompt: ConclusionPrompt | null;
  busy?: boolean;
  onCancel: () => void;
  onConfirm: () => void;
}

// Confirmação de "Concluir hospedagem", na reserva e no painel Hoje: saída antecipada e saldo na mesma janela.
export default function ConcluirDialog({ prompt, busy = false, onCancel, onConfirm }: Props) {
  return (
    <ConfirmDialog
      open={prompt !== null}
      onOpenChange={(next) => { if (!next) onCancel(); }}
      title={prompt?.title ?? ""}
      description={prompt ? (
        <>
          {prompt.earlyCheckout && <strong className="mb-1.5 block font-semibold text-warn-fg">{prompt.earlyCheckout}</strong>}
          {prompt.balance && <span className="mb-1.5 block text-fg">{prompt.balance}</span>}
          {prompt.description}
        </>
      ) : ""}
      confirmLabel="Concluir hospedagem"
      busy={busy}
      onConfirm={onConfirm}
    />
  );
}
