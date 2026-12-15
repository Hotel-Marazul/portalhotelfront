import type { ReservationDto, ReservationGroupItemDto } from "../../types/reservations";
import { formatCurrency } from "../../utils/format";
import { ReservationStatusChip } from "../ui/StatusChip";
import { cx } from "../ui/cx";
import { shortPeriod } from "./dividir-estadia-data";
import { stayItemFacts, stayOverview, stayTree, type StayNode } from "./resumo-data";

type Group = NonNullable<ReservationDto["group"]>;

/** "casal R$ 450,00 + adicionais R$ 240,00 + consumos R$ 35,00". */
function composition(item: ReservationGroupItemDto): string | null {
  const parts: string[] = [];
  if (item.billingMode === "package") parts.push("pacote");
  else if (item.dailyRate !== null && item.dailyRate !== undefined) {
    const base = item.priceSource === "manual" ? "diária ajustada" : item.rateType === "single" ? "individual" : "casal";
    parts.push(`${base} ${formatCurrency(item.dailyRate)}`);
    if ((item.additionalDailyTotal ?? 0) > 0) parts.push(`+ adicionais ${formatCurrency(item.additionalDailyTotal)}`);
  }
  if ((item.consumptionsTotal ?? 0) > 0) parts.push(`+ consumos ${formatCurrency(item.consumptionsTotal)}`);
  return parts.length ? parts.join(" ") : null;
}

function StayItem({ node, currentId, depth }: { node: StayNode; currentId: string; depth: number }) {
  const { item } = node;
  const current = item.id === currentId;
  const facts = [item.checkInDate && item.checkOutDate ? shortPeriod(item.checkInDate, item.checkOutDate) : null, ...stayItemFacts(item), composition(item)].filter(Boolean);
  return (
    <li className="flex flex-col">
      <div
        className={cx("grid grid-cols-[minmax(0,1fr)_auto] items-start gap-3 border-l-[3px] py-2 pl-2.5", current ? "border-accent" : "border-transparent")}
      >
        <span className="flex min-w-0 flex-col gap-0.5">
          <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <span className={cx(depth === 0 ? "font-semibold" : "font-medium")}>
              Quarto <span className="font-mono">{item.roomLabel}</span>
              {item.roomType ? <span className="font-normal text-fg-2"> · {item.roomType}</span> : null}
            </span>
            {current && <span className="text-[11px] font-semibold uppercase tracking-wide text-accent">Esta reserva</span>}
            <ReservationStatusChip status={item.status} />
          </span>
          <span className="text-xs text-fg-2">
            {facts.map((fact, index) => (
              <span key={index} className={index === 0 ? "font-mono" : undefined}>{index > 0 ? " · " : ""}{fact}</span>
            ))}
          </span>
        </span>
        <span className="text-right font-mono">
          {formatCurrency(item.totalPrice)}
          {item.balanceDue > 0 && item.balanceDue !== item.totalPrice && <span className="block text-xs font-normal text-fg-3">saldo {formatCurrency(item.balanceDue)}</span>}
        </span>
      </div>
      {node.splitText && <p className="m-0 pb-1 pl-[13px] text-xs text-fg-2">↳ {node.splitText}</p>}
      {node.parts.length > 0 && (
        <ul className="m-0 flex list-none flex-col p-0 pl-5">
          {node.parts.map((part) => <StayItem key={part.item.id} node={part} currentId={currentId} depth={depth + 1} />)}
        </ul>
      )}
    </li>
  );
}

// Reservas no mesmo nome: quartos reservados juntos e as partes de uma estadia dividida,
// cada uma com a própria conta. As partes aparecem abaixo da reserva de onde saíram.
export default function ReservaGrupo({ group, currentId, clientName }: { group: Group; currentId: string; clientName?: string }) {
  const tree = stayTree(group.reservations);
  const overview = stayOverview(group.reservations);
  const cancelled = group.reservations.filter((item) => item.status === "Cancelada").length;
  const active = group.reservations.length - cancelled;
  // O total e o saldo não contam as canceladas.
  const countLabel = `${active} ${active === 1 ? "reserva" : "reservas"}${cancelled ? `, sem ${cancelled} ${cancelled === 1 ? "cancelada" : "canceladas"}` : ""}`;
  const paid = group.paidTotal ?? Math.max(0, group.totalPrice - group.balanceDue);
  const title = [
    clientName ? `Estadia de ${clientName}` : "Estadia",
    overview.period,
    `${overview.rooms} ${overview.rooms === 1 ? "quarto" : "quartos"}`,
  ].filter(Boolean).join(" · ");
  return (
    <section aria-labelledby="reserva-grupo" className="mb-4 flex flex-col gap-1 rounded-block bg-bg py-3.5 pl-1 pr-3.5">
      <h3 id="reserva-grupo" className="m-0 pl-[13px] text-[13px] font-semibold text-fg-2">{title}</h3>
      <ul className="m-0 flex list-none flex-col p-0 text-[13px] [&>li+li]:border-t [&>li+li]:border-rule">
        {tree.map((node) => <StayItem key={node.item.id} node={node} currentId={currentId} depth={0} />)}
      </ul>
      <dl className="m-0 ml-[13px] grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1 border-t border-rule pt-2 text-[13px]">
        <dt className="font-semibold">Total da estadia <span className="font-normal text-fg-3">· {countLabel}</span></dt>
        <dd className="m-0 text-right font-mono font-medium">{formatCurrency(group.totalPrice)}</dd>
        <dt className="text-fg-2">Pago</dt>
        <dd className="m-0 text-right font-mono">{formatCurrency(paid)}</dd>
        <dt className="text-fg-2">Saldo</dt>
        <dd className={cx("m-0 text-right font-mono", group.balanceDue > 0 && "text-danger")}>{formatCurrency(group.balanceDue)}</dd>
      </dl>
      <p className="m-0 pl-[13px] pt-1 text-xs text-fg-3">Cada linha é uma conta separada: pagamento, check-in e cancelamento são feitos em cada reserva.</p>
    </section>
  );
}
