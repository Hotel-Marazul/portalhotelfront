import type { UserRole } from "../../config/navigation";

export const PASSWORD_MIN_LENGTH = 12;

export interface ManagedUser {
  id: string;
  name: string;
  email: string;
  role: UserRole;
  active: boolean;
  mustChangePassword: boolean;
  deactivatedAt: string | null;
  lastLoginAt: string | null;
  createdAt: string;
}

export function validatePasswordChange(current: string, next: string, confirmation: string): string | null {
  if (!current) return "Digite a senha atual.";
  if (next.length < PASSWORD_MIN_LENGTH) return `A nova senha precisa ter pelo menos ${PASSWORD_MIN_LENGTH} caracteres.`;
  if (next === current) return "A nova senha precisa ser diferente da atual.";
  if (next !== confirmation) return "A confirmação não confere com a nova senha.";
  return null;
}

export interface UserFormState {
  name: string;
  email: string;
  role: UserRole;
  password: string;
}

export type UserFormErrors = Partial<Record<keyof UserFormState, string>>;

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Ao editar, e-mail e senha não vão: só nome e perfil mudam. */
export function validateUserForm(form: UserFormState, editing: boolean): UserFormErrors {
  const errors: UserFormErrors = {};
  if (form.name.trim().length < 2) errors.name = "Informe o nome.";
  if (!editing) {
    if (!EMAIL_PATTERN.test(form.email.trim())) errors.email = "Informe um e-mail válido.";
    if (form.password.length < PASSWORD_MIN_LENGTH) errors.password = `Pelo menos ${PASSWORD_MIN_LENGTH} caracteres.`;
  }
  return errors;
}

/** "Hoje, 14:05", "Ontem, 09:12", "12/11/2026" ou "Nunca entrou". */
export function lastAccessLabel(iso: string | null, now = new Date()): string {
  if (!iso) return "Nunca entrou";
  const date = new Date(iso);
  const day = (value: Date) => new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime();
  const diffDays = Math.round((day(now) - day(date)) / 86_400_000);
  const time = date.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
  if (diffDays === 0) return `Hoje, ${time}`;
  if (diffDays === 1) return `Ontem, ${time}`;
  return date.toLocaleDateString("pt-BR");
}

/** Ativos primeiro; dentro de cada grupo, Administrador, Gerente e Recepção, por nome. */
export function sortUsers(users: ManagedUser[]): ManagedUser[] {
  const order: Record<UserRole, number> = { platform_admin: 0, admin: 1, receptionist: 2 };
  return [...users].sort((a, b) =>
    Number(b.active) - Number(a.active) || order[a.role] - order[b.role] || a.name.localeCompare(b.name, "pt-BR"));
}
