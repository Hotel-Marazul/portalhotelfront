"use client";

import { Suspense, useEffect } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { useCachedFetch } from "../../hooks/useCachedFetch";
import { useCurrentUser } from "../../hooks/useCurrentUser";
import { useHotelNow } from "../../hooks/useHotelNow";
import { formatCurrency } from "../../utils/format";
import { formatReservationCalendarDate } from "../../utils/reservation";
import { CommandBarTrigger } from "../../components/command/CommandBar";
import GestaoHeader from "../../components/gestao/GestaoHeader";
import OccupancyBars from "../../components/gestao/OccupancyBars";
import {
  formatCompactCurrency,
  formatRate,
  formatWholeCurrency,
  managementHeading,
  moneyChangeNote,
  monthShort,
  occupancyBars,
  pointsChangeNote,
  relativeChangeNote,
  resolveMonthParam,
  type ManagementMonth,
  type MonthlyOccupancy,
} from "../../components/gestao/gestao-data";
import { indicatorState } from "../../components/today/today-data";
import { Kpi, KpiRow, type KpiTone } from "../../components/ui/Kpi";

interface CounterSummary {
  taxaOcupacaoMes: MonthlyOccupancy[];
}

const noteTone = (note: string | null): KpiTone => (note?.startsWith("−") ? "danger" : "accent");

function Money({ value }: { value: number }) {
  return <span className="font-mono" title={formatCurrency(value)}>{formatCompactCurrency(value)}</span>;
}

function GestaoContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const now = useHotelNow();
  const { user, status: userStatus } = useCurrentUser();
  const isAdmin = userStatus === "ready" && user?.role === "admin";

  // A recepção não vê a Gestão: vai para o Hoje sem que nenhuma rota de gestão seja chamada.
  useEffect(() => {
    if (userStatus === "ready" && user?.role !== "admin") router.replace("/dashboard");
  }, [router, user, userStatus]);

  const currentMonth = now ? formatReservationCalendarDate(now).slice(0, 7) : null;
  const month = currentMonth ? resolveMonthParam(searchParams.get("mes"), { currentMonth }) : null;
  const enabled = isAdmin && month !== null;

  const report = useCachedFetch<ManagementMonth>(`/api/management/month?month=${month ?? ""}`, { cacheKey: `gestao:month:${month}`, enabled });
  const counter = useCachedFetch<CounterSummary>("/api/reservations/counter-summary", { cacheKey: "gestao:counter", enabled: isAdmin });

  // Mês fora do intervalo que o backend aceita (antes da primeira reserva, por exemplo): volta ao atual.
  useEffect(() => {
    if (report.error?.startsWith("Erro 400") && searchParams.get("mes")) router.replace("/gestao");
  }, [report.error, router, searchParams]);

  const reportState = indicatorState(report);
  const status = reportState.kind;
  const data = reportState.kind === "ready" ? reportState.data : null;
  const counterState = indicatorState(counter);
  const bars = occupancyBars(counterState.kind === "ready" ? counterState.data.taxaOcupacaoMes : null);

  if (!isAdmin || !month) {
    return <div aria-busy="true" className="flex-1"><span className="sr-only">Carregando</span></div>;
  }

  const kpis = data?.kpis;
  const previous = data?.previousMonth ?? null;
  const previousYear = data?.previousYear ?? null;
  const previousLabel = previous ? monthShort(previous.month, month) : "";
  const revenueNote = kpis && previous ? relativeChangeNote(kpis.revenue, previous.revenue, previousLabel) : null;
  const occupancyNote = kpis
    ? previousYear
      ? pointsChangeNote(kpis.occupancy, previousYear.occupancy, previousYear.month.slice(0, 4))
      : pointsChangeNote(kpis.occupancy, previous?.occupancy ?? null, previousLabel)
    : null;
  const rateNote = kpis?.averageDailyRate != null && previous?.averageDailyRate != null
    ? moneyChangeNote(kpis.averageDailyRate - previous.averageDailyRate)
    : null;
  const revparNote = kpis && previous ? relativeChangeNote(kpis.revpar, previous.revpar, "") : null;
  const overdueNote = kpis && kpis.overdue > 0 ? `${formatWholeCurrency(kpis.overdue)} vencidos` : null;

  return (
    <div className="flex flex-col gap-6 px-5 py-6 min-[900px]:min-h-0 min-[900px]:flex-1 min-[900px]:gap-[22px] min-[900px]:px-9 min-[900px]:py-7">
      <GestaoHeader month={month} data={data} heading={data ? managementHeading(data) : null} />

      <CommandBarTrigger className="shrink-0" />

      <KpiRow>
        <Kpi
          label="Receita"
          status={status}
          value={kpis && <Money value={kpis.revenue} />}
          note={revenueNote ?? undefined}
          noteTone={noteTone(revenueNote)}
          errorText="Não foi possível carregar os números do mês"
        />
        <Kpi
          label="Ocupação"
          status={status}
          value={kpis && <span className="font-mono">{formatRate(kpis.occupancy)}</span>}
          note={occupancyNote ?? undefined}
          noteTone={noteTone(occupancyNote)}
          errorText="Indisponível"
        />
        {/* Sem noite vendida não há diária média nem RevPAR: o indicador sai em vez de mostrar zero. */}
        {(status !== "ready" || kpis?.averageDailyRate != null) && (
          <Kpi
            label="Diária média"
            status={status}
            value={kpis?.averageDailyRate != null && <span className="font-mono">{formatWholeCurrency(kpis.averageDailyRate)}</span>}
            note={rateNote ?? undefined}
            noteTone={noteTone(rateNote)}
            errorText="Indisponível"
          />
        )}
        {(status !== "ready" || kpis?.revpar != null) && (
          <Kpi
            label="RevPAR"
            status={status}
            value={kpis?.revpar != null && <span className="font-mono">{formatWholeCurrency(kpis.revpar)}</span>}
            note={revparNote ?? undefined}
            noteTone={noteTone(revparNote)}
            errorText="Indisponível"
          />
        )}
        <Kpi
          label="A receber"
          status={status}
          value={kpis && <Money value={kpis.toReceive} />}
          note={overdueNote ?? undefined}
          noteTone="danger"
          errorText="Indisponível"
        />
      </KpiRow>

      <OccupancyBars status={counterState.kind === "ready" ? "ready" : counterState.kind} bars={bars} />
    </div>
  );
}

// useSearchParams (o mês vem em ?mes=) pede um Suspense acima.
export default function GestaoPage() {
  return (
    <Suspense fallback={<div aria-busy="true" className="flex-1"><span className="sr-only">Carregando</span></div>}>
      <GestaoContent />
    </Suspense>
  );
}
