"use client";

import { useState } from "react";
import { Plus, Undo2 } from "lucide-react";
import * as Dialog from "@radix-ui/react-dialog";
import apiClient from "../../services/api";
import { useCachedFetch } from "../../hooks/useCachedFetch";
import { apiErrorMessage } from "../../utils/api-error";
import Button from "../ui/Button";
import Field from "../ui/Field";
import Input from "../ui/Input";
import { toast } from "../ui/Toast";
import { cx } from "../ui/cx";
import LaunchConsumptionDialog from "./LaunchConsumptionDialog";
import { brl, canLaunchConsumption, type ConsumptionLaunch, type ConsumptionList } from "./consumos-data";

interface ReservaConsumosProps {
  reservationId: string;
  status: string;
  guestName: string;
  /** Recarrega a reserva (saldo) depois de lançar ou cancelar. */
  onChanged: () => void;
}

const when = (iso: string) => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

// Aba Consumos da reserva: lista, total, lançar e cancelar com motivo.
export default function ReservaConsumos({ reservationId, status, guestName, onChanged }: ReservaConsumosProps) {
  const url = `/api/reservations/${reservationId}/consumptions`;
  const list = useCachedFetch<ConsumptionList>(url, { cacheKey: `reserva:${url}` });
  const [launching, setLaunching] = useState(false);
  const [cancelling, setCancelling] = useState<ConsumptionLaunch | null>(null);
  const [reason, setReason] = useState("");
  const [reasonError, setReasonError] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const allowed = canLaunchConsumption(status);

  const changed = () => { list.refetch(); onChanged(); };

  async function confirmCancel() {
    if (!cancelling) return;
    if (reason.trim().length < 3) return setReasonError("Diga por que está cancelando.");
    setBusy(true);
    try {
      await apiClient.post(`${url}/${cancelling.id}/cancel`, { reason: reason.trim() });
      toast.success("Lançamento cancelado.");
      setCancelling(null);
      changed();
    } catch (error) {
      toast.error(apiErrorMessage(error, "Não foi possível cancelar."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label="Consumos" className="flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3">
        <p className="m-0 text-fg-2">
          Total <span className="font-mono font-medium text-fg">{brl(list.data?.total ?? 0)}</span>
        </p>
        <Button variant="primary" size="sm" disabled={!allowed} onClick={() => setLaunching(true)}>
          <Plus aria-hidden="true" />Lançar consumo
        </Button>
      </div>
      {!allowed && <p className="m-0 text-[13px] text-fg-3">Consumo só pode ser lançado depois do check-in.</p>}

      {list.error && !list.data && (
        <div role="alert" className="flex items-center gap-3 rounded-block bg-danger-bg px-4 py-3 text-[13px] text-danger">
          Não foi possível carregar os consumos.
          <Button size="sm" variant="outline" onClick={list.refetch}>Tentar de novo</Button>
        </div>
      )}
      {list.data && list.data.items.length === 0 && <p className="m-0 text-fg-3">Nenhum consumo lançado.</p>}
      {list.data && list.data.items.length > 0 && (
        <ul className="m-0 flex list-none flex-col p-0" aria-label="Consumos lançados">
          {list.data.items.map((launch) => {
            const cancelled = launch.cancelledAt !== null;
            return (
              <li key={launch.id} className={cx("flex items-start gap-3 border-t border-rule py-2.5 first:border-t-0", cancelled && "text-fg-3")}>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className={cx("font-medium", cancelled && "line-through")}>
                    <span className="font-mono">{launch.quantity}</span> × {launch.itemName}
                  </span>
                  <span className="text-xs text-fg-3">
                    {when(launch.createdAt)}{launch.createdBy ? ` · ${launch.createdBy}` : ""} · {brl(launch.unitPrice)} cada
                  </span>
                  {cancelled && (
                    <span className="text-xs text-fg-3">Cancelado{launch.cancelledBy ? ` por ${launch.cancelledBy}` : ""}: {launch.cancelReason}</span>
                  )}
                </span>
                <span className={cx("font-mono text-[13px]", cancelled && "line-through")}>{brl(launch.amount)}</span>
                {!cancelled && (
                  <Button size="sm" variant="ghost" aria-label={`Cancelar ${launch.quantity} × ${launch.itemName}`} onClick={() => { setCancelling(launch); setReason(""); setReasonError(undefined); }}>
                    <Undo2 aria-hidden="true" />
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
      )}

      <LaunchConsumptionDialog
        target={launching ? { reservationId, guestName } : null}
        onClose={() => setLaunching(false)}
        onLaunched={changed}
      />

      <Dialog.Root open={cancelling !== null} onOpenChange={(open) => { if (!open && !busy) setCancelling(null); }}>
        <Dialog.Portal>
          <Dialog.Overlay className="fixed inset-0 z-[1350] bg-overlay" />
          <Dialog.Content className="fixed top-1/2 left-1/2 z-[1350] flex w-[min(420px,calc(100vw-32px))] -translate-x-1/2 -translate-y-1/2 flex-col gap-4 rounded-panel bg-surface p-6 text-fg shadow-sheet">
            <div className="flex flex-col gap-1">
              <Dialog.Title className="m-0 text-[17px] font-semibold">Cancelar lançamento</Dialog.Title>
              <Dialog.Description className="m-0 text-sm text-fg-2">
                {cancelling ? <>{cancelling.quantity} × {cancelling.itemName} · <span className="font-mono">{brl(cancelling.amount)}</span>. Sai da conta e fica no histórico.</> : null}
              </Dialog.Description>
            </div>
            <form id="cancelar-consumo" noValidate onSubmit={(event) => { event.preventDefault(); void confirmCancel(); }}>
              <Field label="Motivo" required error={reasonError}>
                <Input value={reason} onChange={(event) => setReason(event.target.value)} placeholder="Ex.: lançado no quarto errado" autoComplete="off" />
              </Field>
            </form>
            <div className="flex justify-end gap-2">
              <Dialog.Close asChild><Button variant="ghost" disabled={busy}>Voltar</Button></Dialog.Close>
              <Button type="submit" form="cancelar-consumo" variant="danger" disabled={busy}>{busy ? "Aguarde…" : "Cancelar lançamento"}</Button>
            </div>
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </section>
  );
}
