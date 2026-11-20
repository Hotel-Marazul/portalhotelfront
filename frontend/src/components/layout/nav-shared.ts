"use client";

import { useRouter } from "next/navigation";
import { BedDouble, CalendarDays, LayoutDashboard, MessageCircle, ShieldCheck, Sun, Tags, Users, Wallet, type LucideIcon } from "lucide-react";
import apiClient from "../../services/api";
import { clearCurrentUser } from "../../hooks/useCurrentUser";
import { clearAgentConversationStorage, requestCache } from "../../utils/cache";

// Ícone de cada item do menu; a barra lateral e a barra inferior usam os mesmos.
export const NAV_ICONS: Record<string, LucideIcon> = {
  gestao: LayoutDashboard,
  financeiro: Wallet,
  dashboard: Sun,
  reservas: CalendarDays,
  hospedes: Users,
  quartos: BedDouble,
  categorias: Tags,
  whatsapp: MessageCircle,
  usuarios: ShieldCheck,
};

export function isActivePath(pathname: string, path: string) {
  return pathname === path || pathname.startsWith(`${path}/`);
}

export function useLogout() {
  const router = useRouter();
  return async function logout() {
    try {
      await apiClient.post("/api/User/logout");
    } catch {
      // Mesmo com erro de rede, redireciona para evitar sessão inconsistente no cliente.
    } finally {
      requestCache.clear();
      clearAgentConversationStorage();
      clearCurrentUser();
      router.replace("/login");
    }
  };
}
