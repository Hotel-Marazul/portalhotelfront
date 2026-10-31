"use client";

import { useEffect, useId, useState, type KeyboardEvent } from 'react';
import { api } from '../../services/api';
import { slashToken, type QuickReply, type SlashToken } from './quick-replies';

export function useQuickReplyMenu(text: string, onPick: (reply: QuickReply, token: SlashToken) => void, disabled: boolean) {
  const [cursor, setCursor] = useState(0);
  const [closed, setClosed] = useState<string | null>(null);
  const token = slashToken(text, cursor);
  const open = !disabled && Boolean(token) && closed !== `${text}:${cursor}`;
  const [result, setResult] = useState<{ items: QuickReply[]; search: string; loading: boolean; error: boolean }>({ items: [], search: '', loading: false, error: false });
  const [selected, setSelected] = useState(0);
  const [retry, setRetry] = useState(0);
  const listId = useId();
  const search = token?.search ?? '';
  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      setResult({ items: [], search, loading: true, error: false });
      setSelected(0);
      try {
        const response = await api.get<{ items: QuickReply[] }>('/api/whatsapp/quick-replies', { params: { search }, signal: controller.signal });
        if (!cancelled) setResult({ items: response.data.items, search, loading: false, error: false });
      } catch { if (!cancelled) setResult({ items: [], search, loading: false, error: true }); }
    }, 150);
    return () => { cancelled = true; clearTimeout(timer); controller.abort(); };
  }, [search, open, retry]);
  const items = result.search === search ? result.items : [];
  const loading = result.loading || result.search !== search;
  const pick = (reply: QuickReply) => {
    if (!token) return;
    setClosed(`${text}:${cursor}`);
    onPick(reply, token);
  };
  const onKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (!open || event.nativeEvent.isComposing) return false;
    if (!['ArrowUp', 'ArrowDown', 'Enter', 'Escape'].includes(event.key)) return false;
    event.preventDefault();
    if (event.key === 'Escape') setClosed(`${text}:${cursor}`);
    else if (event.key === 'Enter') { if (!loading && items[selected]) pick(items[selected]); }
    else setSelected(current => items.length ? (current + (event.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length : 0);
    return true;
  };
  const menu = open ? (
    <section aria-label="Respostas rápidas" className="max-h-60 overflow-y-auto rounded-control border border-accent-200 bg-surface p-2">
      <p className="m-0 px-2 py-1 text-xs text-fg-2">Respostas prontas · ↑ ↓ escolher · Enter inserir · Esc fechar</p>
      {loading && <p role="status" className="p-2 text-sm">Buscando modelos…</p>}
      {result.error && <p role="alert" className="p-2 text-sm text-danger">Não foi possível buscar. <button type="button" onClick={() => setRetry(r => r + 1)} className="underline">Tentar novamente</button></p>}
      {!loading && !result.error && !items.length && <p role="status" className="p-2 text-sm text-fg-2">Nenhuma resposta pronta encontrada. Cadastre na Base do hotel.</p>}
      <div id={listId} role="listbox" aria-label="Modelos de resposta">
        {items.map((item, index) => <button key={item.id} id={`${listId}-${index}`} type="button" role="option" aria-selected={index === selected} onMouseDown={e => e.preventDefault()} onClick={() => pick(item)} className={`flex w-full flex-col gap-1 rounded-control p-2 text-left text-sm ${index === selected ? 'bg-accent-50' : 'hover:bg-bg'}`}>
          <span><span className="font-mono text-accent-700">/{item.shortcut}</span> · {item.title}</span>
          <span className="line-clamp-2 text-xs text-fg-2">{item.body}</span>
        </button>)}
      </div>
    </section>
  ) : null;
  return { menu, onKeyDown, setCursor, onInput: (position: number) => { setCursor(position); setClosed(null); }, open, listId, activeId: open && items[selected] ? `${listId}-${selected}` : undefined };
}
