"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Download } from "lucide-react";
import api from "../../services/api";
import PeriodPicker from "./PeriodPicker";
import { exportFileName, formatCompactCurrency, type ManagementPeriod } from "./gestao-data";

/** Título do período, seletor de início e fim (o período vai na URL) e Exportar em CSV. */
export default function GestaoHeader({ period, today, data, heading }: {
  period: { from: string; to: string };
  today: string;
  data: ManagementPeriod | null;
  heading: { title: string; detail: string; showForecast: boolean } | null;
}) {
  const router = useRouter();
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState(false);

  // O CSV vem pela API autenticada; o nome do arquivo é montado aqui porque o cabeçalho não atravessa a origem.
  const exportCsv = async () => {
    setExporting(true);
    setExportError(false);
    try {
      const response = await api.get<Blob>(`/api/management/export?from=${period.from}&to=${period.to}`, { responseType: "blob" });
      const url = URL.createObjectURL(response.data);
      const link = document.createElement("a");
      link.href = url;
      link.download = exportFileName(period.from, period.to);
      link.click();
      URL.revokeObjectURL(url);
    } catch {
      setExportError(true);
    } finally {
      setExporting(false);
    }
  };

  return (
    <header className="flex shrink-0 flex-wrap items-center justify-between gap-4">
      <div className="flex min-w-0 flex-col gap-0.5">
        <h1 className="m-0 text-[22px] font-semibold tracking-[-0.02em]">{heading?.title ?? "Gestão"}</h1>
        <span className="min-h-5 text-fg-3">
          {heading?.detail}
          {heading?.showForecast && data && (
            <> <span className="font-medium text-fg" title={`R$ ${data.kpis.forecast.toLocaleString("pt-BR")}`}>{formatCompactCurrency(data.kpis.forecast)}</span></>
          )}
        </span>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <PeriodPicker
          from={period.from}
          to={period.to}
          today={today}
          firstDay={data?.firstDay}
          lastDay={data?.lastDay}
          onApply={(from, to) => router.push(`/gestao?de=${from}&ate=${to}`)}
        />
        <button
          type="button"
          onClick={exportCsv}
          disabled={!data || exporting}
          className="inline-flex min-h-9 items-center gap-2 rounded-control border border-border px-3.5 font-medium transition-colors hover:border-fg-3 disabled:opacity-60"
        >
          <Download aria-hidden="true" className="size-3.5" />
          {exporting ? "Exportando…" : "Exportar"}
        </button>
        {exportError && <span role="alert" className="text-[13px] text-danger">Não foi possível exportar.</span>}
      </div>
    </header>
  );
}
