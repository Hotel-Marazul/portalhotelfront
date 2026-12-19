"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import { usePathname } from "next/navigation";
import AssistantWidget from "./AssistantWidget";
import { contextLabel, contextRevision, screenContext, type RequestContext, type ScreenContext } from "./assistant-context";

interface AssistantContextValue {
  context: RequestContext; label: string; dock: HTMLElement | null;
  registerDock: (node: HTMLElement) => () => void;
  publish: (pathname: string, context: ScreenContext, label?: string) => () => void;
}
const Context = createContext<AssistantContextValue | null>(null);

export function AssistantProvider({ children, showWidget = true }: { children: ReactNode; showWidget?: boolean }) {
  const pathname = usePathname();
  const [registrations, setRegistrations] = useState<Array<{ pathname: string; context: ScreenContext; label?: string }>>([]);
  const [docks, setDocks] = useState<HTMLElement[]>([]);
  const registerDock = useCallback((node: HTMLElement) => {
    setDocks(current => [...current, node]);
    return () => setDocks(current => current.filter(item => item !== node));
  }, []);
  const publish = useCallback((path: string, context: ScreenContext, label?: string) => {
    const registration = { pathname: path, context, label };
    setRegistrations(current => [...current, registration]);
    return () => setRegistrations(current => current.filter(item => item !== registration));
  }, []);
  const value = useMemo(() => {
    const active = registrations.findLast(item => item.pathname === pathname);
    const context = active?.context ?? screenContext(pathname);
    return { context: { ...context, revision: contextRevision(context) }, label: active?.label ?? contextLabel(context), dock: docks.at(-1) ?? null, registerDock, publish };
  }, [pathname, registrations, docks, registerDock, publish]);
  return <Context.Provider value={value}>{children}{showWidget && <AssistantWidget />}</Context.Provider>;
}

export function useAssistantScreen(context: ScreenContext | null, label?: string) {
  const store = useContext(Context);
  const pathname = usePathname();
  const publish = store?.publish;
  useEffect(() => context ? publish?.(pathname, context, label) : undefined, [publish, pathname, context, label]);
}

export function useAssistant() { return useContext(Context); }

// O portal do chat fica dentro do diálogo ativo para respeitar o foco modal.
// inline: o botão ocupa um lugar no rodapé do diálogo, ao lado das ações, em vez de flutuar por cima delas.
// Sem rodapé, ele flutua no canto inferior esquerdo do diálogo: as ações costumam ficar à direita.
export function AssistantDock({ inline = false }: { inline?: boolean }) {
  const registerDock = useContext(Context)?.registerDock;
  const [node, setNode] = useState<HTMLDivElement | null>(null);
  useEffect(() => node ? registerDock?.(node) : undefined, [node, registerDock]);
  return <div ref={setNode} data-inline={inline ? "true" : undefined} data-docked="true" className={inline ? "relative mr-auto" : undefined} />;
}
