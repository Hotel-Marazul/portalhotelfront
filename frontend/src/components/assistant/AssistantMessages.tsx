"use client";

import AssistantQuickReply from "./AssistantQuickReply";
import Link from "next/link";
import { ArrowUpRight, Sparkles } from "lucide-react";
import { filterLabel, safeSourceHref, type AssistantReply } from "./assistant-context";

export interface ChatEntry { id: string; role: "user" | "assistant"; text: string; contextLabel: string; reply?: AssistantReply }

export default function AssistantMessages({ messages, busy, onExample }: { messages: ChatEntry[]; busy: boolean; onExample: (value: string) => void }) {
  return <div role="log" aria-label="Conversa com o assistente" aria-live="polite" aria-relevant="additions text" className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 py-4">
    {messages.length === 0 && <div className="flex flex-col items-start gap-3 py-4">
      <span className="grid size-9 place-items-center rounded-control bg-accent-soft text-accent"><Sparkles aria-hidden="true" className="size-4" /></span>
      <h3 className="m-0 text-lg font-semibold">Como posso ajudar?</h3>
      <p className="m-0 text-sm leading-relaxed text-fg-2">Consulte uma reserva, as chegadas e saídas ou informações públicas do hotel. Também posso preparar uma resposta rápida para revisão. Os filtros e a seleção da tela acompanham sua pergunta.</p>
      {["Resuma esta reserva", "Quais reservas chegam amanhã?", "Crie uma resposta rápida de boas-vindas"].map(question =>
        <button key={question} type="button" onClick={() => onExample(question)} className="min-h-10 rounded-control border border-border-soft bg-bg px-3 py-2 text-left text-sm transition-colors hover:bg-muted">{question}</button>)}
    </div>}
    {messages.map(message => <article key={message.id} aria-label={message.role === "user" ? "Sua pergunta" : "Resposta do assistente"} className={message.role === "user" ? "ml-6 rounded-control bg-accent-soft px-3 py-2.5" : "flex flex-col gap-2"}>
      <span className="block text-[11px] text-fg-3">{message.contextLabel}</span>
      <p className="m-0 whitespace-pre-wrap break-words text-sm leading-relaxed">{message.text}</p>
      {message.reply?.quickReplyDraft && <AssistantQuickReply draft={message.reply.quickReplyDraft} />}
      {message.reply && <>
        {filterLabel(message.reply.consultedFilters) && <p className="m-0 text-xs leading-relaxed text-fg-3">Filtros consultados: {filterLabel(message.reply.consultedFilters)}</p>}
        {message.reply.truncated && <p className="m-0 text-xs text-warn-fg">A resposta considera até 25 registros. Refine os filtros para conferir o restante.</p>}
        {message.reply.sources.length > 0 && <div className="flex flex-col gap-1 border-t border-rule pt-2">
          <span className="text-[11px] font-medium text-fg-3">Fontes consultadas</span>
          {message.reply.sources.slice(0, 5).map(source => {
            const href = safeSourceHref(source.href);
            return href && <Link key={source.key} href={href} className="inline-flex min-h-8 items-center justify-between gap-2 rounded-control px-2 py-1 text-xs text-accent hover:bg-muted">
              <span>{source.title}</span><ArrowUpRight aria-hidden="true" className="size-3 shrink-0" />
            </Link>;
          })}
          {message.reply.sources.length > 5 && <span className="text-[11px] text-fg-3">Mais {message.reply.sources.length - 5} registros consultados.</span>}
          <span className="text-[10px] text-fg-3">Consulta em {new Date(message.reply.sources[0].observedAt).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}</span>
        </div>}
      </>}
    </article>)}
    {busy && <p role="status" className="m-0 animate-pulse text-sm text-fg-2">Consultando informações…</p>}
  </div>;
}
