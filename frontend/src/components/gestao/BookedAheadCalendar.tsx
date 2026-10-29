import { cx } from "../ui/cx";
import { bookedAheadLabel, bookedAheadWeekdays, formatDayMonth, formatRate, type BookedAhead } from "./gestao-data";

// Faixas do canvas: menos de 50%, 50–64%, 65–80%, mais de 80%.
const BANDS = ["bg-[#EEF3F2] text-fg", "bg-accent-200 text-fg", "bg-accent-300 text-fg", "bg-accent text-on-dark"];

/** Ocupação já reservada dos próximos 35 dias, sempre a partir de hoje (não muda com o mês escolhido). */
export default function BookedAheadCalendar({ status, data }: { status: "loading" | "error" | "ready"; data: BookedAhead | null }) {
  const lastDay = data?.days.at(-1)?.date;
  return (
    <section aria-labelledby="ja-reservado" className="flex flex-col gap-2.5">
      <div className="flex items-baseline justify-between gap-3">
        <h2 id="ja-reservado" className="m-0 text-[15px] font-semibold">Já reservado · 5 semanas</h2>
        {data && <span className="text-xs text-fg-3">média <span className="font-mono text-fg">{formatRate(data.average)}</span></span>}
      </div>

      {status === "loading" && (
        <span aria-busy="true" className="block h-[230px] animate-pulse rounded-block bg-muted"><span className="sr-only">Carregando</span></span>
      )}
      {status === "error" && <p role="alert" className="m-0 text-[13px] text-danger">Não foi possível carregar a ocupação reservada.</p>}
      {data && (
        <>
          <div aria-hidden="true" className="grid grid-cols-7 gap-1 text-[11px] text-fg-3">
            {bookedAheadWeekdays(data.from).map((day) => <span key={day}>{day}</span>)}
          </div>
          <ol
            aria-label={`Ocupação já reservada de ${formatDayMonth(data.from)} a ${lastDay ? formatDayMonth(lastDay) : ""}, média de ${formatRate(data.average)}`}
            className="m-0 grid list-none grid-cols-7 gap-1 p-0"
          >
            {data.days.map((day, index) => (
              <li
                key={day.date}
                title={`${formatDayMonth(day.date)} · ${formatRate(day.occupancy)} reservado`}
                className={cx(
                  "flex h-[38px] flex-col justify-between rounded-[5px] px-1.5 py-1",
                  BANDS[day.band],
                  index === 0 && "shadow-[inset_0_0_0_1.5px_var(--fg)]"
                )}
              >
                <span className="text-[10px] opacity-80">{bookedAheadLabel(day.date, index)}</span>
                <span className="text-right font-mono text-[11px]">{formatRate(day.occupancy)}</span>
              </li>
            ))}
          </ol>
          <div aria-hidden="true" className="flex items-center gap-1.5 text-[11px] text-fg-3">
            <span>menos de 50%</span>
            {BANDS.map((band) => <span key={band} className={cx("h-2 w-3.5 rounded-[2px]", band)} />)}
            <span>mais de 80%</span>
          </div>
        </>
      )}
    </section>
  );
}
