"use client";

import { useState } from "react";
import Link from "next/link";
import { cx } from "../ui/cx";
import { alertView, formatDayMonth, formatWholeCurrency, type AlertTone, type AttentionAlert } from "./gestao-data";

const TONES: Record<AlertTone, string> = { danger: "text-danger", warn: "text-warn", neutral: "text-fg-3" };
const ROW = "flex min-h-12 w-full items-center justify-between gap-3 border-b border-rule py-1.5 text-left text-fg hover:text-accent";

function AlertBody({ title, detail, value, tone }: { title: string; detail: string; value: string; tone: AlertTone }) {
  return (
    <>
      <span className="flex min-w-0 flex-col">
        <span className="truncate font-medium">{title}</span>
        <span className="truncate text-xs text-fg-3">{detail}</span>
      </span>
      <span className={cx("whitespace-nowrap font-mono text-[13px]", TONES[tone])}>{value}</span>
    </>
  );
}

/** Merece sua atenção: só os alertas que valem agora, na ordem do backend. */
export default function AttentionList({ status, alerts }: { status: "loading" | "error" | "ready"; alerts: AttentionAlert[] }) {
  const [openOverdue, setOpenOverdue] = useState(false);

  return (
    <section aria-labelledby="atencao" className="flex min-h-0 flex-col">
      <h2 id="atencao" className="m-0 mb-1 text-[15px] font-semibold">Merece sua atenção</h2>
      {status === "loading" && <span aria-busy="true" className="block h-40 animate-pulse rounded-block bg-muted"><span className="sr-only">Carregando</span></span>}
      {status === "error" && <p role="alert" className="m-0 text-[13px] text-danger">Não foi possível carregar os alertas.</p>}
      {status === "ready" && alerts.length === 0 && <p className="m-0 py-3 text-[13px] text-fg-3">Nada fora do normal agora.</p>}
      {status === "ready" && alerts.length > 0 && (
        <ul className="m-0 min-h-0 list-none overflow-y-auto p-0">
          {alerts.map((alert) => {
            const view = alertView(alert);
            if (alert.kind === "overdue") {
              return (
                <li key={view.key}>
                  <button type="button" aria-expanded={openOverdue} onClick={() => setOpenOverdue((open) => !open)} className={ROW}>
                    <AlertBody title={view.title} detail={view.detail} value={view.value} tone={view.tone} />
                  </button>
                  {openOverdue && (
                    <ul className="m-0 list-none border-b border-rule p-0 py-1">
                      {alert.reservations.map((reservation) => (
                        <li key={reservation.id}>
                          <Link
                            href={`/reservas?reserva=${reservation.id}`}
                            className="flex items-center justify-between gap-3 py-1 pl-3 text-[13px] text-fg-2 hover:text-accent"
                          >
                            <span className="truncate">Quarto {reservation.roomNumber} · {reservation.clientName} · saiu {formatDayMonth(reservation.checkOut)}</span>
                            <span className="font-mono text-danger">{formatWholeCurrency(reservation.balance)}</span>
                          </Link>
                        </li>
                      ))}
                    </ul>
                  )}
                </li>
              );
            }
            return (
              <li key={view.key}>
                {view.href ? <Link href={view.href} className={ROW}><AlertBody title={view.title} detail={view.detail} value={view.value} tone={view.tone} /></Link> : <div className={ROW}><AlertBody title={view.title} detail={view.detail} value={view.value} tone={view.tone} /></div>}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
