"use client";

import { useEffect, useState } from "react";
import { Pencil } from "lucide-react";
import apiClient from "../../services/api";
import type { ReservationDto } from "../../types/reservations";
import { apiErrorMessage } from "../../utils/api-error";
import Button from "../ui/Button";
import Field from "../ui/Field";
import Textarea from "../ui/Textarea";
import { toast } from "../ui/Toast";

export const RESERVATION_NOTES_MAX = 1000;

interface ReservaObservacoesProps {
  reservationId: string;
  notes: string;
  onSaved: (reservation: ReservationDto) => void;
}

// Editável em qualquer status: não mexe em datas, preço nem versão da reserva.
export default function ReservaObservacoes({ reservationId, notes, onSaved }: ReservaObservacoesProps) {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(notes);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setEditing(false);
    setError(null);
  }, [reservationId]);
  useEffect(() => {
    if (!editing) setDraft(notes);
  }, [notes, editing]);

  const save = async () => {
    if (saving) return;
    setSaving(true);
    setError(null);
    try {
      const response = await apiClient.patch<ReservationDto>(`/api/reservations/${reservationId}/notes`, { notes: draft.trim() });
      onSaved(response.data);
      setEditing(false);
      toast.success("Observações salvas.");
    } catch (err) {
      setError(apiErrorMessage(err, "Não foi possível salvar as observações."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <section aria-labelledby="reserva-observacoes" className="mb-4 flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2">
        <h3 id="reserva-observacoes" className="m-0 text-[13px] font-semibold text-fg-2">Observações</h3>
        {!editing && (
          <Button variant="ghost" size="sm" onClick={() => setEditing(true)}>
            <Pencil aria-hidden="true" />
            {notes ? "Editar" : "Adicionar"}
          </Button>
        )}
      </div>
      {editing ? (
        <div className="flex flex-col gap-2">
          <Field label="Observações da reserva" error={error}>
            <Textarea rows={3} maxLength={RESERVATION_NOTES_MAX} value={draft} disabled={saving} autoFocus
              placeholder="Ex.: pediu berço no quarto, chega depois das 22h" onChange={(event) => setDraft(event.target.value)} />
          </Field>
          <div className="flex justify-end gap-1.5">
            <Button variant="ghost" size="sm" disabled={saving} onClick={() => { setEditing(false); setError(null); }}>Descartar</Button>
            <Button variant="primary" size="sm" disabled={saving || draft.trim() === notes} onClick={() => void save()}>
              {saving ? "Salvando…" : "Salvar"}
            </Button>
          </div>
        </div>
      ) : notes ? (
        <p className="m-0 whitespace-pre-wrap text-[13px] text-fg">{notes}</p>
      ) : (
        <p className="m-0 text-[13px] text-fg-3">Sem observações.</p>
      )}
    </section>
  );
}
