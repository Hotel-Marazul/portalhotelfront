"use client";

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api } from '../../../services/api';
import { useCurrentUser } from '../../../hooks/useCurrentUser';
import Button from '../../../components/ui/Button';
import Sheet from '../../../components/ui/Sheet';
import type { QuickReply, HotelFact } from '../../../components/whatsapp/quick-replies';
import { canManage } from '../../../config/navigation';

const field = 'min-h-9 w-full rounded-control border border-border bg-surface px-3 py-2 text-sm';
const variables = ['nome', 'quarto', 'entrada', 'saida', 'endereco', 'link_mapa', 'chave_pix', 'horario_entrada', 'horario_saida'];
const factKeys = ['endereco', 'link_mapa', 'chave_pix', 'horario_entrada', 'horario_saida'];
type Editor = { kind: 'reply'; value: QuickReply | null } | { kind: 'fact'; value: HotelFact | null };
function message(error: unknown) {
  const response = (error as { response?: { status: number; data?: { message?: string; issues?: { formErrors?: string[]; fieldErrors?: Record<string, string[]> } } } }).response;
  if (response?.status === 409) return 'Este registro mudou ou a chave já existe. Recarregue a lista antes de tentar novamente.';
  const issues = response?.data?.issues;
  return [...(issues?.formErrors ?? []), ...Object.values(issues?.fieldErrors ?? {}).flat()].join(' ') || response?.data?.message || 'Não foi possível carregar a Base do hotel.';
}

