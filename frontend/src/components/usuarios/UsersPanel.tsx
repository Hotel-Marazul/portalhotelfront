"use client";

import { useMemo, useState } from "react";
import { KeyRound, Pencil, Plus, UserX } from "lucide-react";
import apiClient from "../../services/api";
import { useCachedFetch } from "../../hooks/useCachedFetch";
import { ROLE_LABELS, useCurrentUser } from "../../hooks/useCurrentUser";
import { apiErrorMessage } from "../../utils/api-error";
import Button from "../ui/Button";
import ConfirmDialog from "../ui/ConfirmDialog";
import StatusChip, { type ChipTone } from "../ui/StatusChip";
import { toast } from "../ui/Toast";
import { cx } from "../ui/cx";
import ResetPasswordSheet from "./ResetPasswordSheet";
import UserSheet from "./UserSheet";
import { lastAccessLabel, sortUsers, type ManagedUser } from "./usuarios-data";

const thClass = "sticky top-0 z-[1] bg-surface py-2 pr-3 text-left text-xs font-medium text-fg-3";
const wideOnly = "max-[899px]:hidden";

const ROLE_TONES: Record<ManagedUser["role"], ChipTone> = { platform_admin: "dark", admin: "accent", receptionist: "neutral" };

interface Confirm { user: ManagedUser; action: "deactivate" | "reactivate" }

