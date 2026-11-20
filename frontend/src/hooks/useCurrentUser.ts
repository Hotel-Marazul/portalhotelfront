"use client";

import { useEffect, useSyncExternalStore } from "react";
import api from "../services/api";
import { isUserRole, type UserRole } from "../config/navigation";

export interface CurrentUser {
  id: string;
  email: string;
  role: UserRole;
  name: string;
  /** Senha provisória: o portal só libera a troca de senha. */
  mustChangePassword: boolean;
}

interface CurrentUserState {
  user: CurrentUser | null;
  status: "idle" | "loading" | "ready" | "error";
}

/**
 * Uma leitura de /api/User/me por carga de página. Menu, Hoje, Gestão e
 * WhatsApp leem daqui em vez de cada um repetir a chamada.
 */
const listeners = new Set<() => void>();
const SERVER_STATE: CurrentUserState = { user: null, status: "idle" };
let state: CurrentUserState = SERVER_STATE;

function emit(next: CurrentUserState) {
  state = next;
  listeners.forEach((listener) => listener());
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

function fetchCurrentUser(): Promise<CurrentUserState> {
  return api.get<Partial<CurrentUser>>("/api/User/me")
    .then((response): CurrentUserState => {
      const { id, email, role, name, mustChangePassword } = response.data;
      if (typeof id !== "string" || typeof email !== "string" || !isUserRole(role)) return { user: null, status: "error" };
      return {
        user: { id, email, role, name: typeof name === "string" ? name : "", mustChangePassword: mustChangePassword === true },
        status: "ready",
      };
    })
    .catch((): CurrentUserState => ({ user: null, status: "error" }));
}

function load() {
  if (state.status === "loading" || state.status === "ready") return;
  emit({ user: null, status: "loading" });
  void fetchCurrentUser().then(emit);
}

/** Lê a sessão de novo, depois de trocar a senha. */
export async function refreshCurrentUser(): Promise<CurrentUserState> {
  const next = await fetchCurrentUser();
  emit(next);
  return next;
}

export function useCurrentUser(): CurrentUserState {
  const snapshot = useSyncExternalStore(subscribe, () => state, () => SERVER_STATE);
  useEffect(load, []);
  return snapshot;
}

/** Ao sair, a próxima sessão lê o usuário de novo. */
export function clearCurrentUser() {
  emit(SERVER_STATE);
}

export const ROLE_LABELS: Record<UserRole, string> = { platform_admin: "Administrador", admin: "Gerente", receptionist: "Recepção" };

/** Nome do cadastro; sem ele, "ana.lima@…" vira "Ana Lima". */
export function displayName(user: Pick<CurrentUser, "name" | "email">): string {
  return user.name.trim() || displayNameFromEmail(user.email);
}

/** Sem nome no cadastro, "ana.lima@…" vira "Ana Lima". */
export function displayNameFromEmail(email: string): string {
  const local = email.split("@")[0] ?? "";
  const words = local.split(/[._-]+/).filter((word) => word && !/^\d+$/.test(word));
  if (words.length === 0) return email;
  return words.map((word) => word.charAt(0).toUpperCase() + word.slice(1).toLowerCase()).join(" ");
}

export function initialsFromName(name: string): string {
  const words = name.split(/\s+/).filter(Boolean);
  return ((words[0]?.[0] ?? "") + (words.length > 1 ? words[words.length - 1][0] : words[0]?.[1] ?? "")).toUpperCase();
}
