"use client";

import { useEffect, useState, type FormEvent } from "react";
import apiClient from "../../services/api";
import { apiErrorMessage } from "../../utils/api-error";
import Button from "../ui/Button";
import Field from "../ui/Field";
import Input from "../ui/Input";
import Sheet from "../ui/Sheet";
import { toast } from "../ui/Toast";
import { PASSWORD_MIN_LENGTH, type ManagedUser } from "./usuarios-data";

interface ResetPasswordSheetProps {
  user: ManagedUser | null;
  onOpenChange: (open: boolean) => void;
  onSaved: () => void;
}

// Senha provisória nova: a sessão aberta da pessoa cai e ela troca a senha no próximo acesso.
export default function ResetPasswordSheet({ user, onOpenChange, onSaved }: ResetPasswordSheetProps) {
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (user) {
      setPassword("");
      setError(undefined);
    }
  }, [user]);

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    if (!user) return;
    if (password.length < PASSWORD_MIN_LENGTH) {
      setError(`Pelo menos ${PASSWORD_MIN_LENGTH} caracteres.`);
      return;
    }
    setSaving(true);
    try {
      await apiClient.post(`/api/users/${user.id}/reset-password`, { password });
      toast.success("Senha redefinida.", { description: `${user.name} troca a senha no próximo acesso.` });
      onSaved();
      onOpenChange(false);
    } catch (requestError) {
      toast.error(apiErrorMessage(requestError, "Não foi possível redefinir a senha."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <Sheet
      open={user !== null}
      onOpenChange={(next) => { if (!saving) onOpenChange(next); }}
      title="Redefinir senha"
      description={user ? `${user.name} · ${user.email}. A sessão aberta cai e a pessoa troca a senha no próximo acesso.` : undefined}
      footer={
        <>
          <Button variant="ghost" disabled={saving} onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button variant="primary" type="submit" form="senha-form" disabled={saving}>{saving ? "Salvando…" : "Redefinir"}</Button>
        </>
      }
    >
      <form id="senha-form" noValidate onSubmit={(event) => void handleSubmit(event)} className="flex flex-col gap-5">
        <Field label="Senha provisória" required error={error} hint={error ? undefined : `Pelo menos ${PASSWORD_MIN_LENGTH} caracteres.`}>
          <Input type="text" value={password} onChange={(event) => setPassword(event.target.value)} autoComplete="new-password" spellCheck={false} className="font-mono" />
        </Field>
      </form>
    </Sheet>
  );
}