export default function UsersPanel() {
  const { user: me } = useCurrentUser();
  const users = useCachedFetch<ManagedUser[]>("/api/users", { cacheKey: "usuarios:list" });
  const [sheet, setSheet] = useState<{ open: boolean; user: ManagedUser | null }>({ open: false, user: null });
  const [resetting, setResetting] = useState<ManagedUser | null>(null);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [busy, setBusy] = useState(false);
  const sorted = useMemo(() => sortUsers(users.data ?? []), [users.data]);
  const activeCount = sorted.filter((user) => user.active).length;

  async function runConfirm() {
    if (!confirm) return;
    setBusy(true);
    try {
      await apiClient.post(`/api/users/${confirm.user.id}/${confirm.action}`);
      toast.success(confirm.action === "deactivate" ? "Usuário desativado." : "Usuário reativado.");
      users.refetch();
      setConfirm(null);
    } catch (error) {
      toast.error(apiErrorMessage(error, "Não foi possível concluir."));
    } finally {
      setBusy(false);
    }
  }

  function askReactivate(id: string) {
    const found = sorted.find((user) => user.id === id);
    if (found) setConfirm({ user: found, action: "reactivate" });
  }

  return (
    <section aria-label="Usuários" className="flex min-h-0 flex-1 flex-col gap-4">
      <div className="flex shrink-0 flex-wrap items-center justify-between gap-3">
        <p className="m-0 text-fg-3">
          {users.data ? <><span className="font-mono">{activeCount}</span> {activeCount === 1 ? "ativo" : "ativos"}</> : " "}
          {users.data && sorted.length > activeCount && <> · <span className="font-mono">{sorted.length - activeCount}</span> {sorted.length - activeCount === 1 ? "desativado" : "desativados"}</>}
        </p>
        <Button variant="primary" onClick={() => setSheet({ open: true, user: null })}>
          <Plus aria-hidden="true" />
          Novo usuário
        </Button>
      </div>

      {users.error && !users.data ? (
        <div role="alert" className="flex items-center gap-3 rounded-block bg-danger-bg px-4 py-3 text-[13px] text-danger">
          Não foi possível carregar os usuários.
          <Button size="sm" variant="outline" onClick={users.refetch}>Tentar de novo</Button>
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto">
          <table className="w-full border-collapse" aria-label="Usuários do portal" aria-busy={users.loading}>
            <thead>
              <tr>
                <th scope="col" className={thClass}>Nome</th>
                <th scope="col" className={cx(thClass, wideOnly)}>E-mail</th>
                <th scope="col" className={thClass}>Perfil</th>
                <th scope="col" className={cx(thClass, wideOnly)}>Último acesso</th>
                <th scope="col" className={thClass}><span className="sr-only">Ações</span></th>
              </tr>
            </thead>
            <tbody>
              {users.loading && !users.data && (
                <tr><td colSpan={5} className="py-6 text-fg-3">Carregando…</td></tr>
              )}
              {sorted.map((user) => {
                const isMe = user.id === me?.id;
                return (
                  <tr key={user.id} className={cx("border-t border-rule align-middle", !user.active && "text-fg-3")}>
                    <td className="py-2.5 pr-3">
                      <span className="flex flex-col">
                        <span className="font-medium">{user.name}{isMe && <span className="font-normal text-fg-3"> (você)</span>}</span>
                        <span className="text-xs text-fg-3 min-[900px]:hidden">{user.email}</span>
                      </span>
                    </td>
                    <td className={cx("py-2.5 pr-3 text-[13px]", wideOnly)}>{user.email}</td>
                    <td className="py-2.5 pr-3">
                      <span className="flex flex-wrap gap-1.5">
                        <StatusChip tone={user.active ? ROLE_TONES[user.role] : "done"}>{ROLE_LABELS[user.role]}</StatusChip>
                        {!user.active && <StatusChip tone="danger">Desativado</StatusChip>}
                        {user.active && user.mustChangePassword && <StatusChip tone="warn">Senha provisória</StatusChip>}
                      </span>
                    </td>
                    <td className={cx("py-2.5 pr-3 text-[13px] text-fg-2", wideOnly)}>{lastAccessLabel(user.lastLoginAt)}</td>
                    <td className="py-2.5">
                      <span className="flex justify-end gap-1">
                        {user.active ? (
                          <>
                            <Button size="sm" variant="ghost" aria-label={`Editar ${user.name}`} onClick={() => setSheet({ open: true, user })}>
                              <Pencil aria-hidden="true" /><span className="max-[599px]:hidden">Editar</span>
                            </Button>
                            {!isMe && (
                              <Button size="sm" variant="ghost" aria-label={`Redefinir senha de ${user.name}`} onClick={() => setResetting(user)}>
                                <KeyRound aria-hidden="true" /><span className="max-[599px]:hidden">Senha</span>
                              </Button>
                            )}
                            {!isMe && (
                              <Button size="sm" variant="ghost" aria-label={`Desativar ${user.name}`} onClick={() => setConfirm({ user, action: "deactivate" })}>
                                <UserX aria-hidden="true" /><span className="max-[599px]:hidden">Desativar</span>
                              </Button>
                            )}
                          </>
                        ) : (
                          <Button size="sm" variant="outline" aria-label={`Reativar ${user.name}`} onClick={() => setConfirm({ user, action: "reactivate" })}>
                            Reativar
                          </Button>
                        )}
                      </span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <UserSheet
        open={sheet.open}
        user={sheet.user}
        onOpenChange={(open) => setSheet((prev) => ({ ...prev, open }))}
        onSaved={users.refetch}
        onReactivate={askReactivate}
      />
      <ResetPasswordSheet user={resetting} onOpenChange={(open) => { if (!open) setResetting(null); }} onSaved={users.refetch} />
      <ConfirmDialog
        open={confirm !== null}
        onOpenChange={(open) => { if (!open) setConfirm(null); }}
        title={confirm?.action === "deactivate" ? `Desativar ${confirm.user.name}?` : `Reativar ${confirm?.user.name ?? ""}?`}
        description={confirm?.action === "deactivate"
          ? "A pessoa perde o acesso na hora e não consegue mais entrar. O histórico dela continua guardado, e dá para reativar depois."
          : "A pessoa volta a entrar com a senha que tinha."}
        confirmLabel={confirm?.action === "deactivate" ? "Desativar" : "Reativar"}
        tone={confirm?.action === "deactivate" ? "danger" : "primary"}
        busy={busy}
        onConfirm={() => void runConfirm()}
      />
    </section>
  );
}
