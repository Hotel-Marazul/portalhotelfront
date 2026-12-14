"use client";
import { useCachedFetch } from '../../hooks/useCachedFetch';
import type { RatePlan } from '../../types/rate-plans';
import Field from '../ui/Field';
import Select from '../ui/Select';
import Button from '../ui/Button';
const dayMonth = (date: string | null) => date ? `${date.slice(8,10)}/${date.slice(5,7)}` : '—';
/** Texto do pacote bloqueado: as únicas datas em que ele pode ser escolhido. */
export function periodLabel(p: Pick<RatePlan,'validFrom'|'validUntil'>) {
  return `pacote só com entrada ${dayMonth(p.validFrom)} e saída ${dayMonth(p.validUntil)}`;
}
export type RatePlanSelection = { id: string; version: number; name?: string; billingMode?: 'daily' | 'package' } | null;
export default function RatePlanSelect({ value, onChange, checkIn, checkOut, mealPlan, categoryId, disabled }: {
  value: RatePlanSelection; onChange: (value: RatePlanSelection) => void;
  checkIn?: string | null; checkOut?: string | null; mealPlan: string; categoryId?: string; disabled?: boolean;
}) {
  const plans = useCachedFetch<RatePlan[]>('/api/rate-plans', { cacheKey: 'reservation:rate-plans' });
  const offered = (plans.data ?? []).filter(p => p.active && p.rates.some(r => r.mealPlan===mealPlan && (!categoryId || r.categoryId===categoryId)));
  // Diária especial vale em qualquer data (a recepção decide). Só o pacote tem entrada e saída fixas.
  const fitsDates = (p: RatePlan) => p.billingMode!=='package' || !checkIn || !checkOut || (checkIn===p.validFrom && checkOut===p.validUntil);
  const options = offered.filter(fitsDates);
  // Pacote fora das datas continua visível, bloqueado, para a recepção saber que ele existe.
  const outside = offered.filter(p => !fitsDates(p));
  const selected = value ? `${value.id}:${value.version}` : '';
  const hasSelected = options.some(p=>`${p.id}:${p.version}`===selected);
  return <Field label="Tarifa da reserva" hint="Escolha a tarifa padrão ou uma tarifa especial. A diária especial vale em qualquer data; o pacote, só nas datas dele.">
    <Select value={selected} disabled={disabled || plans.loading} onChange={e=>{
      const plan=options.find(p=>`${p.id}:${p.version}`===e.target.value);
      onChange(plan ? { id:plan.id,version:plan.version,name:plan.name,billingMode:plan.billingMode } : null);
    }}>
      <option value="">Tarifa padrão da categoria</option>
      {value && !hasSelected && <option value={selected}>{value.name ?? 'Tarifa salva'} · confira disponibilidade / versão</option>}
      {options.map(p=><option key={p.id} value={`${p.id}:${p.version}`}>{p.name} · {p.billingMode==='package'?'Pacote fechado':'Diária especial'}</option>)}
      {outside.map(p=><option key={p.id} value={`outside:${p.id}`} disabled>{p.name} · {periodLabel(p)}</option>)}
    </Select>
    <Button size="sm" variant="ghost" disabled={disabled || plans.loading} onClick={plans.refetch}>Atualizar tarifas</Button>
    {plans.error && <p role="alert" className="m-0 text-xs text-danger">Não foi possível carregar as tarifas. <Button size="sm" onClick={plans.refetch}>Tentar novamente</Button></p>}
  </Field>;
}
