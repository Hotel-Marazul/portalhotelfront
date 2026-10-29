"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronLeft, ChevronRight, Download } from "lucide-react";
import api from "../../services/api";
import { cx } from "../ui/cx";
import { exportFileName, formatCompactCurrency, monthName, monthNavigation, type ManagementMonth } from "./gestao-data";

const ARROW = "grid size-9 place-items-center rounded-control border border-border text-fg-2 transition-colors hover:border-fg-3 hover:text-fg";

/** Título do mês, setas de navegação (o mês vai na URL) e Exportar em CSV. */
export default function GestaoHeader({ month, data, heading }: {
  month: string;
  data: ManagementMonth | null;
  heading: { title: string; detail: string; showForecast: boolean } | null;
}) {
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState(false);
  const nav = data ? monthNavigation(month, data.firstMonth, data.lastMonth) : { previous: null, next: null };

  // O CSV vem pela API autenticada; o nome do arquivo é montado aqui porque o cabeçalho não atravessa a origem.
  const exportCsv = async () => {
    setExporting(true);
    setExportError(false);
    try {
      const response = await api.get<Blob>(`/api/management/export?month=${month}`, { responseType: "blob" });
      const url = URL.createObjectURL(response.data);
      const link = document.createElement("a");
      link.href = url;
      link.download = exportFileName(month);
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
        <nav aria-label="Mês" className="flex items-center gap-1">
          {nav.previous ? (
            <Link href={`/gestao?mes=${nav.previous}`} aria-label={`Ver ${monthName(nav.previous)}`} className={ARROW}>
              <ChevronLeft aria-hidden="true" className="size-4" />
            </Link>
          ) : (
            <span aria-hidden="true" className={cx(ARROW, "opacity-40")}><ChevronLeft className="size-4" /></span>
          )}
          {nav.next ? (
            <Link href={`/gestao?mes=${nav.next}`} aria-label={`Ver ${monthName(nav.next)}`} className={ARROW}>
              <ChevronRight aria-hidden="true" className="size-4" />
            </Link>
          ) : (
            <span aria-hidden="true" className={cx(ARROW, "opacity-40")}><ChevronRight className="size-4" /></span>
          )}
        </nav>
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
