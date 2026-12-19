"use client";

import { usePathname } from "next/navigation";
import AppShell from "./AppShell";

// Landing, login, troca de senha e a assinatura do hóspede ficam sem a barra lateral do portal.
export default function RootShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isPublicRoute = pathname === "/login" || pathname === "/" || pathname === "/trocar-senha" || pathname.startsWith("/assinar/") || pathname.startsWith("/ficha/");
  return isPublicRoute ? children : <AppShell>{children}</AppShell>;
}
