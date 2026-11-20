"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { CalendarRange, Pencil, Plus } from "lucide-react";
import SeasonSheet from "../../components/financeiro/SeasonSheet";
import SummaryKpis from "../../components/financeiro/SummaryKpis";
import ExpensesPanel from "../../components/financeiro/ExpensesPanel";
import SeasonSidebar from "../../components/financeiro/SeasonSidebar";
import { seasonPeriod, type FinanceSummary, type Season, type SeasonList } from "../../components/financeiro/financeiro-data";
import Button from "../../components/ui/Button";
import Select from "../../components/ui/Select";
import { homePathFor } from "../../config/navigation";
import { useCachedFetch } from "../../hooks/useCachedFetch";
import { useCurrentUser } from "../../hooks/useCurrentUser";

// Só o Administrador. O backend já recusa os outros; aqui eles voltam para a tela inicial.
export default function FinanceiroPage() {
  const router = useRouter();
  const { user, status } = useCurrentUser();
  const allowed = status === "ready" && user?.role === "platform_admin";

  useEffect(() => {
    if (status === "ready" && user?.role !== "platform_admin") router.replace(homePathFor(user?.role));
  }, [status, user?.role, router]);

  const list = useCachedFetch<SeasonList>("/api/seasons", { cacheKey: "financeiro:seasons", enabled: allowed });
  const [chosenId, setChosenId] = useState<string | null>(null);
  const [sheet, setSheet] = useState<{ open: boolean; season: Season | null }>({ open: false, season: null });

  const seasons = useMemo(() => list.data?.seasons ?? [], [list.data]);
  const season = seasons.find((item) => item.id === (chosenId ?? list.data?.defaultSeasonId)) ?? null;
  const summaryUrl = `/api/finance/summary?seasonId=${season?.id ?? ""}`;
  const summary = useCachedFetch<FinanceSummary>(summaryUrl, { cacheKey: `financeiro:${summaryUrl}`, enabled: allowed && season !== null });
  const summaryStatus = summary.error ? "error" : summary.loading || !summary.data ? "loading" : "ready";

  return (
    <div className="flex flex-col gap-5 px-5 py-6 min-[900px]:min-h-0 min-[900px]:flex-1 min-[900px]:px-8 min-[900px]:py-6">
      <header className="flex shrink-0 flex-wrap items-end justify-between gap-x-5 gap-y-3">
        <div className="flex flex-col gap-1">
          <h1 className="m-0 text-[22px] font-semibold tracking-[-0.02em]">Financeiro</h1>
          <p className="m-0 text-fg-3">
            {season ? <>Temporada <span className="font-mono">{seasonPeriod(season)}</span></> : "Recebido das reservas e despesas, por temporada."}
          </p>
        </div>
        {allowed && seasons.length > 0 && (
          <div className="flex flex-wrap items-end gap-2">
            <label className="flex min-w-[220px] flex-col gap-1.5 text-xs font-medium text-fg-3">
              Temporada
              <Select value={season?.id ?? ""} onChange={(event) => setChosenId(event.target.value)}>
                {seasons.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
              </Select>
            </label>
            {season && (
              <Button variant="outline" aria-label={`Editar a temporada ${season.name}`} onClick={() => setSheet({ open: true, season })}>
                <Pencil aria-hidden="true" />Editar
              </Button>
            )}
            <Button variant="outline" onClick={() => setSheet({ open: true, season: null })}>
              <Plus aria-hidden="true" />Nova temporada
            </Button>
          </div>
        )}
      </header>

      {allowed && list.error && !list.data && (
        <div role="alert" className="flex items-center gap-3 rounded-block bg-danger-bg px-4 py-3 text-[13px] text-danger">
          Não foi possível carregar as temporadas.
          <Button size="sm" variant="outline" onClick={list.refetch}>Tentar de novo</Button>
        </div>
      )}

      {allowed && season && <SummaryKpis summary={summary.data} status={summaryStatus} />}
      {allowed && season && (
        <div className="flex flex-col gap-6 min-[1200px]:min-h-0 min-[1200px]:flex-1 min-[1200px]:flex-row">
          <ExpensesPanel key={season.id} season={season} seasons={seasons} onChanged={summary.refetch} />
          <SeasonSidebar summary={summary.data} />
        </div>
      )}

      {allowed && list.data && seasons.length === 0 && (
        <section className="flex flex-1 flex-col items-center justify-center gap-3 rounded-block border border-dashed border-border px-6 py-12 text-center">
          <CalendarRange aria-hidden="true" className="size-6 text-fg-3" />
          <p className="m-0 max-w-[420px] text-fg-2">
            O Financeiro olha uma temporada por vez. Cadastre a primeira, com o início e o dia da última saída.
          </p>
          <Button variant="primary" onClick={() => setSheet({ open: true, season: null })}>
            <Plus aria-hidden="true" />Cadastrar temporada
          </Button>
        </section>
      )}

      <SeasonSheet
        open={sheet.open}
        season={sheet.season}
        onOpenChange={(open) => setSheet((prev) => ({ ...prev, open }))}
        onSaved={(saved) => { setChosenId(saved.id); list.refetch(); summary.refetch(); }}
      />
    </div>
  );
}
