"use client";

import Link from "next/link";
import { ArrowUpRight, Plus } from "lucide-react";
import { formatCurrency } from "../../utils/format";
import { ReservationStatusChip } from "../ui/StatusChip";
import type { ReservationStatus } from "../../types/reservations";
import { firstFreeStretch, newReservationHref, reservationHref, shortDate, type AssistantCard, type AssistantReservationLine, type AssistantRoomRef } from "./assistant-context";

const nightsText = (nights: number) => `${nights} ${nights === 1 ? "noite" : "noites"}`;
const peopleText = (people: number) => `${people} ${people === 1 ? "pessoa" : "pessoas"}`;

function NewReservation({ room, checkIn, checkOut }: { room: AssistantRoomRef; checkIn: string; checkOut: string }) {
  const href = newReservationHref(room.id, checkIn, checkOut);
  if (!href) return null;
  return <Link href={href} aria-label={`Nova reserva no quarto ${room.label}`}
    className="inline-flex min-h-8 items-center gap-1 rounded-control px-2 text-xs font-medium text-accent hover:bg-muted">
    <Plus aria-hidden="true" className="size-3" />Nova reserva
  </Link>;
}

function RoomRow({ room, checkIn, checkOut, detail }: { room: AssistantRoomRef; checkIn: string; checkOut: string; detail?: string }) {
  return <li className="flex items-center justify-between gap-2 py-0.5">
    <span className="text-sm"><span className="font-mono font-medium">{room.label}</span>
      <span className="text-xs text-fg-3"> · até {room.capacity}{detail ? ` · ${detail}` : ""}</span></span>
    <NewReservation room={room} checkIn={checkIn} checkOut={checkOut} />
  </li>;
}

function Availability({ card }: { card: Extract<AssistantCard, { kind: "availability" }> }) {
  const total = card.categories.reduce((sum, category) => sum + category.rooms.length, 0);
  return <>
    <p className="m-0 text-xs text-fg-3">
      {shortDate(card.checkIn, true)} → {shortDate(card.checkOut, true)} · {nightsText(card.nights)} · {peopleText(card.guests)} · {total} {total === 1 ? "quarto livre" : "quartos livres"}
    </p>
    {card.categories.map((category) => <section key={category.name} aria-label={category.name}>
      <h4 className="m-0 mt-1 text-xs font-semibold text-fg-2">{category.name} <span className="font-normal text-fg-3">({category.rooms.length})</span></h4>
      <ul className="m-0 list-none p-0">{category.rooms.map((room) => <RoomRow key={room.id} room={room} checkIn={card.checkIn} checkOut={card.checkOut} />)}</ul>
    </section>)}
    {card.partial.length > 0 && <section aria-label="Livres em parte do período">
      <h4 className="m-0 mt-1 text-xs font-semibold text-fg-2">Livres em parte das noites</h4>
      <ul className="m-0 list-none p-0">{card.partial.map(({ room, category, freeNights }) => {
        const stretch = firstFreeStretch(freeNights);
        return <RoomRow key={room.id} room={room} checkIn={stretch?.checkIn ?? ""} checkOut={stretch?.checkOut ?? ""}
          detail={`${category} · livre ${freeNights.map((night) => shortDate(night)).join(", ")}`} />;
      })}</ul>
    </section>}
  </>;
}

function ReservationRow({ item, showMoney }: { item: AssistantReservationLine; showMoney?: boolean }) {
  const href = reservationHref(item.id);
  return <li className="flex flex-col gap-0.5 border-t border-rule py-1.5 first:border-t-0">
    <div className="flex items-center justify-between gap-2">
      <span className="min-w-0 truncate text-sm font-medium">{item.guest}</span>
      <ReservationStatusChip status={item.status as ReservationStatus} />
    </div>
    <span className="text-xs text-fg-3">
      Quarto <span className="font-mono">{item.room}</span> · {shortDate(item.checkIn)} → {shortDate(item.checkOut)} · {peopleText(item.people)}
    </span>
    {showMoney && item.balanceDue !== undefined && <span className={item.balanceDue > 0 ? "text-xs font-medium text-warn-fg" : "text-xs text-fg-3"}>
      {item.balanceDue > 0 ? `Saldo a pagar ${formatCurrency(item.balanceDue)}` : "Sem saldo a pagar"}
    </span>}
    {item.notes && <span className="text-xs text-fg-2">Obs.: {item.notes}</span>}
    {href && <Link href={href} className="inline-flex min-h-7 w-fit items-center gap-1 text-xs text-accent hover:underline">Ver reserva<ArrowUpRight aria-hidden="true" className="size-3" /></Link>}
  </li>;
}

function Day({ card }: { card: Extract<AssistantCard, { kind: "day" }> }) {
  const groups = [["Entradas", card.arrivals], ["Saídas", card.departures], [card.isToday ? "Hospedados" : "Continuam hospedados", card.staying]] as const;
  return <>
    <p className="m-0 text-xs text-fg-3">{card.isToday ? "Hoje" : shortDate(card.date, true)} · {card.arrivals.length} entradas · {card.departures.length} saídas · {card.staying.length} hospedados</p>
    {groups.map(([title, items]) => items.length > 0 && <section key={title} aria-label={title}>
      <h4 className="m-0 mt-1 text-xs font-semibold text-fg-2">{title} ({items.length})</h4>
      <ul className="m-0 list-none p-0">{items.slice(0, 12).map((item) => <ReservationRow key={item.id} item={item} />)}</ul>
      {items.length > 12 && <p className="m-0 text-[11px] text-fg-3">Mais {items.length - 12} na tela Hoje ou na Agenda.</p>}
    </section>)}
    {card.isToday && (card.toClean.length > 0 || card.maintenance.length > 0) && <p className="m-0 text-xs text-fg-2">
      {card.toClean.length > 0 && <>A limpar: <span className="font-mono">{card.toClean.join(", ")}</span>. </>}
      {card.maintenance.length > 0 && <>Em manutenção: <span className="font-mono">{card.maintenance.join(", ")}</span>.</>}
    </p>}
  </>;
}

const TITLES: Record<AssistantCard["kind"], string> = { availability: "Quartos livres", day: "Movimento do dia", reservations: "Reservas" };

export default function AssistantCards({ cards }: { cards: AssistantCard[] }) {
  return <>{cards.map((card, index) => <div key={index} className="flex flex-col gap-1 rounded-control border border-border-soft bg-bg px-3 py-2">
    <h3 className="m-0 text-[11px] font-semibold uppercase tracking-wide text-fg-3">{card.kind === "reservations" ? card.title : TITLES[card.kind]}</h3>
    {card.kind === "availability" && <Availability card={card} />}
    {card.kind === "day" && <Day card={card} />}
    {card.kind === "reservations" && <>
      {card.items.length === 0 && <p className="m-0 text-sm text-fg-2">Nenhuma reserva encontrada.</p>}
      <ul className="m-0 list-none p-0">{card.items.map((item) => <ReservationRow key={item.id} item={item} showMoney />)}</ul>
      {card.total > card.items.length && <p className="m-0 text-[11px] text-fg-3">Mostrando {card.items.length} de {card.total}. Refine o nome para achar as outras.</p>}
    </>}
  </div>)}</>;
}
