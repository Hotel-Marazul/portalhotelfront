"use client";

import { Kpi, KpiRow, type KpiStatus } from "../ui/Kpi";
import { brl, type FinanceSummary } from "./financeiro-data";

interface SummaryKpisProps {
  summary: FinanceSummary | null;
  status: KpiStatus;
}

const count = (value: number, one: string, many: string) => `${value} ${value === 1 ? one : many}`;

// Faixa de números da temporada. Recebido conta pela reserva (check-in na temporada), não pela data do pagamento.
export default function SummaryKpis({ summary, status }: SummaryKpisProps) {
  const expenses = summary?.expenses;
  const balance = summary?.balance ?? 0;
  return (
    <KpiRow>
      <Kpi
        label="Recebido das reservas"
        status={status}
        value={<span className="font-mono">{brl(summary?.received ?? 0)}</span>}
      />
      <Kpi label="Despesas pagas" status={status} value={<span className="font-mono">{brl(expenses?.paid ?? 0)}</span>} />
      <Kpi
        label="Saldo"
        status={status}
        value={<span className={balance < 0 ? "font-mono text-danger" : "font-mono"}>{brl(balance)}</span>}
      />
      <Kpi label="A receber" status={status} value={<span className="font-mono">{brl(summary?.receivable ?? 0)}</span>} />
      <Kpi
        label={`A pagar · ${count(expenses?.openCount ?? 0, "boleto", "boletos")}`}
        status={status}
        value={<span className="font-mono">{brl(expenses?.open ?? 0)}</span>}
      />
      <Kpi
        label={`Vencidas · ${count(expenses?.overdueCount ?? 0, "boleto", "boletos")}`}
        status={status}
        value={<span className={(expenses?.overdue ?? 0) > 0 ? "font-mono text-danger" : "font-mono"}>{brl(expenses?.overdue ?? 0)}</span>}
      />
    </KpiRow>
  );
}
