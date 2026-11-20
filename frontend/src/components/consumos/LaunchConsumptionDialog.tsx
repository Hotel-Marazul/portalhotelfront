"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { Minus, Plus } from "lucide-react";
import apiClient from "../../services/api";
import { useCachedFetch } from "../../hooks/useCachedFetch";
import { apiErrorMessage } from "../../utils/api-error";
import { getIdempotencyAttempt, type IdempotencyAttempt } from "../../utils/idempotency";
import Button from "../ui/Button";
import Field from "../ui/Field";
import Select from "../ui/Select";
import { toast } from "../ui/Toast";
import { brl, clampQuantity, launchAmount, MAX_QUANTITY, type ConsumptionItem } from "./consumos-data";

interface LaunchConsumptionDialogProps {
  /** Reserva aberta para lançamento; null fecha. */
  target: { reservationId: string; guestName: string; roomLabel?: string } | null;
  onClose: () => void;
  onLaunched: () => void;
}

// Lançamento rápido do balcão: item, quantidade e salvar. Usado na reserva e no Hoje.
export default function LaunchConsumptionDialog({ target, onClose, onLaunched }: LaunchConsumptionDialogProps) {
  const items = useCachedFetch<ConsumptionItem[]>("/api/consumption-items", { cacheKey: "consumos:items", enabled: target !== null });
  const [itemId, setItemId] = useState("");
  const [quantity, setQuantity] = useState(1);
  const [error, setError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const attempt = useRef<IdempotencyAttempt | null>(null);

  useEffect(() => {
    if (target) {
      setItemId("");
      setQuantity(1);
      setError(undefined);
      attempt.current = null;
    }
  }, [target]);

  const item = items.data?.find((candidate) => candidate.id === itemId) ?? null;

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!target) return;
    if (!item) return setError("Escolha o item.");
    setBusy(true);
    const payload = { reservationId: target.reservationId, itemId: item.id, quantity };
    // Mesma tentativa, mesma chave: um duplo clique ou nova tentativa após erro de rede não lança duas vezes.
    attempt.current = getIdempotencyAttempt(attempt.current, payload);
    try {
      await apiClient.post(`/api/reservations/${target.reservationId}/consumptions`, {
        itemId: item.id, quantity, idempotencyKey: attempt.current.key,
      });
      toast.success(`${quantity} × ${item.name} lançado.`, { description: `${brl(launchAmount(item.unitPrice, quantity))} na conta de ${target.guestName}.` });
      onLaunched();
      onClose();
    } catch (requestError) {
      toast.error(apiErrorMessage(requestError, "Não foi possível lançar o consumo."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Dialog.Root open={target !== null} onOpenChange={(open) => { if (!open && !busy) onClose(); }}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-[1350] bg-overlay" />
        <Dialog.Content className="fixed top-1/2 left-1/2 z-[1350] flex w-[min(420px,calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2 flex-col gap-4 rounded-panel bg-surface p-6 text-fg shadow-sheet">
          <div className="flex flex-col gap-1">
            <Dialog.Title className="m-0 text-[17px] font-semibold">Lançar consumo</Dialog.Title>
            <Dialog.Description className="m-0 text-sm text-fg-2">
              {target ? <>{target.guestName}{target.roomLabel ? <> · {target.roomLabel}</> : null}</> : null}
            </Dialog.Description>
          </div>
          <form id="consumo-form" noValidate onSubmit={(event) => void handleSubmit(event)} className="flex flex-col gap-4">
            <Field label="Item" required error={error}>
              <Select value={itemId} onChange={(event) => { setItemId(event.target.value); setError(undefined); }}>
                <option value="" disabled>{items.loading && !items.data ? "Carregando…" : "Escolha…"}</option>
                {items.data?.map((option) => <option key={option.id} value={option.id}>{option.name} — {brl(option.unitPrice)}</option>)}
              </Select>
            </Field>
            <div className="flex items-end justify-between gap-4">
              <div className="flex flex-col gap-1.5">
                <span id="consumo-quantidade" className="text-xs font-medium text-fg-3">Quantidade</span>
                <div role="group" aria-labelledby="consumo-quantidade" className="flex items-center gap-2">
                  <Button type="button" size="sm" variant="outline" aria-label="Menos um" disabled={quantity <= 1} onClick={() => setQuantity((value) => clampQuantity(value - 1))}>
                    <Minus aria-hidden="true" />
                  </Button>
                  <output aria-live="polite" className="w-8 text-center font-mono text-lg">{quantity}</output>
                  <Button type="button" size="sm" variant="outline" aria-label="Mais um" disabled={quantity >= MAX_QUANTITY} onClick={() => setQuantity((value) => clampQuantity(value + 1))}>
                    <Plus aria-hidden="true" />
                  </Button>
                </div>
              </div>
              <div className="flex flex-col items-end gap-0.5">
                <span className="text-xs text-fg-3">Valor</span>
                <span className="font-mono text-lg font-medium">{item ? brl(launchAmount(item.unitPrice, quantity)) : "—"}</span>
              </div>
            </div>
          </form>
          <div className="flex justify-end gap-2">
            <Dialog.Close asChild>
              <Button variant="ghost" disabled={busy}>Voltar</Button>
            </Dialog.Close>
            <Button type="submit" form="consumo-form" variant="primary" disabled={busy}>{busy ? "Lançando…" : "Lançar"}</Button>
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
