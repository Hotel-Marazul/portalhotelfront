"use client";

import RatePlanSelect, { type RatePlanSelection } from "../categorias/RatePlanSelect";
import { formatReservationPickerDate } from "../../utils/reservation";
import { useState, type ReactNode } from "react";
import GuestFichaSheet from "../hospedes/GuestFichaSheet";
import { useOpenClientWhatsapp } from "../whatsapp/useOpenClientWhatsapp";
import type { AdditionalGuestChargeDto, ReservationDto, ReservationPricingDto } from "../../types/reservations";
import { formatCPF } from "../../utils/cpf";
import { calculateNights, formatCurrency, formatNights, formatStayPeriod } from "../../utils/format";
import Button from "../ui/Button";
import DatePicker from "../ui/DatePicker";
import Field from "../ui/Field";
import Input from "../ui/Input";
import { MANUAL_RATE_HINT, manualRateLabel } from "../nova-reserva/nova-reserva-data";
import Select from "../ui/Select";
import { priceRows, type PriceRow } from "./resumo-data";

export type MealPlan = "breakfast" | "half_board";

/** Quarto que a edição oferece: os ativos, com o atual sempre presente. */
export interface RoomOption {
  id: string;
  label: string;
  type: string;
  capacity: number;
}

export interface ResumoEdit {
  roomId: string;
  /** Null enquanto a lista de quartos carrega. */
  rooms: RoomOption[] | null;
  onRoom: (roomId: string) => void;
  checkIn: Date | null;
  checkOut: Date | null;
  mealPlan: MealPlan;
  ratePlan: RatePlanSelection;
  onRatePlan: (value: RatePlanSelection) => void;
  dailyRateOverride: string;
  discountAmount: string;
  priceOverrideReason: string;
  onCheckIn: (date: Date | null) => void;
  onCheckOut: (date: Date | null) => void;
  onMealPlan: (value: MealPlan) => void;
  onDailyRate: (value: string) => void;
  onDiscount: (value: string) => void;
  onReason: (value: string) => void;
  /** Só quando a reserva já tem diária ajustada. */
  onUseCategoryRate?: () => void;
  quotePending: boolean;
  quoteError: string | null;
}

interface Props {
  reservation: ReservationDto;
  /** Preço exibido: o salvo, ou a cotação nova durante a edição. */
  pricing: ReservationPricingDto | null | undefined;
  /** Adicionais por hóspede: os gravados, ou os da cotação durante a edição. */
  additionalGuests?: AdditionalGuestChargeDto[];
  edit: ResumoEdit | null;
}

function PriceRowView({ row }: { row: PriceRow }) {
  const money = (value: number) => (value < 0 ? `− ${formatCurrency(-value)}` : formatCurrency(value));
  switch (row.kind) {
    case "base":
      return (<>
        <dt>{row.label}{row.adjusted && <span className="text-warn"> · ajustada</span>}</dt>
        <dd className="m-0 text-right font-mono">{formatCurrency(row.value)}</dd>
      </>);
    case "guest":
      return (<>
        <dt className="pl-3 text-fg-2">+ {row.label}{row.detail && <span className="text-[11px] text-fg-3"> ({row.detail})</span>}</dt>
        <dd className="m-0 text-right font-mono">{row.value > 0 ? formatCurrency(row.value) : <span className="font-sans text-fg-3">não paga</span>}</dd>
      </>);
    case "empty":
      return (<>
        <dt className="text-fg-3">{row.label}</dt>
        <dd className="m-0 text-right font-mono text-fg-3">—</dd>
      </>);
    case "perDaily":
      return (<>
        <dt className="border-t border-border-soft pt-1.5 font-semibold">= <span className="font-mono">{formatCurrency(row.value)}</span> por diária</dt>
        <dd className="m-0 border-t border-border-soft pt-1.5" />
      </>);
    case "night":
      return (<>
        <dt className="text-fg-2"><span className="font-mono">{row.label}</span> {row.weekday}</dt>
        <dd className="m-0 text-right font-mono">{formatCurrency(row.value)}</dd>
      </>);
    case "nightRange":
      return (<>
        <dt className="text-fg-2">{row.label}</dt>
        <dd className="m-0 text-right font-mono">{formatCurrency(row.value)}</dd>
      </>);
    case "section":
      return (<>
        <dt className="pt-1 font-semibold">{row.label}</dt>
        <dd className="m-0" />
      </>);
    case "line":
      return (<>
        <dt className="text-fg-2">{row.label}</dt>
        <dd className="m-0 text-right font-mono">{money(row.value)}</dd>
      </>);
  }
}

const MEAL_LABELS: Record<MealPlan, string> = { breakfast: "Só café da manhã", half_board: "Meia pensão" };

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <>
      <dt className="text-fg-3">{label}</dt>
      <dd className="m-0 min-w-0">{children}</dd>
    </>
  );
}

