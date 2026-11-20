"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import UsersPanel from "../../components/usuarios/UsersPanel";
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
        <p className="m-0 text-fg-3">Quem entra no portal e com qual perfil.</p>
      </header>
      {allowed && <UsersPanel />}
    </div>
  );
}
