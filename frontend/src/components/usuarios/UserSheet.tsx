"use client";

import { useEffect, useState, type FormEvent } from "react";
import apiClient from "../../services/api";
import { ROLE_LABELS } from "../../hooks/useCurrentUser";
import { USER_ROLES, type UserRole } from "../../config/navigation";
import { apiErrorMessage } from "../../utils/api-error";
import { inactiveDuplicateId } from "../../utils/deactivation";
import Button from "../ui/Button";
import Field from "../ui/Field";
import Input from "../ui/Input";
import Select from "../ui/Select";
import Sheet from "../ui/Sheet";
import { toast } from "../ui/Toast";
import { PASSWORD_MIN_LENGTH, validateUserForm, type ManagedUser, type UserFormErrors, type UserFormState } from "./usuarios-data";

const ROLE_HINTS: Record<UserRole, string> = {
  platform_admin: "Tudo do Gerente, mais usuários e histórico.",
  admin: "Gestão, tarifas, estornos e regras do WhatsApp.",
  receptionist: "Hoje, agenda, hóspedes, quartos e WhatsApp.",
};

interface UserSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** null cadastra um usuário novo. */
  user: ManagedUser | null;
  onSaved: () => void;
  /** E-mail de alguém desativado: oferece reativar em vez de cadastrar de novo. */
  onReactivate: (id: string) => void;
}

const emptyForm = (user: ManagedUser | null): UserFormState => ({
  name: user?.name ?? "",
  email: user?.email ?? "",
  role: user?.role ?? "receptionist",
  password: "",
});

export default function UserSheet({ open, onOpenChange, user, onSaved, onReactivate }: UserSheetProps) {
  const [form, setForm] = useState<UserFormState>(() => emptyForm(user));
  const [errors, setErrors] = useState<UserFormErrors>({});
  const [saving, setSaving] = useState(false);
  // O aviso fica dentro do painel: a ação de um toast ficaria atrás do fundo escuro.
  const [inactive, setInactive] = useState<{ id: string; message: string } | null>(null);
  const editing = user !== null;

  useEffect(() => {
    if (open) {
      setForm(emptyForm(user));
      setErrors({});
      setInactive(null);
    }
  }, [open, user]);

  const set = (field: keyof UserFormState) => (event: { target: { value: string } }) =>
    setForm((prev) => ({ ...prev, [field]: event.target.value }));

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    const found = validateUserForm(form, editing);
    setErrors(found);
    if (Object.keys(found).length > 0) return;

    setSaving(true);
    setInactive(null);
    try {
      if (editing) {
        await apiClient.patch(`/api/users/${user.id}`, { name: form.name.trim(), role: form.role });
        toast.success("Usuário atualizado.");
      } else {
        await apiClient.post("/api/users", { name: form.name.trim(), email: form.email.trim(), role: form.role, password: form.password });
        toast.success("Usuário criado.", { description: "Passe a senha provisória para a pessoa. Ela troca no primeiro acesso." });
      }
      onSaved();
      onOpenChange(false);
    } catch (error) {
      const inactiveId = inactiveDuplicateId(error);
      if (inactiveId) {
        setInactive({ id: inactiveId, message: apiErrorMessage(error, "Já existe um usuário desativado com esse e-mail.") });
      } else {
        toast.error(apiErrorMessage(error, editing ? "Não foi possível salvar." : "Não foi possível criar o usuário."));
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <Sheet
      open={open}
      onOpenChange={(next) => { if (!saving) onOpenChange(next); }}
      title={editing ? user.name : "Novo usuário"}
      description={editing ? user.email : "A pessoa entra com a senha provisória e escolhe uma nova no primeiro acesso."}
      footer={
        <>
          <Button variant="ghost" disabled={saving} onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button variant="primary" type="submit" form="usuario-form" disabled={saving}>
            {saving ? "Salvando…" : editing ? "Salvar" : "Criar usuário"}
          </Button>
        </>
      }
    >
      {inactive && (
        <div role="alert" className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-block bg-warn-bg px-4 py-3 text-[13px] text-warn-fg">
          <span>{inactive.message}</span>
          <Button size="sm" variant="outline" onClick={() => { onOpenChange(false); onReactivate(inactive.id); }}>Reativar conta</Button>
        </div>
      )}
      <form id="usuario-form" noValidate onSubmit={(event) => void handleSubmit(event)} className="flex flex-col gap-5">
        <Field label="Nome" required error={errors.name}>
          <Input value={form.name} onChange={set("name")} autoComplete="off" placeholder="Ex.: Carla Souza" />
        </Field>
        {!editing && (
          <Field label="E-mail" required error={errors.email} hint={errors.email ? undefined : "É o login da pessoa."}>
            <Input type="email" value={form.email} onChange={set("email")} autoComplete="off" placeholder="nome@hotel.com.br" />
          </Field>
        )}
        <Field label="Perfil" required hint={ROLE_HINTS[form.role]}>
          <Select value={form.role} onChange={set("role")}>
            {USER_ROLES.map((role) => <option key={role} value={role}>{ROLE_LABELS[role]}</option>)}
          </Select>
        </Field>
        {!editing && (
          <Field
            label="Senha provisória"
            required
            error={errors.password}
            hint={errors.password ? undefined : `Pelo menos ${PASSWORD_MIN_LENGTH} caracteres. A pessoa troca no primeiro acesso.`}
          >
            <Input type="text" value={form.password} onChange={set("password")} autoComplete="new-password" spellCheck={false} className="font-mono" />
          </Field>
        )}
      </form>
    </Sheet>
  );
}
