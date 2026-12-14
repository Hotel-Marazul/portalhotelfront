"use client";

import type { ReactNode } from "react";
import type { AdditionalGuestChargeDto, ReservationPricingDto } from "../../types/reservations";
import { additionalGuestLabel } from "./nova-reserva-data";
import { formatCurrency } from "../../utils/format";
import { cx } from "../ui/cx";

interface ReservationSummaryProps {
  rows: Array<{ label: string; value: ReactNode }>;
  pricing: ReservationPricingDto | null;
  /** Valor de cada acompanhante que paga à parte, como o backend calculou. */
  additionalGuests?: AdditionalGuestChargeDto[];
  pricingPending: boolean;
  pricingError: string | null;
  detailsPending?: boolean;
  checks: Array<{ tone: "ok" | "warn"; text: string }>;
  /** Vários quartos: total de cada um e do grupo. O detalhe acima é o do quarto 1. */
  groupTotals?: { lines: Array<{ label: string; total: number | null }> };
  children?: ReactNode;
}

const RATE_LABEL = { single: "solteiro", couple: "casal" } as const;

// Tudo que aparece em valores vem do `quote` do backend.
export default function ReservationSummary({ rows, pricing, additionalGuests = [], pricingPending, pricingError, detailsPending = false, checks, groupTotals, children }: ReservationSummaryProps) {
  const groupTotal = groupTotals && groupTotals.lines.every((line) => line.total !== null)
    ? groupTotals.lines.reduce((sum, line) => sum + (line.total ?? 0), 0)
    : null;
  return (
    <aside aria-labelledby="nova-reserva-resumo" className="flex flex-col gap-4 rounded-block bg-bg p-4 md:min-h-0 md:overflow-y-auto md:rounded-none md:border-l md:border-rule md:p-5">
      <h2 id="nova-reserva-resumo" className="m-0 text-[15px] font-semibold">Resumo</h2>
      <dl className="m-0 grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-2 text-[13px]">
        {rows.map((row) => (
          <div key={row.label} className="contents">
            <dt className="text-fg-3">{row.label}</dt>
            <dd className="m-0 min-w-0 truncate text-right">{row.value}</dd>
          </div>
        ))}
      </dl>

      <div className="flex flex-col gap-2 border-t border-border-soft pt-3" role="status" aria-live="polite">
        {pricingError ? (
          <p role="alert" className="m-0 text-[13px] text-danger">{pricingError}</p>
        ) : pricing ? (
          <>
            <PricingLines pricing={pricing} additionalGuests={additionalGuests} />
            <div className="flex items-baseline justify-between gap-3 border-t border-rule pt-2">
              <span className="text-sm font-medium">{groupTotals ? "Total do quarto 1" : "Total da estadia"}</span>
              <span className={cx("font-mono font-medium", groupTotals ? "text-[15px]" : "text-[22px]")}>{formatCurrency(pricing.totalPrice)}</span>
            </div>
          </>
        ) : detailsPending ? (
          <p className="m-0 text-[13px] text-fg-3">Preço, alimentação e ocupação serão preenchidos no check-in.</p>
        ) : (
          <p className="m-0 text-[13px] text-fg-3">{pricingPending ? "Calculando…" : "O total aparece quando cliente, datas e quarto estiverem escolhidos."}</p>
        )}
      </div>

      {groupTotals && (
        <div className="flex flex-col gap-1.5 border-t border-border-soft pt-3">
          <dl className="m-0 grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1.5 text-[13px]">
            {groupTotals.lines.map((line, index) => (
              <div key={`${line.label}-${index}`} className="contents">
                <dt className="text-fg-2">{line.label}</dt>
                <dd className="m-0 text-right font-mono">{line.total === null ? "—" : formatCurrency(line.total)}</dd>
              </div>
            ))}
          </dl>
          <div className="flex items-baseline justify-between gap-3 border-t border-rule pt-2">
            <span className="text-sm font-medium">Total dos {groupTotals.lines.length} quartos</span>
            <span className="font-mono text-[22px] font-medium">{groupTotal === null ? "—" : formatCurrency(groupTotal)}</span>
          </div>
        </div>
      )}

      {checks.length > 0 && (
        <ul className="m-0 flex list-none flex-col gap-1.5 p-0 text-[13px]">
          {checks.map((check) => (
            <li key={check.text} className={cx("flex items-center gap-1.5", check.tone === "ok" ? "text-accent-700" : "text-warn-fg")}>
              <span aria-hidden="true" className={cx("size-1.5 shrink-0 rounded-full", check.tone === "ok" ? "bg-accent" : "bg-warn")} />
              {check.text}
            </li>
          ))}
        </ul>
      )}

      {children}
    </aside>
  );
}

