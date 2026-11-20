"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Pencil } from "lucide-react";
import apiClient from "../../services/api";
import { useCachedFetch } from "../../hooks/useCachedFetch";
import { apiErrorMessage } from "../../utils/api-error";
import { inactiveDuplicateId } from "../../utils/deactivation";
import Button from "../ui/Button";
import Field from "../ui/Field";
import Input from "../ui/Input";
import Sheet from "../ui/Sheet";
import StatusChip from "../ui/StatusChip";
import { toast } from "../ui/Toast";
import { cx } from "../ui/cx";
import { brl, priceInput, validateItemForm, type ConsumptionItem } from "./consumos-data";

interface ConsumptionItemsSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

// Itens que a recepção lança na reserva. Só o Gerente e o Administrador abrem este painel.
export default function ConsumptionItemsSheet({ open, onOpenChange }: ConsumptionItemsSheetProps) {
  const items = useCachedFetch<ConsumptionItem[]>("/api/consumption-items?includeInactive=true", { cacheKey: "tarifas:consumption-items", enabled: open });
  const [editing, setEditing] = useState<ConsumptionItem | null>(null);
  const [name, setName] = useState("");
  const [price, setPrice] = useState("");
  const [errors, setErrors] = useState<{ name?: string; price?: string }>({});
  const [busy, setBusy] = useState(false);

  const reset = (item: ConsumptionItem | null) => {
    setEditing(item);
    setName(item?.name ?? "");
    setPrice(item ? priceInput(item.unitPrice) : "");
    setErrors({});
  };

  useEffect(() => { if (open) reset(null); }, [open]);

  async function setActive(item: ConsumptionItem, active: boolean) {
    setBusy(true);
    try {
      await apiClient.post(`/api/consumption-items/${item.id}/${active ? "reactivate" : "deactivate"}`);
      toast.success(active ? "Item reativado." : "Item desativado. Ele some do lançamento; o que já foi lançado continua.");
      items.refetch();
    } catch (error) {
      toast.error(apiErrorMessage(error, "Não foi possível concluir."));
    } finally {
      setBusy(false);
    }
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const result = validateItemForm(name, price);
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    setBusy(true);
    try {
      if (editing) {
        await apiClient.put(`/api/consumption-items/${editing.id}`, result.body);
        toast.success("Item atualizado. Lançamentos antigos mantêm o preço da época.");
      } else {
        await apiClient.post("/api/consumption-items", result.body);
        toast.success("Item cadastrado.");
      }
      reset(null);
      items.refetch();
    } catch (error) {
      const inactiveId = inactiveDuplicateId(error);
      const existing = inactiveId ? items.data?.find((item) => item.id === inactiveId) : undefined;
      if (existing) {
        setErrors({ name: "Já existe um item desativado com esse nome. Reative-o na lista." });
      } else {
        toast.error(apiErrorMessage(error, "Não foi possível salvar o item."));
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => { if (!busy) onOpenChange(next); }}
      title="Itens de consumo"
      description="O que a recepção lança na conta do hóspede. Mudar o preço vale para os próximos lançamentos."
    >
      <form noValidate onSubmit={(event) => void handleSubmit(event)} className="grid grid-cols-1 gap-x-3 gap-y-4 rounded-block border border-border-soft p-4 sm:grid-cols-[1fr_140px_auto] sm:items-start">
        <Field label={editing ? `Nome (editando)` : "Nome"} required error={errors.name}>
          <Input value={name} onChange={(event) => setName(event.target.value)} placeholder="Ex.: Água com gás 500 ml" autoComplete="off" />
        </Field>
        <Field label="Preço" required error={errors.price}>
          <Input value={price} onChange={(event) => setPrice(event.target.value)} inputMode="decimal" placeholder="Ex.: 6,00" className="font-mono" />
        </Field>
        <span className="flex gap-2 sm:pt-[22px]">
          {editing && <Button variant="ghost" disabled={busy} onClick={() => reset(null)}>Cancelar</Button>}
          <Button type="submit" variant="primary" disabled={busy}>{editing ? "Salvar" : "Cadastrar"}</Button>
        </span>
      </form>

      <ul className="m-0 mt-4 flex list-none flex-col p-0" aria-label="Itens cadastrados" aria-busy={items.loading}>
        {items.loading && !items.data && <li className="py-3 text-fg-3">Carregando…</li>}
        {items.error && !items.data && <li role="alert" className="py-3 text-danger">Não foi possível carregar os itens.</li>}
        {items.data?.map((item) => (
          <li key={item.id} className={cx("flex items-center gap-3 border-t border-rule py-2.5 first:border-t-0", !item.active && "text-fg-3")}>
            <span className="min-w-0 flex-1">
              <span className="font-medium">{item.name}</span>
              {!item.active && <StatusChip tone="done" className="ml-2">Desativado</StatusChip>}
            </span>
            <span className="font-mono text-[13px]">{brl(item.unitPrice)}</span>
            {item.active ? (
              <>
                <Button size="sm" variant="ghost" aria-label={`Editar ${item.name}`} disabled={busy} onClick={() => reset(item)}>
                  <Pencil aria-hidden="true" />
                </Button>
                <Button size="sm" variant="ghost" disabled={busy} aria-label={`Desativar ${item.name}`} onClick={() => void setActive(item, false)}>Desativar</Button>
              </>
            ) : (
              <Button size="sm" variant="outline" disabled={busy} aria-label={`Reativar ${item.name}`} onClick={() => void setActive(item, true)}>Reativar</Button>
            )}
          </li>
        ))}
      </ul>
    </Sheet>
  );
}