export default function HotelKnowledgePage() {
  const { user, status } = useCurrentUser();
  const admin = canManage(user?.role);
  const [kind, setKind] = useState<'reply' | 'fact'>('reply');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [replyRows, setReplyRows] = useState<QuickReply[]>([]);
  const [factRows, setFactRows] = useState<HotelFact[]>([]);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [refresh, setRefresh] = useState(0);
  const [editor, setEditor] = useState<Editor | null>(null);
  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const load = useCallback(async (signal: AbortSignal) => {
    setLoading(true);
    setError('');
    try {
      const response = await api.get<{ items: QuickReply[] | HotelFact[]; hasMore: boolean }>(`/api/whatsapp/${kind === 'reply' ? 'quick-replies' : 'hotel-knowledge'}`, { params: { page, search, includeInactive: admin ? '1' : '0' }, signal });
      if (!signal.aborted) {
        if (kind === 'reply') setReplyRows(response.data.items as QuickReply[]);
        else setFactRows(response.data.items as HotelFact[]);
        setHasMore(response.data.hasMore);
      }
    } catch (requestError) { if (!signal.aborted) setError(message(requestError)); }
    finally { if (!signal.aborted) setLoading(false); }
  }, [kind, page, search, admin]);
  useEffect(() => {
    if (status !== 'ready') return;
    const controller = new AbortController();
    const timer = setTimeout(() => void load(controller.signal), 200);
    return () => { clearTimeout(timer); controller.abort(); };
  }, [load, refresh, status]);
  const save = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!editor || !admin || saving) return;
    const form = new FormData(event.currentTarget);
    const common = { title: String(form.get('title') ?? ''), active: form.get('active') === 'on' };
    const body = editor.kind === 'reply'
      ? { ...common, shortcut: String(form.get('shortcut')), body: String(form.get('body')) }
      : { ...common, key: String(form.get('key')), value: String(form.get('value')), visibility: String(form.get('visibility')) };
    const path = `/api/whatsapp/${editor.kind === 'reply' ? 'quick-replies' : 'hotel-knowledge'}`;
    setSaving(true);
    setSaveError('');
    try {
      if (editor.value) await api.put(`${path}/${editor.value.id}`, { ...body, version: editor.value.version });
      else await api.post(path, body);
      setEditor(null);
      setRefresh(value => value + 1);
    } catch (requestError) { setSaveError(message(requestError)); }
    finally { setSaving(false); }
  };
  const rows = kind === 'reply' ? replyRows : factRows;
  return (
    <div className="flex min-h-0 flex-1 flex-col gap-5 overflow-y-auto p-5 max-[599px]:p-3">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div><h1 className="m-0 text-xl font-semibold">Base do hotel</h1><p className="mt-1 mb-0 max-w-2xl text-sm text-fg-2">Informações verificadas e respostas prontas. Na conversa, digite / para escolher um modelo e revisar antes de enviar.</p></div>
        {admin && <Button variant="primary" onClick={() => { setSaveError(''); setEditor(kind === 'reply' ? { kind: 'reply', value: null } : { kind: 'fact', value: null }); }}>{kind === 'reply' ? 'Nova resposta pronta' : 'Nova informação'}</Button>}
      </header>
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-rule pb-3">
        <div role="group" aria-label="Conteúdo da base" className="flex gap-1 rounded-control bg-muted p-1">
          {(['reply', 'fact'] as const).map(value => <button key={value} type="button" aria-pressed={kind === value} onClick={() => { setKind(value); setPage(1); }} className={`min-h-8 rounded-control px-3 text-sm ${kind === value ? 'bg-surface font-medium' : 'text-fg-2'}`}>{value === 'reply' ? 'Respostas prontas' : 'Informações do hotel'}</button>)}
        </div>
        <label className="flex items-center gap-2 text-xs text-fg-2">Buscar<input type="search" value={search} maxLength={100} onChange={event => { setSearch(event.target.value); setPage(1); }} className={field} /></label>
      </div>
      {kind === 'fact' && <p className="m-0 border-l-2 border-accent-200 pl-3 text-[13px] text-fg-2">Preço, disponibilidade e status de reservas vêm dos cadastros operacionais. Não cadastre senhas ou credenciais. Informações internas não são enviadas à IA nem ao hóspede.</p>}
      {!admin && <p className="m-0 text-xs text-fg-2">Só o gerente pode editar a Base do hotel.</p>}
      {status === 'error' && <p role="alert" className="text-danger">Não foi possível verificar sua permissão. Recarregue a página.</p>}
      {error ? <p role="alert" className="text-sm text-danger">{error} <button type="button" onClick={() => setRefresh(v => v + 1)} className="underline">Tentar novamente</button></p>
        : loading ? <p role="status" className="text-sm text-fg-2">Carregando…</p>
        : !rows.length ? <p role="status" className="py-6 text-sm text-fg-2">{search ? 'Nenhum resultado para esta busca.' : 'Nenhum conteúdo cadastrado. As informações aparecerão aqui depois que o gerente salvar.'}</p>
        : <div className="overflow-x-auto"><table className="w-full border-collapse text-left text-sm">
          <thead><tr className="border-b border-border text-xs text-fg-2"><th className="p-3 pl-0">{kind === 'reply' ? 'Atalho e modelo' : 'Informação'}</th><th className="p-3">Conteúdo</th><th className="p-3">Situação</th>{admin && <th className="p-3"><span className="sr-only">Editar</span></th>}</tr></thead>
          <tbody>{rows.map(row => <tr key={row.id} className="border-b border-rule align-top">
            <th scope="row" className="p-3 pl-0 font-normal"><strong className="block font-medium">{row.title}</strong><span className="font-mono text-xs text-accent-700">{'shortcut' in row ? `/${row.shortcut}` : row.key}</span></th>
            <td className="max-w-md p-3"><p className="m-0 whitespace-pre-wrap break-words">{'body' in row ? row.body : row.value}</p><time className="mt-1 block text-xs text-fg-3">Atualizado em {new Date(row.updatedAt).toLocaleString('pt-BR')}</time></td>
            <td className="p-3 text-xs">{row.active ? 'Ativo' : 'Desativado'}{'visibility' in row && <span className="mt-1 block text-fg-2">{row.visibility === 'internal' ? 'Interno · só gerente' : 'Público · atendimento e IA'}</span>}</td>
            {admin && <td className="p-3"><Button size="sm" onClick={() => { setSaveError(''); setEditor('shortcut' in row ? { kind: 'reply', value: row } : { kind: 'fact', value: row }); }}>Editar</Button></td>}
          </tr>)}</tbody>
        </table></div>}
      <div className="flex items-center justify-end gap-3 text-xs"><Button size="sm" disabled={page === 1 || loading} onClick={() => setPage(v => v - 1)}>Anterior</Button><span>Página {page}</span><Button size="sm" disabled={!hasMore || loading || Boolean(error)} onClick={() => setPage(v => v + 1)}>Próxima</Button></div>
      <Sheet open={Boolean(editor)} onOpenChange={open => { if (!open && !saving) setEditor(null); }} title={editor?.kind === 'reply' ? 'Resposta pronta' : 'Informação do hotel'} description="Salve apenas informações verificadas. A recepção revisa toda resposta antes do envio.">
        {editor && <form key={editor.value?.id ?? editor.kind} onSubmit={event => void save(event)} className="flex flex-col gap-4 p-5">
          <label className="flex flex-col gap-1 text-sm">Título<input name="title" required maxLength={100} defaultValue={editor.value?.title ?? ''} className={field} /></label>
          {editor.kind === 'reply' ? <>
            <label className="flex flex-col gap-1 text-sm">Atalho<input name="shortcut" required minLength={2} maxLength={41} placeholder="/confirmacao" defaultValue={editor.value?.shortcut ?? ''} className={field} /></label>
            <label className="flex flex-col gap-1 text-sm">Texto da resposta<textarea name="body" required maxLength={4000} rows={7} defaultValue={editor.value?.body ?? ''} className={field} /></label>
            <p className="m-0 text-xs leading-relaxed text-fg-2">Variáveis permitidas: {variables.map(v => `{${v}}`).join(', ')}. Datas e quarto exigem seleção de reserva. Campos ausentes serão pedidos na prévia.</p>
          </> : <>
            <label className="flex flex-col gap-1 text-sm">Chave<input name="key" required minLength={2} maxLength={60} list="hotel-fact-keys" defaultValue={editor.value?.key ?? ''} className={field} /><datalist id="hotel-fact-keys">{factKeys.map(key => <option key={key} value={key} />)}</datalist></label>
            <label className="flex flex-col gap-1 text-sm">Informação<textarea name="value" required maxLength={2000} rows={5} defaultValue={editor.value?.value ?? ''} className={field} /></label>
            <label className="flex flex-col gap-1 text-sm">Visibilidade<select name="visibility" defaultValue={editor.value?.visibility ?? 'public'} className={field}><option value="public">Público · pode ser usado no atendimento e pela IA</option><option value="internal">Interno · somente gerente</option></select></label>
          </>}
          <label className="flex min-h-9 items-center gap-2 text-sm"><input name="active" type="checkbox" defaultChecked={editor.value?.active ?? true} />Ativo</label>
          {saveError && <p role="alert" className="m-0 text-sm text-danger">{saveError}</p>}
          <div className="flex justify-end gap-2"><Button disabled={saving} onClick={() => setEditor(null)}>Cancelar</Button><Button type="submit" variant="primary" disabled={saving}>{saving ? 'Salvando…' : 'Salvar'}</Button></div>
        </form>}
      </Sheet>
    </div>
  );
}
