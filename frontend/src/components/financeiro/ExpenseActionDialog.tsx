"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { useEffect, useState, type FormEvent } from "react";
import apiClient from "../../services/api";
import { apiErrorMessage } from "../../utils/api-error";
import Button from "../ui/Button";
import Field from "../ui/Field";
import Input from "../ui/Input";
import { toast } from "../ui/Toast";
import { expensePayload, todayIso, type Expense } from "./expenses-data";
import { brl } from "./financeiro-data";

export type ExpenseAction = { kind: "pay" | "void"; expense: Expense };

interface ExpenseActionDialogProps {
  action: ExpenseAction | null;
  onClose: () => void;
  onDone: () => void;
}

// "Marcar como paga" pede a data; "Anular" pede o motivo, que fica no Histórico.
export default function ExpenseActionDialog({ action, onClose, onDone }: ExpenseActionDialogProps) {
  const [value, setValue] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const pay = action?.kind === "pay";

  useEffect(() => {
    if (action) {
      setValue(action.kind === "pay" ? todayIso() : "");
      setError(undefined);
    }
  }, [action]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!action) return;
    if (pay && !/^\d{4}-\d{2}-\d{2}$/.test(value)) return setError("Informe a data do pagamento.");
    if (!pay && value.trim().length < 3) return setError("Diga por que está anulando.");
    setBusy(true);
    try {
      if (pay) {
        await apiClient.patch(`/api/expenses/${action.expense.id}`, { ...expensePayload(action.expense), paidOn: value, version: action.expense.version });
        toast.success("Despesa marcada como paga.");
      } else {
        await apiClient.post(`/api/expenses/${action.expense.id}/void`, { reason: value.trim() });
        toast.success("Despesa anulada.");
      }
      onDone();
      onClose();
    } catch (requestError) {
      toast.error(apiErrorMessage(requestError, "Não foi possível concluir."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog.Root open={action !== null} onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[1350] bg-overlay" />
        <Dialog.Content className="fixed top-1/2 left-1/2 z-[1350] flex w-[min(440px,calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2 flex-col gap-4 rounded-panel bg-surface p-6 text-fg shadow-sheet">
          <div className="flex flex-col gap-1.5">
            <Dialog.Title className="m-0 text-[17px] font-semibold">{pay ? "Marcar como paga" : "Anular despesa"}</Dialog.Title>
            <Dialog.Description className="m-0 text-sm leading-relaxed text-fg-2">
              {action && <>{action.expense.supplier} · <span className="font-mono">{brl(action.expense.amount)}</span>. </>}
              {pay ? "Ela sai de a pagar e entra nas despesas pagas." : "Ela sai das somas e fica na lista como anulada. Não dá para desfazer."}
            </Dialog.Description>
          </div>
          <form id="despesa-acao" noValidate onSubmit={(event) => void handleSubmit(event)}>
            <Field label={pay ? "Pago em" : "Motivo"} required error={error}>
              {pay
                ? <Input type="date" value={value} onChange={(event) => setValue(event.target.value)} className="font-mono" />
                : <Input value={value} onChange={(event) => setValue(event.target.value)} placeholder="Ex.: lançada em duplicidade" autoComplete="off" />}
            </Field>
          </form>
          <div className="flex justify-end gap-2">
            <Dialog.Close asChild>
              <Button variant="ghost" disabled={busy}>Voltar</Button>
            </Dialog.Close>
            <Button type="submit" form="despesa-acao" variant={pay ? "primary" : "danger"} disabled={busy}>
              {busy ? "Aguarde…" : pay ? "Marcar como paga" : "Anular"}
            </Button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
