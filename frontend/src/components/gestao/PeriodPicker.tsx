"use client";

import { useEffect, useRef, useState } from "react";
import { CalendarDays, ChevronLeft, ChevronRight } from "lucide-react";
import { cx } from "../ui/cx";
import {
  MAX_PERIOD_DAYS,
  calendarWeeks,
  formatPeriod,
  monthName,
  periodLength,
  periodPresets,
  shiftMonth,
} from "./gestao-data";

const WEEKDAYS = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const ARROW = "grid size-8 place-items-center rounded-control text-fg-2 hover:bg-muted hover:text-fg disabled:opacity-40 disabled:hover:bg-transparent";

/**
 * Botão com o período e popover para escolher início e fim: o primeiro clique marca o início,
 * o segundo o fim; clicar antes do início recomeça. Mês por setas, ano por seletor.
 */
export default function PeriodPicker({ from, to, today, firstDay, lastDay, onApply }: {
  from: string;
  to: string;
  today: string;
  /** Limites que o backend aceita; sem eles (antes da primeira resposta), nada fica desabilitado. */
  firstDay?: string;
  lastDay?: string;
  onApply: (from: string, to: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [start, setStart] = useState(from);
  const [end, setEnd] = useState<string | null>(to);
  const [view, setView] = useState(from.slice(0, 7));
  const rootRef = useRef<HTMLDivElement>(null);

  // Ao abrir, o rascunho volta ao período aplicado.
  const toggle = () => {
    if (!open) {
      setStart(from);
      setEnd(to);
      setView(from.slice(0, 7));
    }
    setOpen((value) => !value);
  };

  useEffect(() => {
    if (!open) return;
    const onKey = (event: KeyboardEvent) => { if (event.key === "Escape") setOpen(false); };
    const onPointer = (event: PointerEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("keydown", onKey);
    document.addEventListener("pointerdown", onPointer);
    return () => {
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("pointerdown", onPointer);
    };
  }, [open]);

  const disabled = (day: string) => (firstDay !== undefined && day < firstDay) || (lastDay !== undefined && day > lastDay);
  const pick = (day: string) => {
    if (end !== null || day < start) {
      setStart(day);
      setEnd(null);
    } else {
      setEnd(day);
    }
  };
  const apply = (nextFrom: string, nextTo: string) => {
    setOpen(false);
    onApply(nextFrom, nextTo);
  };

  const firstYear = Number((firstDay ?? today).slice(0, 4));
  const lastYear = Number((lastDay ?? today).slice(0, 4)) || Number(today.slice(0, 4)) + 1;
  const years = Array.from({ length: Math.max(1, lastYear - firstYear + 1) }, (_, index) => firstYear + index);
  const tooLong = end !== null && periodLength(start, end) > MAX_PERIOD_DAYS;
  const presets = periodPresets(today).filter((preset) => !disabled(preset.from) && !disabled(preset.to));
  const viewYear = Number(view.slice(0, 4));

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={toggle}
        aria-expanded={open}
        aria-haspopup="dialog"
        className="inline-flex min-h-9 items-center gap-2 rounded-control border border-border px-3 font-medium transition-colors hover:border-fg-3"
      >
        <CalendarDays aria-hidden="true" className="size-4 text-fg-3" />
        {formatPeriod(from, to)}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Escolher período"
          className="absolute right-0 top-full z-30 mt-2 flex w-[min(92vw,460px)] flex-col gap-3 rounded-block border border-border-soft bg-surface p-4 shadow-[0_8px_28px_rgb(0_0_0/12%)] min-[560px]:flex-row"
        >
          <ul className="m-0 flex list-none flex-wrap gap-1 p-0 min-[560px]:w-32 min-[560px]:flex-col">
            {presets.map((preset) => (
              <li key={preset.key}>
                <button
                  type="button"
                  onClick={() => apply(preset.from, preset.to)}
                  className="w-full rounded-control px-2 py-1.5 text-left text-[13px] text-fg-2 hover:bg-muted hover:text-fg"
                >
                  {preset.label}
                </button>
              </li>
            ))}
          </ul>

          <div className="flex min-w-0 flex-1 flex-col gap-2">
            <div className="flex items-center justify-between gap-1">
              <button type="button" aria-label="Mês anterior" onClick={() => setView(shiftMonth(view, -1))} disabled={viewYear <= firstYear && view.endsWith("-01")} className={ARROW}>
                <ChevronLeft aria-hidden="true" className="size-4" />
              </button>
              <span className="flex items-center gap-1.5 text-[13px] font-medium">
                <span className="capitalize">{monthName(view).split(" de ")[0]}</span>
                <label className="sr-only" htmlFor="periodo-ano">Ano</label>
                <select
                  id="periodo-ano"
                  value={viewYear}
                  onChange={(event) => setView(`${event.target.value}-${view.slice(5, 7)}`)}
                  className="h-7 rounded-bar border border-border bg-surface px-1 font-mono text-xs"
                >
                  {years.map((year) => <option key={year} value={year}>{year}</option>)}
                </select>
              </span>
              <button type="button" aria-label="Próximo mês" onClick={() => setView(shiftMonth(view, 1))} disabled={viewYear >= lastYear && view.endsWith("-12")} className={ARROW}>
                <ChevronRight aria-hidden="true" className="size-4" />
              </button>
            </div>

            <table className="w-full border-collapse text-center">
              <thead>
                <tr>{WEEKDAYS.map((day) => <th key={day} scope="col" className="pb-1 text-[11px] font-normal text-fg-3">{day}</th>)}</tr>
              </thead>
              <tbody>
                {calendarWeeks(view).map((week, index) => (
                  <tr key={index}>
                    {week.map((day, column) => {
                      if (!day) return <td key={column} />;
                      const last = end ?? start;
                      const edge = day === start || day === end;
                      const inside = day > start && day < last;
                      return (
                        <td key={day} className="p-0">
                          <button
                            type="button"
                            disabled={disabled(day)}
                            onClick={() => pick(day)}
                            aria-pressed={edge || inside}
                            aria-label={day}
                            className={cx(
                              "h-8 w-full font-mono text-xs disabled:cursor-not-allowed disabled:text-fg-3 disabled:opacity-40",
                              edge ? "rounded-bar bg-accent text-on-dark" : inside ? "bg-accent-100 text-fg" : "rounded-bar hover:bg-muted",
                              day === today && !edge && "font-semibold text-accent"
                            )}
                          >
                            {Number(day.slice(8, 10))}
                          </button>
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-rule pt-2">
              <span className={cx("text-xs", tooLong ? "text-danger" : "text-fg-3")}>
                {tooLong ? `No máximo ${MAX_PERIOD_DAYS} dias` : end ? formatPeriod(start, end) : "Escolha o fim"}
              </span>
              <span className="flex gap-1.5">
                <button type="button" onClick={() => setOpen(false)} className="h-8 rounded-control px-2.5 text-[13px] text-fg-2 hover:bg-muted">Cancelar</button>
                <button
                  type="button"
                  disabled={!end || tooLong}
                  onClick={() => end && apply(start, end)}
                  className="h-8 rounded-control bg-accent px-3 text-[13px] font-medium text-on-dark disabled:opacity-50"
                >
                  Aplicar
                </button>
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
