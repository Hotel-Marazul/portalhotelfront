"use client";

import { Sparkles } from "lucide-react";
import AssistantCards from "./AssistantCards";
import type { AssistantReply } from "./assistant-context";

export interface ChatEntry { id: string; role: "user" | "assistant"; text: string; contextLabel: string; reply?: AssistantReply }

const EXAMPLES = ["Quais quartos tenho livres amanhã?", "Quem chega hoje?", "Quando é a reserva da Maria?"];

export default function AssistantMessages({ messages, busy, onExample }: { messages: ChatEntry[]; busy: boolean; onExample: (value: string) => void }) {
  return <div role="log" aria-label="Conversa com o assistente" aria-live="polite" aria-relevant="additions text" className="flex min-h-0 flex-1 flex-col gap-4 overflow-y-auto px-4 py-4">
    {messages.length === 0 && <div className="flex flex-col items-start gap-3 py-4">
      <span className="grid size-9 place-items-center rounded-control bg-accent-soft text-accent"><Sparkles aria-hidden="true" className="size-4" /></span>
      <h3 className="m-0 text-lg font-semibold">Como posso ajudar?</h3>
      <p className="m-0 text-sm leading-relaxed text-fg-2">Pergunte quais quartos estão livres numa data, o movimento de um dia ou a reserva de um hóspede. Eu só consulto: para reservar, use o botão Nova reserva que aparece na resposta.</p>
      {EXAMPLES.map(question =>
        <button key={question} type="button" onClick={() => onExample(question)} className="min-h-10 rounded-control border border-border-soft bg-bg px-3 py-2 text-left text-sm transition-colors hover:bg-muted">{question}</button>)}
    </div>}
    {messages.map(message => <article key={message.id} aria-label={message.role === "user" ? "Sua pergunta" : "Resposta do assistente"} className={message.role === "user" ? "ml-6 rounded-control bg-accent-soft px-3 py-2.5" : "flex flex-col gap-2"}>
      <span className="block text-[11px] text-fg-3">{message.contextLabel}</span>
      <p className="m-0 whitespace-pre-wrap break-words text-sm leading-relaxed">{message.text}</p>
      {message.reply && message.reply.cards.length > 0 && <AssistantCards cards={message.reply.cards} />}
    </article>)}
    {busy && <p role="status" className="m-0 animate-pulse text-sm text-fg-2">Consultando o sistema…</p>}
  </div>;
}
