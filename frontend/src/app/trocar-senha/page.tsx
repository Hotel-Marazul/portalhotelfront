"use client";

import { useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import apiClient from "../../services/api";
import { homePathFor } from "../../config/navigation";
import { refreshCurrentUser, useCurrentUser } from "../../hooks/useCurrentUser";
import { apiErrorMessage } from "../../utils/api-error";
import { useLogout } from "../../components/layout/nav-shared";
import { PASSWORD_MIN_LENGTH as MIN_LENGTH, validatePasswordChange } from "../../components/usuarios/usuarios-data";
import { cx } from "../../components/ui/cx";

const inputClass =
  "h-10 w-full rounded-control border border-border bg-surface px-3 text-sm text-fg placeholder:text-fg-3 focus:border-accent focus:outline-none focus-visible:ring-3 focus-visible:ring-accent-100";

// Troca de senha: obrigatória enquanto a senha for provisória, e o caminho para trocar a própria senha.
export default function TrocarSenhaPage() {
  const router = useRouter();
  const { user, status } = useCurrentUser();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [confirmation, setConfirmation] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const logout = useLogout();
  const mandatory = user?.mustChangePassword === true;

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const invalid = validatePasswordChange(current, next, confirmation);
    if (invalid) {
      setError(invalid);
      return;
    }
    setError(null);
    setSaving(true);
    try {
      await apiClient.post("/api/account/password", { currentPassword: current, newPassword: next });
      const session = await refreshCurrentUser();
      router.replace(homePathFor(session.user?.role));
    } catch (requestError) {
      setError(apiErrorMessage(requestError, "Não foi possível trocar a senha."));
      setSaving(false);
    }
  }

  const field = (id: string, label: string, value: string, onChange: (value: string) => void, autoComplete: string) => (
    <div className="flex flex-col gap-1.5">
      <label htmlFor={id} className="text-[13px] font-medium">{label}</label>
      <input
        id={id}
        type="password"
        autoComplete={autoComplete}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        required
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? "troca-erro" : id === "nova" ? "nova-dica" : undefined}
        className={cx(inputClass, error && "border-danger/50")}
      />
    </div>
  );

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-6 bg-bg px-4 py-10 text-sm text-fg">
      <div className="flex items-center gap-2.5">
        <span aria-hidden="true" className="grid size-[34px] place-items-center rounded-[9px] bg-fg text-base font-semibold text-on-dark">m</span>
        <span className="text-lg font-semibold tracking-[-0.01em]">Marazul</span>
      </div>

      <main className="flex w-full max-w-[400px] flex-col gap-5 rounded-panel border border-border-soft bg-surface p-8 max-[420px]:p-6">
        <div className="flex flex-col gap-1">
          <h1 className="m-0 text-[22px] font-semibold tracking-[-0.02em]">Trocar senha</h1>
          <p className="m-0 text-fg-3">
            {mandatory
              ? "Sua senha é provisória. Escolha uma senha nova para usar o portal."
              : status === "ready" ? `Conta ${user?.email}.` : "Escolha uma senha nova."}
          </p>
        </div>

        {error && (
          <p id="troca-erro" role="alert" className="m-0 rounded-control bg-danger-bg px-3 py-2.5 text-[13px] leading-[1.45] text-danger">{error}</p>
        )}

        <form onSubmit={(event) => void handleSubmit(event)} aria-busy={saving} noValidate className="flex flex-col gap-3.5">
          {field("atual", mandatory ? "Senha provisória" : "Senha atual", current, setCurrent, "current-password")}
          {field("nova", "Nova senha", next, setNext, "new-password")}
          <p id="nova-dica" className="-mt-2 m-0 text-xs text-fg-3">Pelo menos {MIN_LENGTH} caracteres.</p>
          {field("confirmacao", "Confirme a nova senha", confirmation, setConfirmation, "new-password")}
          <button
            type="submit"
            disabled={saving}
            className="min-h-[42px] rounded-control bg-fg font-medium text-on-dark transition-colors hover:bg-fg/85 disabled:cursor-progress disabled:bg-fg-2"
          >
            {saving ? "Salvando…" : "Salvar senha"}
          </button>
        </form>

        <button type="button" onClick={() => void logout()} className="self-start text-[13px] text-fg-3 underline-offset-2 hover:text-fg hover:underline">
          Sair
        </button>
      </main>
    </div>
  );
}
