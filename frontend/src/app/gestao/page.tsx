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
import AttentionList from "../../components/gestao/AttentionList";
import BookedAheadCalendar from "../../components/gestao/BookedAheadCalendar";
import CategoryTable from "../../components/gestao/CategoryTable";
import RevenueChart from "../../components/gestao/RevenueChart";
import {
  formatCompactCurrency,
  formatRate,
  formatWholeCurrency,
  periodHeading,
  moneyChangeNote,
  pointsChangeNote,
  previousPeriodLabel,
  relativeChangeNote,
  resolvePeriodParams,
  type AttentionAlert,
  type BookedAhead,
  type ManagementPeriod,
} from "../../components/gestao/gestao-data";
import { indicatorState } from "../../components/today/today-data";
import { Kpi, KpiRow, type KpiTone } from "../../components/ui/Kpi";
import { canManage } from "../../config/navigation";

const noteTone = (note: string | null): KpiTone => (note?.startsWith("−") ? "danger" : "accent");

function Money({ value }: { value: number }) {
  return <span className="font-mono" title={formatCurrency(value)}>{formatCompactCurrency(value)}</span>;
}

function BlockSkeleton({ height }: { height: string }) {
  return (
    <span aria-busy="true" className={`block ${height} animate-pulse rounded-block bg-muted`}>
      <span className="sr-only">Carregando</span>
    </span>
  );
}

function GestaoContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const now = useHotelNow();
  const { user, status: userStatus } = useCurrentUser();
  const isAdmin = userStatus === "ready" && canManage(user?.role);

  // A recepção não vê a Gestão: vai para o Hoje sem que nenhuma rota de gestão seja chamada.
  useEffect(() => {
    if (userStatus === "ready" && !canManage(user?.role)) router.replace("/dashboard");
  }, [router, user, userStatus]);

  const today = now ? formatReservationCalendarDate(now) : null;
  const period = today
    ? resolvePeriodParams({ de: searchParams.get("de"), ate: searchParams.get("ate"), mes: searchParams.get("mes") }, today)
    : null;
  const enabled = isAdmin && period !== null;
  const query = period ? `from=${period.from}&to=${period.to}` : "";

  const report = useCachedFetch<ManagementPeriod>(`/api/management/period?${query}`, { cacheKey: `gestao:period:${query}`, enabled });
  const attention = useCachedFetch<{ alerts: AttentionAlert[] }>("/api/management/attention", { cacheKey: "gestao:attention", enabled: isAdmin });
  const ahead = useCachedFetch<BookedAhead>("/api/management/booked-ahead", { cacheKey: "gestao:booked-ahead", enabled: isAdmin });

  // Período fora dos limites do backend (antes da primeira reserva, por exemplo): volta ao mês atual.
  useEffect(() => {
    if (report.error?.startsWith("Erro 400") && searchParams.toString()) router.replace("/gestao");
  }, [report.error, router, searchParams]);

  const reportState = indicatorState(report);
  const status = reportState.kind;
  const data = reportState.kind === "ready" ? reportState.data : null;
  const aheadState = indicatorState(ahead);
  const attentionState = indicatorState(attention);

  if (!isAdmin || !period || !today) {
    return <div aria-busy="true" className="flex-1"><span className="sr-only">Carregando</span></div>;
  }

  const kpis = data?.kpis;
  const previous = data?.previousPeriod ?? null;
  const previousYear = data?.previousYear ?? null;
  const previousLabel = previous ? previousPeriodLabel(previous, period.from) : "";
  const revenueNote = kpis && previous ? relativeChangeNote(kpis.revenue, previous.revenue, previousLabel) : null;
  const occupancyNote = kpis
    ? previousYear
      ? pointsChangeNote(kpis.occupancy, previousYear.occupancy, previousYear.from.slice(0, 4))
      : pointsChangeNote(kpis.occupancy, previous?.occupancy ?? null, previousLabel)
    : null;
  const rateNote = kpis?.averageDailyRate != null && previous?.averageDailyRate != null
    ? moneyChangeNote(kpis.averageDailyRate - previous.averageDailyRate)
    : null;
  const revparNote = kpis && previous ? relativeChangeNote(kpis.revpar, previous.revpar, "") : null;
  const overdueNote = kpis && kpis.overdue > 0 ? `${formatWholeCurrency(kpis.overdue)} vencidos` : null;

  return (
    <div className="flex flex-col gap-6 px-5 py-6 min-[900px]:min-h-0 min-[900px]:flex-1 min-[900px]:gap-[22px] min-[900px]:px-9 min-[900px]:py-7">
      <GestaoHeader period={period} today={today} data={data} heading={data ? periodHeading(data) : null} />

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

      <div className="grid gap-8 min-[900px]:min-h-0 min-[900px]:flex-1 min-[1200px]:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)] min-[1200px]:gap-10">
        <div className="flex min-w-0 flex-col gap-[26px] min-[900px]:min-h-0">
          {status === "loading" && <BlockSkeleton height="h-[214px]" />}
          {status === "error" && <p role="alert" className="m-0 text-[13px] text-danger">Não foi possível carregar a receita por dia.</p>}
          {data && <RevenueChart data={data} onGoalSaved={report.refetch} />}
          {status === "loading" && <BlockSkeleton height="h-56" />}
          {data && <CategoryTable categories={data.categories} />}
        </div>
        <div className="flex min-w-0 flex-col gap-[26px] min-[900px]:min-h-0">
          <BookedAheadCalendar status={aheadState.kind} data={aheadState.kind === "ready" ? aheadState.data : null} />
          <AttentionList status={attentionState.kind} alerts={attentionState.kind === "ready" ? attentionState.data.alerts : []} />
        </div>
      </div>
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
