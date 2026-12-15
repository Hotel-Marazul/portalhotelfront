import type { ReservationDto } from "../../types/reservations";
import { formatCurrency } from "../../utils/format";
import { ReservationStatusChip } from "../ui/StatusChip";
import { cx } from "../ui/cx";
import { shortPeriod } from "./dividir-estadia-data";

type Group = NonNullable<ReservationDto["group"]>;

// Quartos reservados juntos para o mesmo hóspede: cada um tem a própria conta.
// Com estadia dividida, o mesmo quarto aparece duas vezes: as datas distinguem cada item.
export default function ReservaGrupo({ group, currentId }: { group: Group; currentId: string }) {
  const labels = group.reservations.map((item) => item.roomLabel);
  const repeatsRoom = new Set(labels).size < labels.length;
  return (
    <section aria-labelledby="reserva-grupo" className="mb-4 flex flex-col gap-1.5 rounded-block bg-bg p-3.5">
      <h3 id="reserva-grupo" className="m-0 text-[13px] font-semibold text-fg-2">
        {group.reservations.length} {repeatsRoom ? "reservas" : "quartos"} no mesmo nome
      </h3>
      <ul className="m-0 flex list-none flex-col p-0 text-[13px]">
        {group.reservations.map((item) => (
          <li key={item.id} className={cx("grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-3 border-b border-rule py-1.5", item.id === currentId && "font-medium")}>
            <span className="flex items-center gap-2">
              Quarto <span className="font-mono">{item.roomLabel}</span>
              {item.checkInDate && item.checkOutDate && (
                <span className="font-mono text-xs font-normal text-fg-2">{shortPeriod(item.checkInDate, item.checkOutDate)}</span>
              )}
              {item.id === currentId && <span className="text-xs font-normal text-fg-3">esta reserva</span>}
            </span>
            <ReservationStatusChip status={item.status} />
            <span className="text-right font-mono">
              {formatCurrency(item.totalPrice)}
              {item.balanceDue > 0 && <span className="block text-xs font-normal text-fg-3">saldo {formatCurrency(item.balanceDue)}</span>}
            </span>
          </li>
        ))}
      </ul>
      <p className="m-0 flex justify-between text-[13px]">
        <span className="font-semibold">Total do grupo</span>
        <span className="font-mono">
          {formatCurrency(group.totalPrice)}
          {group.balanceDue > 0 && <span className="text-fg-3"> · saldo {formatCurrency(group.balanceDue)}</span>}
        </span>
      </p>
      <p className="m-0 text-xs text-fg-3">Pagamentos, check-in e cancelamento são feitos em cada reserva.</p>
    </section>
  );
}
