"use client";

import { useEffect, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { useCurrentUser } from "../../hooks/useCurrentUser";
import { CHANGE_PASSWORD_PATH } from "../../services/api";
import { AssistantProvider } from "../assistant/AssistantProvider";
import BottomNav from "./BottomNav";
import Sidebar from "./Sidebar";
import { CommandBarProvider } from "../command/CommandBar";
import WhatsappWatcher from "../whatsapp/WhatsappWatcher";

/**
 * Navegação lateral recolhível à esquerda (a partir de 768px) ou barra inferior (celular)
 * e um painel branco único. O layout ocupa a altura da janela:
 * cada tela nova rola só as próprias listas; as telas que ainda não migraram
 * rolam dentro do painel.
 */
export default function AppShell({ children }: { children: ReactNode }) {
  const { user } = useCurrentUser();
  const router = useRouter();
  // Com senha provisória, nenhuma tela do portal abre antes da troca.
  useEffect(() => {
    if (user?.mustChangePassword) router.replace(CHANGE_PASSWORD_PATH);
  }, [user?.mustChangePassword, router]);

  return (
    <CommandBarProvider>
      <AssistantProvider showWidget={false}>
      <a href="#main-content" className="skip-link">Pular para o conteúdo</a>
      <WhatsappWatcher />
      <div className="flex h-dvh bg-bg text-fg">
        <Sidebar />
        {/* No celular o painel ocupa a tela toda e deixa a altura da barra inferior livre. */}
        <main id="main-content" tabIndex={-1} className="flex min-h-0 min-w-0 flex-1 pb-[calc(3.5rem+env(safe-area-inset-bottom))] md:p-2">
          <div className="flex min-h-0 min-w-0 flex-1 flex-col overflow-y-auto bg-surface md:rounded-panel md:border md:border-border-soft">
            {children}
          </div>
        </main>
      </div>
      <BottomNav />
      </AssistantProvider>
    </CommandBarProvider>
  );
}