const Row = ({ label, value, className }: { label: ReactNode; value: ReactNode; className?: string }) => (
  <>
    <dt className={cx("text-fg-2", className)}>{label}</dt>
    <dd className={cx("m-0 text-right font-mono", className)}>{value}</dd>
  </>
);

/**
 * Diária, cada acompanhante que paga à parte com o valor da regra de idade, o total da
 * diária e o total das noites. Sem a lista (diária manual, preço antigo), as somas.
 */
function PricingLines({ pricing, additionalGuests }: { pricing: ReservationPricingDto; additionalGuests: AdditionalGuestChargeDto[] }) {
  const nightsLabel = `${pricing.nights} ${pricing.nights === 1 ? "noite" : "noites"}`;
  const isPackage = pricing.ratePlan?.billingMode === "package";
  const daily = additionalGuests.filter((guest) => guest.basis === "per_daily");
  const perStay = additionalGuests.filter((guest) => guest.basis === "per_stay");
  const baseLabel = isPackage ? `Pacote ${pricing.ratePlan!.name}` : pricing.priceSource === "manual" ? "Diária total do quarto" : `Diária ${RATE_LABEL[pricing.rateType]}`;
  const dailyTotal = pricing.dailyRate === null ? null : pricing.dailyRate + pricing.additionalDailyTotal;
  const guestLine = (guest: AdditionalGuestChargeDto, index: number) => {
    const label = additionalGuestLabel(guest, index);
    return <Row key={`${guest.basis}-${index}`} className="pl-3"
      label={<>{label.title}{label.range && <span className="text-[11px] text-fg-3"> ({label.range})</span>}</>}
      value={guest.amount > 0 ? formatCurrency(guest.amount) : <span className="font-sans text-fg-3">sem cobrança</span>} />;
  };

  return (
    <dl className="m-0 grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1.5 text-[13px]">
      <Row label={isPackage ? <>{baseLabel} · {nightsLabel}</> : baseLabel} value={formatCurrency(pricing.dailyRate ?? pricing.baseTotal ?? 0)} />
      {daily.length > 0 ? (
        <>
          <dt className="font-semibold text-fg">Adicionais por diária</dt><dd className="m-0" />
          {daily.map(guestLine)}
        </>
      ) : pricing.additionalDailyTotal > 0 && <Row label="Adicionais por diária" value={formatCurrency(pricing.additionalDailyTotal)} />}
      {dailyTotal !== null ? (
        <>
          {pricing.additionalDailyTotal > 0 && <Row label="Total da diária" value={formatCurrency(dailyTotal)} className="border-t border-border-soft pt-1.5 font-semibold text-fg" />}
          <Row label={`× ${nightsLabel}`} value={formatCurrency(dailyTotal * pricing.nights)} />
        </>
      ) : pricing.additionalDailyTotal > 0 && <Row label={`Adicionais × ${nightsLabel}`} value={formatCurrency(pricing.additionalDailyTotal * pricing.nights)} />}
      {perStay.length > 0 ? (
        <>
          <dt className="font-semibold text-fg">Taxas por hospedagem</dt><dd className="m-0" />
          {perStay.map(guestLine)}
        </>
      ) : (pricing.additionalStayTotal ?? 0) > 0 && <Row label="Taxas por hospedagem" value={formatCurrency(pricing.additionalStayTotal)} />}
      {pricing.discountAmount > 0 && (
        <>
          <Row label="Subtotal" value={formatCurrency(pricing.subtotal)} />
          <Row label="Desconto" value={`− ${formatCurrency(pricing.discountAmount)}`} />
        </>
      )}
    </dl>
  );
}
