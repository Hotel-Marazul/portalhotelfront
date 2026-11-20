"use client";

import { usePathname } from "next/navigation";
import AppShell from "./AppShell";

// Landing, login e troca de senha ficam sem a barra lateral do portal.
export default function RootShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isPublicRoute = pathname === "/login" || pathname === "/" || pathname === "/trocar-senha";
  return isPublicRoute ? children : <AppShell>{children}</AppShell>;
}
