"use client";
import { useState, type FormEvent } from 'react';
import { Plus } from 'lucide-react';
import { useCachedFetch } from '../../hooks/useCachedFetch';
import api from '../../services/api';
import { apiErrorMessage } from '../../utils/api-error';
import { formatCurrency } from '../../utils/format';
import { formatReservationDisplayDate } from '../../utils/reservation';
import type { Category } from '../../utils/models';
import type { RatePlan } from '../../types/rate-plans';
import Button from '../ui/Button';
import Input from '../ui/Input';
import Select from '../ui/Select';
import Field from '../ui/Field';
import Sheet from '../ui/Sheet';
import { toast } from '../ui/Toast';

const meals = [{ value: 'breakfast', label: 'Café da manhã' }, { value: 'half_board', label: 'Meia pensão' }] as const;
const occupancies = [{ value: 'couple', label: 'Casal' }, { value: 'single', label: 'Individual' }] as const;
const dateLabel = (date: string) => formatReservationDisplayDate(date, { day: '2-digit', month: '2-digit', year: 'numeric' });
const empty = () => ({ name: '', billingMode: 'daily' as RatePlan['billingMode'], validFrom: '', validUntil: '', minimumNights: 1, active: true,
  festiveFrom: '', festiveUntil: '', weekendMaxNights: '' });
const key = (categoryId: string, meal: string, occupancy: string) => `${categoryId}:${meal}:${occupancy}`;

