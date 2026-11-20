"use client";

import { Kpi, KpiRow, type KpiStatus } from "../ui/Kpi";
import { brl, type FinanceSummary } from "./financeiro-data";

interface SummaryKpisProps {
  summary: FinanceSummary | null;
  status: KpiStatus;
}

// Faixa de números da temporada. Recebido conta pela reserva (check-in na temporada), não pela data do pagamento.
export default function SummaryKpis({ summary, status }: SummaryKpisProps) {
  const reservations = summary?.reservations ?? 0;
  return (
    <KpiRow>
      <Kpi
        label="Recebido das reservas"
        status={status}
        value={<span className="font-mono">{brl(summary?.received ?? 0)}</span>}
        note={`${reservations} ${reservations === 1 ? "reserva" : "reservas"}`}
      />
      <Kpi
        label="A receber"
        status={status}
        value={<span className="font-mono">{brl(summary?.receivable ?? 0)}</span>}
      />
    </KpiRow>
  );
}