function groupRoomOptions(rooms: RoomOption[]): Array<[string, RoomOption[]]> {
  const groups = new Map<string, RoomOption[]>();
  for (const room of rooms) groups.set(room.type, [...(groups.get(room.type) ?? []), room]);
  return [...groups.entries()].sort((a, b) => a[0].localeCompare(b[0], "pt-BR"));
}

export default function ReservaResumo({ reservation, pricing, additionalGuests = [], edit }: Props) {
  const [fichaOpen, setFichaOpen] = useState(false);
  const whatsapp = useOpenClientWhatsapp();
  const room = reservation.room;
  const roomText = room ? [room.displayNumber ?? (room.number !== undefined ? String(room.number) : room.name), room.type].filter(Boolean) : [];
  const total = pricing?.totalPrice ?? reservation.totalPrice;
  const clientName = reservation.client?.fullName || reservation.client?.name;
  // CPF inteiro, como no PDF da ficha.
  const cpf = reservation.client?.cpf;
  // Durante a edição as noites seguem as datas escolhidas.
  const priceCheckIn = edit?.checkIn ? formatReservationPickerDate(edit.checkIn) : reservation.checkInDate;
  const priceCheckOut = edit?.checkOut ? formatReservationPickerDate(edit.checkOut) : reservation.checkOutDate;
  const adjusting = edit && (edit.dailyRateOverride.trim() !== "" || Number(edit.discountAmount) > 0);

  return (
    <div className="flex flex-col gap-5">
      <dl className="m-0 grid grid-cols-[110px_minmax(0,1fr)] items-baseline gap-x-3 gap-y-2.5 text-[13px]">
        {!edit && (
          <Row label="Período">
            {formatStayPeriod(reservation.checkInDate, reservation.checkOutDate)} · {formatNights(calculateNights(reservation.checkInDate, reservation.checkOutDate))}
          </Row>
        )}
        {!edit && (
          <Row label="Quarto">
            {roomText.length ? <><span className="font-mono">{roomText[0]}</span>{roomText[1] ? ` · ${roomText[1]}` : ""}</> : "—"}
          </Row>
        )}
        {!edit && pricing?.ratePlan && <Row label="Tarifa">{pricing.ratePlan.name} · {pricing.ratePlan.billingMode === "package" ? "Pacote fechado" : "Diária especial"}</Row>}
        {!edit && <Row label="Alimentação">{pricing?.mealPlan ? MEAL_LABELS[pricing.mealPlan] : "—"}</Row>}
      </dl>

      {edit && (
        <div className="grid grid-cols-2 gap-3 max-[480px]:grid-cols-1">
          <Field label="Quarto" className="col-span-2 max-[480px]:col-span-1"
            hint={edit.roomId !== reservation.roomId && roomText[0] ? `Hoje no ${roomText[0]}. A troca só é salva se o quarto estiver livre nessas datas.` : undefined}>
            <Select value={edit.roomId} disabled={!edit.rooms} onChange={(event) => edit.onRoom(event.target.value)}>
              {!edit.rooms && <option value={edit.roomId}>{roomText.length ? `${roomText[0]}${roomText[1] ? ` · ${roomText[1]}` : ""}` : "Carregando quartos…"}</option>}
              {edit.rooms && groupRoomOptions(edit.rooms).map(([type, options]) => (
                <optgroup key={type} label={type}>
                  {options.map((option) => (
                    <option key={option.id} value={option.id}>{option.label} · até {option.capacity} pessoas</option>
                  ))}
                </optgroup>
              ))}
            </Select>
          </Field>
          <Field label="Check-in">
            <DatePicker value={edit.checkIn} onChange={edit.onCheckIn} />
          </Field>
          <Field label="Check-out" hint={edit.checkIn && edit.checkOut && edit.checkOut > edit.checkIn ? formatNights(calculateNights(edit.checkIn, edit.checkOut)) : undefined}>
            <DatePicker value={edit.checkOut} onChange={edit.onCheckOut} minDate={edit.checkIn ?? undefined} />
          </Field>
          <div className="col-span-2 max-[480px]:col-span-1"><RatePlanSelect value={edit.ratePlan} onChange={edit.onRatePlan} checkIn={edit.checkIn ? formatReservationPickerDate(edit.checkIn) : null} checkOut={edit.checkOut ? formatReservationPickerDate(edit.checkOut) : null} mealPlan={edit.mealPlan} /></div>
          <Field label="Alimentação" className="col-span-2 max-[480px]:col-span-1">
            <Select value={edit.mealPlan} onChange={(event) => edit.onMealPlan(event.target.value as MealPlan)}>
              <option value="breakfast">Só café</option>
              <option value="half_board">Meia pensão</option>
            </Select>
          </Field>
        </div>
      )}

      <section aria-labelledby="reserva-preco" className="flex flex-col gap-2 rounded-block bg-bg p-3.5">
        <h3 id="reserva-preco" className="m-0 text-[13px] font-semibold text-fg-2">
          {reservation.group ? <>Preço desta reserva · Quarto <span className="font-mono">{roomText[0] ?? "—"}</span></> : "Preço"}
        </h3>
        {reservation.detailsPending && (
          <p className="m-0 text-[13px] text-fg-2">Preço, alimentação e ocupação serão preenchidos no check-in.</p>
        )}
        {edit && edit.quotePending && <p role="status" className="m-0 text-[13px] text-fg-3">Calculando…</p>}
        {edit && edit.quoteError && <p role="alert" className="m-0 text-[13px] text-danger">{edit.quoteError}</p>}
        {reservation.detailsPending ? null : pricing ? (
          <dl className="m-0 grid grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-1.5 text-[13px]">
            {priceRows(pricing, additionalGuests, priceCheckIn, priceCheckOut).map((row, index) => (
              <div key={index} className="contents"><PriceRowView row={row} /></div>
            ))}
            <dt className="border-t border-border-soft pt-2 font-semibold">Total{pricing.nights ? ` · ${pricing.nights} ${pricing.nights === 1 ? "diária" : "diárias"}` : ""}</dt>
            <dd className="m-0 border-t border-border-soft pt-2 text-right font-mono font-semibold">{formatCurrency(total)}</dd>
          </dl>
        ) : (
          <>
            <p className="m-0 text-[13px] text-fg-2">O detalhamento será calculado pelo servidor ao salvar esta reserva.</p>
            {!edit && !reservation.detailsPending && typeof reservation.totalPrice === "number" && (
              <p className="m-0 flex justify-between text-[13px]"><span className="font-semibold">Total</span><span className="font-mono">{formatCurrency(reservation.totalPrice)}</span></p>
            )}
          </>
        )}
        {!edit && pricing?.priceSource === "manual" && (
          <p className="m-0 text-xs leading-relaxed text-warn-fg">
            {pricing.dailyRate === null ? "Total do pacote ajustado para " : "Diária total do quarto ajustada para "}
            {formatCurrency(pricing.dailyRate ?? pricing.baseTotal ?? 0)}{pricing.overrideReason ? `: “${pricing.overrideReason}”.` : "."}
          </p>
        )}
        {!edit && pricing?.priceSource !== "manual" && pricing?.overrideReason && (
          <p className="m-0 text-xs leading-relaxed text-fg-2">Motivo do desconto: “{pricing.overrideReason}”.</p>
        )}
      </section>

      {edit && (
        <div className="grid grid-cols-2 gap-3 max-[480px]:grid-cols-1">
          <Field label={`${manualRateLabel(edit.ratePlan?.billingMode ?? (edit.ratePlan ? reservation.pricing?.ratePlan?.billingMode : undefined))} (opcional)`}
            hint={`${MANUAL_RATE_HINT} Vazio usa a tarifa; preenchido vale só para esta reserva.`}>
            <Input type="number" min={0.01} step="0.01" className="[&_input]:font-mono" value={edit.dailyRateOverride} onChange={(event) => edit.onDailyRate(event.target.value)} />
          </Field>
          <Field label="Desconto total (opcional)">
            <Input type="number" min={0} step="0.01" className="[&_input]:font-mono" value={edit.discountAmount} onChange={(event) => edit.onDiscount(event.target.value)} />
          </Field>
          {adjusting && (
            <Field label="Motivo do ajuste" required hint="Fica registrado com o usuário que lançou a alteração." className="col-span-2 max-[480px]:col-span-1">
              <Input value={edit.priceOverrideReason} onChange={(event) => edit.onReason(event.target.value)} />
            </Field>
          )}
          {edit.onUseCategoryRate && (
            <Button variant="ghost" size="sm" className="col-span-2 justify-self-start text-accent max-[480px]:col-span-1" onClick={edit.onUseCategoryRate}>
              Usar tarifa da categoria
            </Button>
          )}
        </div>
      )}

      <section aria-labelledby="reserva-cliente" className="flex flex-col gap-1.5">
        <h3 id="reserva-cliente" className="m-0 text-[13px] font-semibold text-fg-2">Cliente</h3>
        <div className="flex items-center justify-between gap-3">
          <span className="flex min-w-0 flex-col">
            <span className="truncate font-medium">{clientName || "—"}</span>
            {cpf && <span className="text-xs text-fg-3">CPF <span className="font-mono">{formatCPF(cpf)}</span></span>}
          </span>
          {reservation.clientId && (
            <span className="flex shrink-0 items-center gap-3">
              <button type="button" disabled={whatsapp.busy} onClick={() => void whatsapp.open(reservation.clientId)}
                className="cursor-pointer border-0 bg-transparent p-0 text-[13px] text-accent hover:underline disabled:cursor-wait disabled:opacity-60">
                WhatsApp
              </button>
              <button type="button" onClick={() => setFichaOpen(true)} className="cursor-pointer border-0 bg-transparent p-0 text-[13px] text-accent hover:underline">
                Ver ficha
              </button>
            </span>
          )}
        </div>
      </section>

      {/* Ficha completa por cima da reserva: fechar volta para a reserva. */}
      <GuestFichaSheet clientId={fichaOpen ? reservation.clientId ?? null : null} onClose={() => setFichaOpen(false)} />
    </div>
  );
}
