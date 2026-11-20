"use client";

import { useEffect, useState, type FormEvent } from "react";
import apiClient from "../../services/api";
import { apiErrorMessage } from "../../utils/api-error";
import Button from "../ui/Button";
import Field from "../ui/Field";
import Input from "../ui/Input";
import Select from "../ui/Select";
import Sheet from "../ui/Sheet";
import { toast } from "../ui/Toast";
import {
  EXPENSE_CATEGORY_LABELS, expenseForm, validateExpenseForm,
  type Expense, type ExpenseCategory, type ExpenseFormErrors, type ExpenseFormState,
} from "./expenses-data";
import type { Season } from "./financeiro-data";

interface ExpenseSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** null lança uma despesa nova. */
  expense: Expense | null;
  seasons: Season[];
  /** Temporada que vem preenchida numa despesa nova. */
  seasonId: string;
  onSaved: () => void;
}

// Lançar e editar despesa. A leitura da foto pela IA vai preencher este mesmo formulário.
export default function ExpenseSheet({ open, onOpenChange, expense, seasons, seasonId, onSaved }: ExpenseSheetProps) {
  const [form, setForm] = useState<ExpenseFormState>(() => expenseForm(expense, seasonId));
  const [errors, setErrors] = useState<ExpenseFormErrors>({});
  const [saving, setSaving] = useState(false);
  const editing = expense !== null;

  useEffect(() => {
    if (open) {
      setForm(expenseForm(expense, seasonId));
      setErrors({});
    }
  }, [open, expense, seasonId]);

  const set = (field: keyof ExpenseFormState) => (event: { target: { value: string } }) =>
    setForm((prev) => ({ ...prev, [field]: event.target.value }));

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const result = validateExpenseForm(form);
    if (!result.ok) {
      setErrors(result.errors);
      return;
    }
    setErrors({});
    setSaving(true);
    try {
      if (editing) {
        await apiClient.patch(`/api/expenses/${expense.id}`, { ...result.body, version: expense.version });
        toast.success("Despesa atualizada.");
      } else {
        await apiClient.post("/api/expenses", result.body);
        toast.success("Despesa lançada.");
      }
      onSaved();
      onOpenChange(false);
    } catch (error) {
      toast.error(apiErrorMessage(error, editing ? "Não foi possível salvar a despesa." : "Não foi possível lançar a despesa."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => { if (!saving) onOpenChange(next); }}
      title={editing ? expense.supplier : "Nova despesa"}
      description={editing ? "As mudanças ficam no Histórico, com o antes e o depois." : "Digite os dados do boleto ou da nota."}
      footer={
        <>
          <Button variant="ghost" disabled={saving} onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button variant="primary" type="submit" form="despesa-form" disabled={saving}>
            {saving ? "Salvando…" : editing ? "Salvar" : "Lançar despesa"}
          </Button>
        </>
      }
    >
      <form id="despesa-form" noValidate onSubmit={(event) => void handleSubmit(event)} className="grid grid-cols-1 gap-x-4 gap-y-5 sm:grid-cols-2">
        <Field label="Fornecedor" required error={errors.supplier} className="sm:col-span-2">
          <Input value={form.supplier} onChange={set("supplier")} autoComplete="off" placeholder="Ex.: Distribuidora Litoral" />
        </Field>
        <Field label="Categoria" required error={errors.category}>
          <Select value={form.category} onChange={set("category")}>
            <option value="" disabled>Escolha…</option>
            {(Object.keys(EXPENSE_CATEGORY_LABELS) as ExpenseCategory[]).map((key) => (
              <option key={key} value={key}>{EXPENSE_CATEGORY_LABELS[key]}</option>
            ))}
          </Select>
        </Field>
        <Field label="Temporada" required error={errors.seasonId}>
          <Select value={form.seasonId} onChange={set("seasonId")}>
            {seasons.map((season) => <option key={season.id} value={season.id}>{season.name}</option>)}
          </Select>
        </Field>
        <Field label="Total" required error={errors.amount}>
          <Input value={form.amount} onChange={set("amount")} inputMode="decimal" placeholder="Ex.: 1.250,00" className="font-mono" />
        </Field>
        <Field label="Vencimento" required error={errors.dueDate}>
          <Input type="date" value={form.dueDate} onChange={set("dueDate")} className="font-mono" />
        </Field>
        <Field label="Data da nota" hint="Opcional." error={errors.invoiceDate}>
          <Input type="date" value={form.invoiceDate} onChange={set("invoiceDate")} className="font-mono" />
        </Field>
        <Field label="Pago em" hint={errors.paidOn ? undefined : "Deixe vazio enquanto não pagar."} error={errors.paidOn}>
          <Input type="date" value={form.paidOn} onChange={set("paidOn")} className="font-mono" />
        </Field>
        <Field label="Descrição" hint="Opcional." className="sm:col-span-2">
          <Input value={form.description} onChange={set("description")} autoComplete="off" placeholder="Ex.: Reposição do café da manhã" />
        </Field>
      </form>
    </Sheet>
  );
}
