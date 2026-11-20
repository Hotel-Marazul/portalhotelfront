"use client";

import { useEffect, useState, type FormEvent } from "react";
import apiClient from "../../services/api";
import { apiErrorMessage } from "../../utils/api-error";
import Button from "../ui/Button";
import Field from "../ui/Field";
import Input from "../ui/Input";
import Sheet from "../ui/Sheet";
import { toast } from "../ui/Toast";
import { validateSeasonForm, type Season, type SeasonFormErrors, type SeasonFormState } from "./financeiro-data";

interface SeasonSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** null cadastra uma temporada nova. */
  season: Season | null;
  onSaved: (season: Season) => void;
}

const formFrom = (season: Season | null): SeasonFormState => ({
  name: season?.name ?? "",
  startsOn: season?.startsOn ?? "",
  endsOn: season?.endsOn ?? "",
});

export default function SeasonSheet({ open, onOpenChange, season, onSaved }: SeasonSheetProps) {
  const [form, setForm] = useState<SeasonFormState>(() => formFrom(season));
  const [errors, setErrors] = useState<SeasonFormErrors>({});
  const [saving, setSaving] = useState(false);
  const editing = season !== null;

  useEffect(() => {
    if (open) {
      setForm(formFrom(season));
      setErrors({});
    }
  }, [open, season]);

  const set = (field: keyof SeasonFormState) => (event: { target: { value: string } }) =>
    setForm((prev) => ({ ...prev, [field]: event.target.value }));

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const found = validateSeasonForm(form);
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    setSaving(true);
    try {
      const body = { name: form.name.trim(), startsOn: form.startsOn, endsOn: form.endsOn };
      const response = editing
        ? await apiClient.patch<Season>(`/api/seasons/${season.id}`, body)
        : await apiClient.post<Season>("/api/seasons", body);
      toast.success(editing ? "Temporada atualizada." : "Temporada cadastrada.");
      onSaved(response.data);
      onOpenChange(false);
    } catch (error) {
      toast.error(apiErrorMessage(error, "Não foi possível salvar a temporada."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => { if (!saving) onOpenChange(next); }}
      title={editing ? season.name : "Nova temporada"}
      description="O fim é o dia da última saída: de 01/12 a 01/03 vale para entradas até 28/02."
      footer={
        <>
          <Button variant="ghost" disabled={saving} onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button variant="primary" type="submit" form="temporada-form" disabled={saving}>
            {saving ? "Salvando…" : editing ? "Salvar" : "Cadastrar"}
          </Button>
        </>
      }
    >
      <form id="temporada-form" noValidate onSubmit={(event) => void handleSubmit(event)} className="grid grid-cols-1 gap-x-4 gap-y-5 sm:grid-cols-2">
        <Field label="Nome" required error={errors.name} className="sm:col-span-2">
          <Input value={form.name} onChange={set("name")} placeholder="Ex.: Verão 2026/27" autoComplete="off" />
        </Field>
        <Field label="Início" required error={errors.startsOn}>
          <Input type="date" value={form.startsOn} onChange={set("startsOn")} className="font-mono" />
        </Field>
        <Field label="Fim" required error={errors.endsOn}>
          <Input type="date" value={form.endsOn} onChange={set("endsOn")} className="font-mono" />
        </Field>
      </form>
    </Sheet>
  );
}
