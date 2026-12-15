"use client";

import { useCallback, useEffect, useState } from "react";
import { X } from "lucide-react";
import { api } from "../../services/api";
import { apiErrorMessage } from "../../utils/api-error";
import type { WhatsappAutomaticReply } from "../../types/whatsapp";
import Button from "../ui/Button";
import Textarea from "../ui/Textarea";

// Saudações que o WhatsApp Business envia sozinho: não contam como resposta da recepção.
export default function AutomaticReplies() {
  const [items, setItems] = useState<WhatsappAutomaticReply[] | null>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<{ error: boolean; text: string } | null>(null);

  const load = useCallback(async () => {
    try {
      const response = await api.get<{ items: WhatsappAutomaticReply[] }>("/api/whatsapp/automatic-replies");
      setItems(response.data.items);
    } catch (requestError) {
      setMessage({ error: true, text: apiErrorMessage(requestError, "Não foi possível carregar as mensagens automáticas.") });
    }
  }, []);

  useEffect(() => { void load(); }, [load]);

  const add = async () => {
    if (!text.trim() || busy) return;
    setBusy(true);
    setMessage(null);
    try {
      const response = await api.post<{ tagged: number }>("/api/whatsapp/automatic-replies", { text });
      setText("");
      setMessage({ error: false, text: response.data.tagged > 0
        ? `Cadastrada. ${response.data.tagged.toLocaleString("pt-BR")} mensagem(ns) antiga(s) marcada(s) como automática.`
        : "Cadastrada." });
      await load();
    } catch (requestError) {
      setMessage({ error: true, text: apiErrorMessage(requestError, "Não foi possível cadastrar a mensagem.") });
    } finally {
      setBusy(false);
    }
  };

  const remove = async (id: string) => {
    setBusy(true);
    setMessage(null);
    try {
      await api.delete(`/api/whatsapp/automatic-replies/${id}`);
      await load();
    } catch (requestError) {
      setMessage({ error: true, text: apiErrorMessage(requestError, "Não foi possível remover a mensagem.") });
    } finally {
      setBusy(false);
    }
  };

  return (
    <section aria-labelledby="automaticas-titulo" className="flex flex-col gap-2.5 border-t border-rule pt-3.5">
      <h3 id="automaticas-titulo" className="m-0 text-[14px] font-semibold">Mensagens automáticas</h3>
      <p className="m-0 text-[13px] leading-normal text-fg-2">
        Cole o texto exato da saudação do WhatsApp Business. Quando ela sair pelo celular, a conversa continua aguardando a recepção.
      </p>
      {items && items.length > 0 && (
        <ul className="m-0 flex list-none flex-col gap-1 p-0">
          {items.map((item) => (
            <li key={item.id} className="flex items-center gap-2 rounded-[8px] bg-muted px-2.5 py-1.5 text-[13px]">
              <span className="min-w-0 flex-1 truncate" title={item.text}>{item.text.replace(/\s+/g, " ")}</span>
              <button type="button" disabled={busy} onClick={() => void remove(item.id)} aria-label="Remover mensagem automática"
                className="inline-flex size-6 pointer-coarse:size-10 shrink-0 items-center justify-center rounded-[6px] text-fg-3 hover:bg-bg hover:text-fg disabled:opacity-50">
                <X aria-hidden="true" className="size-3.5" />
              </button>
            </li>
          ))}
        </ul>
      )}
      {items && items.length === 0 && <p className="m-0 text-[13px] text-fg-3">Nenhuma cadastrada.</p>}
      <label htmlFor="automatica-texto" className="sr-only">Texto da mensagem automática</label>
      <Textarea id="automatica-texto" rows={2} maxLength={1000} value={text} onChange={(event) => setText(event.target.value)}
        placeholder="Texto da saudação automática" />
      <Button size="sm" variant="outline" className="self-start" disabled={busy || !text.trim()} onClick={() => void add()}>Cadastrar</Button>
      {message && <p role={message.error ? "alert" : "status"} className={message.error ? "m-0 text-[13px] text-danger" : "m-0 text-[13px] text-accent-700"}>{message.text}</p>}
    </section>
  );
}
