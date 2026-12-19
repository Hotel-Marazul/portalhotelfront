"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { MessageCircle, Plus, Send, X } from "lucide-react";
import api from "../../services/api";
import { useCurrentUser } from "../../hooks/useCurrentUser";
import { apiErrorMessage } from "../../utils/api-error";
import Button from "../ui/Button";
import AssistantMessages, { type ChatEntry } from "./AssistantMessages";
import { useAssistant } from "./AssistantProvider";
import type { AssistantReply } from "./assistant-context";

export default function AssistantWidget() {
  const store = useAssistant();
  const { user } = useCurrentUser();
  const [available, setAvailable] = useState(false);
  const [mounted, setMounted] = useState(false);
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<ChatEntry[]>([]);
  const [text, setText] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const conversation = useRef<string | undefined>(undefined);
  const request = useRef<AbortController | null>(null);
  const input = useRef<HTMLTextAreaElement>(null);
  const launcher = useRef<HTMLButtonElement>(null);

  useEffect(() => { setMounted(true); return () => request.current?.abort(); }, []);
  useEffect(() => {
    if (!user) return;
    const controller = new AbortController();
    api.get<{ enabled: boolean }>("/api/assistant/status", { signal: controller.signal })
      .then(response => setAvailable(response.data.enabled)).catch(() => setAvailable(false));
    return () => controller.abort();
  }, [user]);
  useEffect(() => { if (open) input.current?.focus(); }, [open, store?.dock]);

  function cancel() {
    request.current?.abort(); request.current = null; setBusy(false);
  }
  function close() { setOpen(false); launcher.current?.focus(); }
  function reset() {
    cancel(); conversation.current = undefined; setMessages([]); setError(null); setText(""); input.current?.focus();
  }
  async function send(event: FormEvent) {
    event.preventDefault();
    if (!store || request.current || !text.trim()) return;
    const controller = new AbortController(); request.current = controller;
    const question = text.trim(); const label = store.label; const context = store.context;
    const requestId = crypto.randomUUID();
    setMessages(previous => [...previous.slice(-49), { id: requestId, role: "user", text: question, contextLabel: label }]);
    setText(""); setError(null); setBusy(true);
    try {
      const { data } = await api.post<AssistantReply>("/api/assistant/messages", {
        requestId, message: question, context, ...(conversation.current ? { conversationId: conversation.current } : {})
      }, { signal: controller.signal });
      if (request.current !== controller || controller.signal.aborted) return;
      if (data.requestId !== requestId || data.contextRevision !== context.revision) throw new Error("A resposta não corresponde à pergunta enviada.");
      conversation.current = data.conversationId;
      setMessages(previous => [...previous.slice(-49), { id: crypto.randomUUID(), role: "assistant", text: data.answer, contextLabel: label, reply: data }]);
    } catch (err) {
      if (request.current === controller && !controller.signal.aborted) {
        setError(apiErrorMessage(err, "Não foi possível consultar a IA. Tente novamente."));
        setText(current => current || question);
      }
    } finally {
      if (request.current === controller) { request.current = null; setBusy(false); input.current?.focus(); }
    }
  }
  if (!mounted || !user || !available || !store) return null;
  // No rodapé de um diálogo o botão fica no fluxo e a conversa abre para cima, sem cobrir Salvar.
  const inline = store.dock?.dataset.inline === "true";
  const docked = !inline && store.dock?.dataset.docked === "true";
  const content = <div className={inline ? "flex items-center"
    : docked ? "absolute bottom-4 left-4 z-[1400] flex flex-col items-start gap-2 md:bottom-5 md:left-6"
    : "fixed right-3 bottom-[calc(4rem+env(safe-area-inset-bottom))] z-[1400] flex flex-col items-end gap-2 md:right-6 md:bottom-5"}>
    {open && <section id="hotel-assistant-panel" role="dialog" aria-modal="false" aria-labelledby="hotel-assistant-title"
      onKeyDown={event => { if (event.key === "Escape") { event.stopPropagation(); close(); } }}
      className={`${inline ? "absolute bottom-full left-0 z-10 mb-3 " : ""}flex h-[min(620px,calc(100dvh-10rem))] md:h-[min(620px,calc(100dvh-7rem))] w-[min(400px,calc(100vw-24px))] flex-col overflow-hidden rounded-panel border border-border bg-surface shadow-sheet`}>
      <header className="flex items-start justify-between gap-3 border-b border-rule px-4 py-3">
        <div><h2 id="hotel-assistant-title" className="m-0 text-[15px] font-semibold">Assistente do hotel</h2><p className="m-0 mt-1 text-xs text-fg-3">Contexto: {store.label}</p></div>
        <div className="flex gap-1"><Button size="sm" variant="ghost" aria-label="Nova conversa com a IA" onClick={reset}><Plus /></Button><Button size="sm" variant="ghost" aria-label="Fechar assistente" onClick={close}><X /></Button></div>
      </header>
      <AssistantMessages messages={messages} busy={busy} onExample={value => { setText(value); input.current?.focus(); }} />
      {error && <div role="alert" className="px-4 pb-3 text-xs text-danger">{error}<Button size="sm" variant="ghost" onClick={reset}>Iniciar nova conversa</Button></div>}
      <form onSubmit={send} className="flex flex-col gap-2 border-t border-rule p-3">
        <label htmlFor="hotel-assistant-question" className="sr-only">Pergunte à IA</label>
        <textarea ref={input} id="hotel-assistant-question" rows={2} maxLength={2000} value={text} onChange={event => setText(event.target.value)}
          placeholder="Ex.: quais quartos tenho livres dia 5 de janeiro?" className="w-full resize-none rounded-control border border-border bg-surface px-3 py-2 text-sm outline-none focus:border-accent focus:ring-2 focus:ring-accent/20"
          onKeyDown={event => { if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) { event.preventDefault(); event.currentTarget.form?.requestSubmit(); } }} />
        <div className="flex items-center justify-between gap-3"><span className="text-[10px] text-fg-3">Revise as respostas. Shift + Enter: nova linha.</span>
          {busy ? <Button size="sm" variant="outline" onClick={cancel}>Interromper</Button> : <Button size="sm" variant="primary" type="submit" disabled={!text.trim()}><Send aria-hidden="true" />Perguntar</Button>}
        </div>
      </form>
    </section>}
    <button ref={launcher} type="button" aria-label={open ? "Recolher assistente de IA" : "Abrir assistente de IA"} aria-expanded={open} aria-haspopup="dialog" aria-controls="hotel-assistant-panel"
      onClick={() => setOpen(value => !value)} className={`${inline ? "min-h-9 min-w-9 px-2.5 md:px-3.5" : "min-h-12 min-w-12 px-3 md:px-4"} inline-flex items-center justify-center gap-2 rounded-full bg-accent font-medium text-on-dark shadow-sheet transition-colors hover:bg-accent-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-accent`}>
      {/* No celular só o ícone, para não cobrir a tela; o nome vem do aria-label. */}
      <MessageCircle aria-hidden="true" className="size-5" /><span className="hidden text-sm md:inline">Assistente IA</span>
    </button>
  </div>;
  return createPortal(content, store.dock ?? document.body);
}
