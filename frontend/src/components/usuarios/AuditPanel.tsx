"use client";

import { useMemo, useState } from "react";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useCachedFetch } from "../../hooks/useCachedFetch";
import Button from "../ui/Button";
import Segmented from "../ui/Segmented";
import Select from "../ui/Select";
import StatusChip, { type ChipTone } from "../ui/StatusChip";
import { cx } from "../ui/cx";
import {
  AUDIT_ACTION_LABELS, describeAuditEvent, periodRange, summarizeUserAgent,
  type AuditAction, type AuditPage, type ManagedUser,
} from "./usuarios-data";

const PAGE_SIZE = 25;
const PERIODS = [
  { value: "7", label: "7 dias" },
  { value: "30", label: "30 dias" },
  { value: "92", label: "92 dias" },
] as const;
type Period = (typeof PERIODS)[number]["value"];

const thClass = "sticky top-0 z-[1] bg-surface py-2 pr-3 text-left text-xs font-medium text-fg-3";
const wideOnly = "max-[899px]:hidden";

const ACTION_TONES: Partial<Record<AuditAction, ChipTone>> = {
  login_failed: "warn",
  user_deactivated: "danger",
  payment_reversed: "danger",
  category_price_changed: "accent",
  pricing_rule_changed: "accent",
  rate_plan_changed: "accent",
  expense_voided: "danger",
  consumption_item_changed: "accent",
  hotel_rules_changed: "accent",
};

const when = (iso: string) => new Date(iso).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

// Histórico de acessos e mudanças sensíveis: filtros por tipo, pessoa e período, 25 por página.
export default function AuditPanel() {
  const [action, setAction] = useState<AuditAction | "">("");
  const [userId, setUserId] = useState("");
  const [period, setPeriod] = useState<Period>("30");
  const [offset, setOffset] = useState(0);
  const users = useCachedFetch<ManagedUser[]>("/api/users", { cacheKey: "usuarios:list" });

  const url = useMemo(() => {
    const { from, to } = periodRange(Number(period));
    const params = new URLSearchParams({ from, to, limit: String(PAGE_SIZE), offset: String(offset) });
    if (action) params.set("action", action);
    if (userId) params.set("userId", userId);
    return `/api/audit-events?${params.toString()}`;
  }, [action, userId, period, offset]);
  const page = useCachedFetch<AuditPage>(url, { cacheKey: `usuarios:audit:${url}` });

  const resetTo = <T,>(setter: (value: T) => void) => (value: T) => { setter(value); setOffset(0); };
  const total = page.data?.total ?? 0;
  const first = total === 0 ? 0 : offset + 1;
  const last = Math.min(offset + PAGE_SIZE, total);

  return (
    <section aria-label="Histórico" className="flex min-h-0 flex-1 flex-col gap-4">
      <div className="flex shrink-0 flex-wrap items-end gap-3">
        <label className="flex min-w-[200px] flex-col gap-1.5 text-xs font-medium text-fg-3">
          Tipo
          <Select value={action} onChange={(event) => resetTo(setAction)(event.target.value as AuditAction | "")}>
            <option value="">Todos</option>
            {(Object.keys(AUDIT_ACTION_LABELS) as AuditAction[]).map((key) => (
              <option key={key} value={key}>{AUDIT_ACTION_LABELS[key]}</option>
            ))}
          </Select>
        </label>
        <label className="flex min-w-[200px] flex-col gap-1.5 text-xs font-medium text-fg-3">
          Pessoa
          <Select value={userId} onChange={(event) => resetTo(setUserId)(event.target.value)}>
            <option value="">Todas</option>
            {(users.data ?? []).map((user) => <option key={user.id} value={user.id}>{user.name}</option>)}
          </Select>
        </label>
        <Segmented label="Período" value={period} onChange={resetTo(setPeriod)} options={PERIODS.map((item) => ({ ...item }))} />
      </div>

      {page.error && !page.data ? (
        <div role="alert" className="flex items-center gap-3 rounded-block bg-danger-bg px-4 py-3 text-[13px] text-danger">
          Não foi possível carregar o histórico.
          <Button size="sm" variant="outline" onClick={page.refetch}>Tentar de novo</Button>
        </div>
      ) : (
        <div className="min-h-0 flex-1 overflow-y-auto">
          <table className="w-full border-collapse" aria-label="Histórico de acessos e mudanças" aria-busy={page.loading}>
            <thead>
              <tr>
                <th scope="col" className={thClass}>Quando</th>
                <th scope="col" className={thClass}>Quem</th>
                <th scope="col" className={thClass}>O quê</th>
                <th scope="col" className={cx(thClass, wideOnly)}>Detalhe</th>
                <th scope="col" className={cx(thClass, wideOnly)}>De onde</th>
              </tr>
            </thead>
            <tbody>
              {page.loading && !page.data && <tr><td colSpan={5} className="py-6 text-fg-3">Carregando…</td></tr>}
              {page.data && page.data.items.length === 0 && (
                <tr><td colSpan={5} className="py-6 text-fg-3">Nada registrado nesse período.</td></tr>
              )}
              {page.data?.items.map((event) => {
                const detail = describeAuditEvent(event);
                return (
                  <tr key={event.id} className="border-t border-rule align-top">
                    <td className="py-2.5 pr-3 font-mono text-[13px] whitespace-nowrap text-fg-2">{when(event.occurredAt)}</td>
                    <td className="py-2.5 pr-3 text-[13px]">{event.actor?.name ?? event.actor?.email ?? "—"}</td>
                    <td className="py-2.5 pr-3">
                      <span className="flex flex-col items-start gap-1">
                        <StatusChip tone={ACTION_TONES[event.action] ?? "neutral"}>{AUDIT_ACTION_LABELS[event.action] ?? event.action}</StatusChip>
                        {detail && <span className="text-xs text-fg-3 min-[900px]:hidden">{detail}</span>}
                      </span>
                    </td>
                    <td className={cx("py-2.5 pr-3 text-[13px] text-fg-2", wideOnly)}>{detail || "—"}</td>
                    <td className={cx("py-2.5 text-[13px] text-fg-3", wideOnly)}>
                      <span className="font-mono">{event.ip ?? "—"}</span>
                      <span className="block text-xs">{summarizeUserAgent(event.userAgent)}</span>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <footer className="flex shrink-0 items-center justify-between gap-3 text-[13px] text-fg-3">
        <span>
          {page.data ? <><span className="font-mono">{first}–{last}</span> de <span className="font-mono">{total}</span></> : " "}
        </span>
        <span className="flex gap-2">
          <Button size="sm" variant="outline" disabled={offset === 0 || page.loading} onClick={() => setOffset(Math.max(0, offset - PAGE_SIZE))}>
            <ChevronLeft aria-hidden="true" />Mais recentes
          </Button>
          <Button size="sm" variant="outline" disabled={last >= total || page.loading} onClick={() => setOffset(offset + PAGE_SIZE)}>
            Mais antigos<ChevronRight aria-hidden="true" />
          </Button>
        </span>
      </footer>
    </section>
  );
}
