"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import AuditPanel from "../../components/usuarios/AuditPanel";
import UsersPanel from "../../components/usuarios/UsersPanel";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "../../components/ui/Tabs";
import { homePathFor } from "../../config/navigation";
import { useCurrentUser } from "../../hooks/useCurrentUser";

// Só o Administrador. O backend já recusa os outros; aqui eles voltam para a tela inicial.
export default function UsuariosPage() {
  const router = useRouter();
  const { user, status } = useCurrentUser();
  const allowed = status === "ready" && user?.role === "platform_admin";

  useEffect(() => {
    if (status === "ready" && user?.role !== "platform_admin") router.replace(homePathFor(user?.role));
  }, [status, user?.role, router]);

  return (
    <div className="flex flex-col gap-5 px-5 py-6 min-[900px]:min-h-0 min-[900px]:flex-1 min-[900px]:px-8 min-[900px]:py-6">
      <header className="flex shrink-0 flex-col gap-1">
        <h1 className="m-0 text-[22px] font-semibold tracking-[-0.02em]">Usuários</h1>
        <p className="m-0 text-fg-3">Quem entra no portal, com qual perfil, e o que mudou.</p>
      </header>
      {allowed && (
        <Tabs defaultValue="usuarios" className="flex min-h-0 flex-1 flex-col gap-4">
          <TabsList variant="line" className="shrink-0">
            <TabsTrigger value="usuarios">Usuários</TabsTrigger>
            <TabsTrigger value="historico">Histórico</TabsTrigger>
          </TabsList>
          <TabsContent value="usuarios" className="flex min-h-0 flex-1 flex-col data-[state=inactive]:hidden">
            <UsersPanel />
          </TabsContent>
          <TabsContent value="historico" className="flex min-h-0 flex-1 flex-col data-[state=inactive]:hidden">
            <AuditPanel />
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}
