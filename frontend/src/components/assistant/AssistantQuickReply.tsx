"use client";

import { useState, type FormEvent } from "react";
import api from "../../services/api";
import { useCurrentUser } from "../../hooks/useCurrentUser";
import { apiErrorMessage } from "../../utils/api-error";
import type { AssistantReply } from "./assistant-context";
import Button from "../ui/Button";
import Field from "../ui/Field";
import Input from "../ui/Input";
import { canManage } from "../../config/navigation";

export default function AssistantQuickReply({ draft }: { draft: NonNullable<AssistantReply["quickReplyDraft"]> }) {
  const { user } = useCurrentUser();
  const [form, setForm] = useState(draft);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function save(event: FormEvent) {
    event.preventDefault();
    if (saving || saved || !canManage(user?.role)) return;
    setSaving(true); setError(null);
    try {
      await api.post("/api/whatsapp/quick-replies", { ...form, active: true });
      setSaved(true);
    } catch (err) { setError(apiErrorMessage(err, "Não foi possível salvar. Confira o atalho e tente novamente.")); }
    finally { setSaving(false); }
  }
  return <form onSubmit={save} className="flex flex-col gap-3 rounded-control border border-border-soft bg-bg p-3">
    <h3 className="m-0 text-sm font-semibold">Prévia da resposta rápida</h3>
    <fieldset disabled={saving || saved || !canManage(user?.role)} className="m-0 flex min-w-0 flex-col gap-2 border-0 p-0">
      <Field label="Atalho" required><Input value={form.shortcut} pattern="[a-z0-9-]{2,40}" maxLength={40} onChange={event=>setForm({...form,shortcut:event.target.value})} /></Field>
      <Field label="Título" required><Input value={form.title} maxLength={100} onChange={event=>setForm({...form,title:event.target.value})} /></Field>
      <label className="flex flex-col gap-1 text-xs text-fg-2">Texto para o hóspede<textarea required rows={5} maxLength={4000} value={form.body} onChange={event=>setForm({...form,body:event.target.value})} className="w-full resize-y rounded-control border border-border bg-surface px-3 py-2 text-sm text-fg" /></label>
    </fieldset>
    {saved ? <p role="status" className="m-0 text-xs text-accent">Salva na Base do hotel. Disponível pelo atalho /{form.shortcut}.</p> : canManage(user?.role) ? <><p className="m-0 text-xs text-fg-3">Revise o conteúdo antes de cadastrar.</p><Button type="submit" size="sm" variant="primary" disabled={saving}>{saving ? "Salvando…" : "Salvar resposta rápida"}</Button></> : <p className="m-0 text-xs text-fg-3">Somente um gerente pode cadastrar respostas rápidas.</p>}
    {error && <p role="alert" className="m-0 text-xs text-danger">{error}</p>}
  </form>;
}