export default function RatePlans({ categories, canEdit }: { categories: Category[]; canEdit: boolean }) {
  const plans = useCachedFetch<RatePlan[]>('/api/rate-plans', { cacheKey: 'tarifas:rate-plans' });
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<RatePlan | null>(null);
  const [form, setForm] = useState(empty);
  const [values, setValues] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  function show(plan: RatePlan | null) {
    setEditing(plan); setForm(plan ? { name: plan.name, billingMode: plan.billingMode, validFrom: plan.validFrom ?? '', validUntil: plan.validUntil ?? '', minimumNights: plan.minimumNights, active: plan.active,
      festiveFrom: plan.festiveFrom ?? '', festiveUntil: plan.festiveUntil ?? '', weekendMaxNights: plan.weekendMaxNights ? String(plan.weekendMaxNights) : '' } : empty());
    setValues(Object.fromEntries((plan?.rates ?? []).map(r => [key(r.categoryId,r.mealPlan,r.occupancy), String(r.amount)])));
    setError(null); setOpen(true);
  }
  async function save(event: FormEvent) {
    event.preventDefault(); setError(null);
    const rates = Object.entries(values).filter(([,v]) => v.trim()).map(([k,v]) => {
      const [categoryId,mealPlan,occupancy] = k.split(':');
      return { categoryId, mealPlan, occupancy, amount: Number(v.replace(',','.')) };
    });
    if (!rates.length || rates.some(r => !Number.isFinite(r.amount) || r.amount <= 0)) { setError('Preencha ao menos um valor válido.'); return; }
    if (form.billingMode === 'daily' && Boolean(form.festiveFrom) !== Boolean(form.festiveUntil)) { setError('Informe o início e o fim do período das festas, ou deixe os dois em branco.'); return; }
    setSaving(true);
    try {
      const isPackage = form.billingMode === 'package';
      const body = { name: form.name, billingMode: form.billingMode, validFrom: isPackage ? form.validFrom : null, validUntil: isPackage ? form.validUntil : null,
        minimumNights: form.billingMode === 'package' ? 1 : form.minimumNights, active: form.active, rates,
        festiveFrom: isPackage ? null : form.festiveFrom || null, festiveUntil: isPackage ? null : form.festiveUntil || null,
        weekendMaxNights: isPackage || !form.weekendMaxNights ? null : Number(form.weekendMaxNights),
        ...(editing ? { version: editing.version } : {}) };
      if (editing) await api.put(`/api/rate-plans/${editing.id}`,body);
      else await api.post('/api/rate-plans',body);
      plans.refetch(); setOpen(false); toast.success('Tarifa salva.');
    } catch (err) { setError(apiErrorMessage(err,'Não foi possível salvar a tarifa.')); }
    finally { setSaving(false); }
  }
  return <section aria-labelledby="rate-plans-title" className="flex flex-col gap-3 rounded-block border border-rule p-4">
    <div className="flex items-start justify-between gap-3">
      <div><h2 id="rate-plans-title" className="m-0 text-[15px] font-semibold">Tarifas especiais e pacotes</h2>
        <p className="mt-1 mb-0 text-[13px] text-fg-3">Crie valores para Ano Novo, Carnaval e outras datas.</p></div>
      {canEdit && <Button size="sm" variant="outline" onClick={() => show(null)}><Plus aria-hidden="true" />Nova tarifa</Button>}
    </div>
    {plans.loading && !plans.data && <p role="status" className="text-sm text-fg-3">Carregando tarifas…</p>}
    {plans.error && <div role="alert" className="text-sm text-danger">Não foi possível carregar as tarifas. <Button size="sm" onClick={plans.refetch}>Tentar novamente</Button></div>}
    {plans.data?.length === 0 && <p className="m-0 py-3 text-[13px] text-fg-3">Nenhuma tarifa especial cadastrada. Comece com uma diária especial ou um pacote com preço fechado.</p>}
    {plans.data?.map(plan => <article key={plan.id} className="flex items-start justify-between gap-3 border-t border-rule pt-3">
      <div className="min-w-0"><h3 className="m-0 text-sm font-medium">{plan.name} {!plan.active && <span className="text-fg-3">· Desativada</span>}</h3>
        <p className="my-1 text-xs text-fg-2">{plan.billingMode === 'package' && plan.validFrom && plan.validUntil ? `Pacote fechado · ${dateLabel(plan.validFrom)} a ${dateLabel(plan.validUntil)}` : 'Diária especial · a recepção escolhe na reserva'}</p>
        {plan.minimumNights > 1 && <p className="my-1 text-xs text-fg-3">Mínimo de {plan.minimumNights} noites</p>}
        {plan.billingMode === 'daily' && (plan.festiveFrom || plan.weekendMaxNights) && <p className="my-1 text-xs text-fg-3">
          WhatsApp cota {[plan.festiveFrom && plan.festiveUntil ? `com entrada de ${dateLabel(plan.festiveFrom)} a ${dateLabel(plan.festiveUntil)}` : null,
            plan.weekendMaxNights ? `em fim de semana de até ${plan.weekendMaxNights} diárias` : null].filter(Boolean).join(' e ')}</p>}
        <p className="m-0 text-xs text-fg-3">{plan.rates.length} valores · a partir de {formatCurrency(Math.min(...plan.rates.map(r=>r.amount)))}{plan.billingMode === 'daily' ? ' / noite' : ' pelo pacote'}</p>
      </div>
      {canEdit && <Button size="sm" variant="ghost" aria-label={`Editar ${plan.name}`} onClick={()=>show(plan)}>Editar</Button>}
    </article>)}
    {canEdit && <Sheet open={open} onOpenChange={v=>{if(!saving)setOpen(v);}} size="lg" title={editing ? 'Editar tarifa' : 'Nova tarifa especial ou pacote'}
      description="Cadastre os valores por categoria e alimentação. Só o pacote tem datas."
      footer={<><Button variant="outline" disabled={saving} onClick={()=>setOpen(false)}>Cancelar</Button><Button type="submit" form="rate-plan-form" variant="primary" disabled={saving}>{saving?'Salvando…':'Salvar tarifa'}</Button></>}>
      <form id="rate-plan-form" onSubmit={save} className="flex flex-col gap-5">
        <fieldset disabled={saving} className="m-0 flex min-w-0 flex-col gap-4 border-0 p-0">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <Field label="Nome da tarifa" required><Input value={form.name} maxLength={100} minLength={2} placeholder="Ex.: Ano Novo 2027" onChange={e=>setForm({...form,name:e.target.value})} /></Field>
            <Field label="Forma de cobrança"><Select value={form.billingMode} onChange={e=>setForm({...form,billingMode:e.target.value as RatePlan['billingMode']})}><option value="daily">Diária especial</option><option value="package">Pacote fechado</option></Select></Field>
            {form.billingMode==='package' && <Field label="Entrada do pacote" required><Input type="date" value={form.validFrom} onChange={e=>setForm({...form,validFrom:e.target.value})}/></Field>}
            {form.billingMode==='package' && <Field label="Saída do pacote" required><Input type="date" min={form.validFrom || undefined} value={form.validUntil} onChange={e=>setForm({...form,validUntil:e.target.value})}/></Field>}
            {form.billingMode==='daily' && <Field label="Mínimo de noites"><Input type="number" min={1} max={365} value={form.minimumNights} onChange={e=>setForm({...form,minimumNights:Number(e.target.value)})}/></Field>}
            {form.billingMode==='daily' && <Field label="Fim de semana de até (diárias)" hint="Com sexta ou sábado. Em branco: não vale para fim de semana."><Input type="number" min={1} max={14} placeholder="Ex.: 3" value={form.weekendMaxNights} onChange={e=>setForm({...form,weekendMaxNights:e.target.value})}/></Field>}
            {form.billingMode==='daily' && <Field label="Festas: entrada a partir de" hint="Entrada neste período usa esta tarifa na estadia inteira."><Input type="date" value={form.festiveFrom} onChange={e=>setForm({...form,festiveFrom:e.target.value})}/></Field>}
            {form.billingMode==='daily' && <Field label="Festas: entrada até"><Input type="date" min={form.festiveFrom || undefined} value={form.festiveUntil} onChange={e=>setForm({...form,festiveUntil:e.target.value})}/></Field>}
            {editing && <Field label="Situação"><Select value={String(form.active)} onChange={e=>setForm({...form,active:e.target.value==='true'})}><option value="true">Ativa</option><option value="false">Desativada</option></Select></Field>}
          </div>
          <div className="rounded-block bg-bg p-3 text-[13px] text-fg-2">{form.billingMode==='package'?'Informe o valor total para o período exato do pacote.':'Informe o valor por noite. Na reserva, a recepção escolhe esta tarifa. O período das festas e o fim de semana só dizem quando o agente do WhatsApp a oferece.'} Adicionais por idade continuam seguindo as regras cadastradas.</div>
          <div><h3 className="m-0 text-sm font-semibold">{form.billingMode==='package'?'Preço fechado por acomodação':'Valor da diária por acomodação'}</h3><p className="mt-1 text-xs text-fg-3">Deixe em branco as opções que não serão oferecidas nesta tarifa.</p></div>
          {categories.filter(c=>c.active!==false).map(category=><section key={category.id} className="flex flex-col gap-3 border-t border-rule pt-3">
            <h4 className="m-0 text-sm font-semibold">{category.name}</h4>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">{meals.flatMap(meal=>occupancies.map(occupancy=>{
              const k=key(category.id,meal.value,occupancy.value);
              return <Field key={k} label={`${meal.label} · ${occupancy.label}`}><Input aria-label={`${category.name} · ${meal.label} · ${occupancy.label}`} type="number" min="0.01" max="1000000" step="0.01" placeholder="Não oferecido" value={values[k]??''} onChange={e=>setValues({...values,[k]:e.target.value})}/></Field>;
            }))}</div>
          </section>)}
        </fieldset>
        {error && <p role="alert" className="m-0 text-sm text-danger">{error}</p>}
      </form>
    </Sheet>}
  </section>;
}
