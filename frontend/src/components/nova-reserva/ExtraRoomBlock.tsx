"use client";

import { useEffect, useMemo } from "react";
import { X } from "lucide-react";
import RatePlanSelect from "../categorias/RatePlanSelect";
import { useReservationQuote } from "../../hooks/useReservationQuote";
import type { ReservationPricingDto } from "../../types/reservations";
import type { RatePlan } from "../../types/rate-plans";
import Button from "../ui/Button";
import Field from "../ui/Field";
import Input from "../ui/Input";
import Segmented from "../ui/Segmented";
import PartyEditor, { type AgeRule } from "./PartyEditor";
import RoomPicker from "./RoomPicker";
import {
  COUPLE_MIN_AGE, MANUAL_RATE_HINT, excludedRoomsMessage, extraRoomPayload, groupDailyRate, groupRooms, manualRateLabel,
  type AvailableRoom, type CategoryRates, type ExtraRoom, type PriceAdjustment,
} from "./nova-reserva-data";

export { emptyExtraRoom, extraRoomPayload, type ExtraRoom } from "./nova-reserva-data";

const MEAL_PLANS = [
  { value: "breakfast" as const, label: "Só café" },
  { value: "half_board" as const, label: "Meia pensão" },
];

interface ExtraRoomBlockProps {
  index: number;
  value: ExtraRoom;
  onChange: (next: ExtraRoom) => void;
  onRemove: () => void;
  onPricing: (key: string, pricing: ReservationPricingDto | null, error: string | null) => void;
  clientId: string | null;
  checkIn: string | null;
  checkOut: string | null;
  availableRooms: AvailableRoom[];
  /** Quartos já escolhidos em outros blocos. */
  takenRoomIds: string[];
  categoryNames: Record<string, string>;
  categoryRates: Record<string, CategoryRates>;
  ratePlans: RatePlan[];
  pricingRules: AgeRule[];
  rulesError: string | null;
  roomStatus: "idle" | "loading" | "error" | "ready";
  availabilityError: string | null;
  onRetry: () => void;
  checkedAt: Date | null;
  disabled?: boolean;
}

export default function ExtraRoomBlock(props: ExtraRoomBlockProps) {
  const { value, onChange, onPricing, index } = props;
  const set = (patch: Partial<ExtraRoom>) => onChange({ ...value, ...patch });
  const guestCount = 1 + value.companions.length;
  const { groups, excluded } = useMemo(
    () => groupRooms(props.availableRooms.filter((room) => !props.takenRoomIds.includes(room.id)), guestCount, props.categoryNames),
    [props.availableRooms, props.takenRoomIds, guestCount, props.categoryNames],
  );
  const selectedRoom = groups.flatMap((group) => group.rooms).find((room) => room.id === value.roomId) ?? null;
  const payload = extraRoomPayload(value);
  const quote = useReservationQuote(props.clientId && props.checkIn && props.checkOut && selectedRoom && payload.error === null
    ? { clientId: props.clientId, checkInDate: props.checkIn, checkOutDate: props.checkOut, ...payload.body }
    : null);

  useEffect(() => {
    onPricing(value.key, quote.pricing, quote.error ?? (payload.error !== null && value.roomId ? payload.error : null));
  }, [onPricing, value.key, value.roomId, quote.pricing, quote.error, payload.error]);

  // Quarto que saiu da lista (ocupação maior, escolhido em outro bloco) deixa de estar escolhido.
  const loading = props.roomStatus === "loading";
  useEffect(() => {
    if (value.roomId && !loading && !selectedRoom) onChange({ ...value, roomId: "" });
  }, [value, loading, selectedRoom, onChange]);

  const adjustmentError = payload.error;
  const adjusting = value.adjustment.dailyRateOverride.trim() !== "" || Number(value.adjustment.discountAmount.replace(",", ".")) > 0;
  const setAdjustment = (field: keyof PriceAdjustment, text: string) => set({ adjustment: { ...value.adjustment, [field]: text } });

  return (
    <section aria-labelledby={`nr-quarto-extra-${value.key}`} className="flex flex-col gap-2.5 rounded-block border border-rule p-3.5">
      <div className="flex items-center justify-between gap-2">
        <h2 id={`nr-quarto-extra-${value.key}`} className="m-0 text-[15px] font-semibold">Quarto {index + 2}</h2>
        <Button variant="ghost" size="sm" className="hover:text-danger" disabled={props.disabled} onClick={props.onRemove}>
          <X aria-hidden="true" />
          Tirar este quarto
        </Button>
      </div>
      <PartyEditor companions={value.companions} onChange={(companions) => set({ companions })} pricingRules={props.pricingRules}
        mealPlan={value.mealPlan} rulesError={props.rulesError} showRules={Boolean(quote.error)} disabled={props.disabled} />
      <div className="flex justify-end">
        <Segmented label={`Alimentação do quarto ${index + 2}`} value={value.mealPlan} onChange={(mealPlan) => set({ mealPlan })} options={MEAL_PLANS} />
      </div>
      <RatePlanSelect value={value.ratePlan} onChange={(ratePlan) => set({ ratePlan })} checkIn={props.checkIn} checkOut={props.checkOut}
        mealPlan={value.mealPlan} categoryId={selectedRoom?.categoryId ?? undefined} disabled={props.disabled} />
      <RoomPicker
        groups={groups}
        excludedMessage={excludedRoomsMessage(excluded)}
        selectedId={value.roomId}
        onSelect={(roomId) => set({ roomId })}
        status={props.roomStatus}
        error={props.availabilityError}
        onRetry={props.onRetry}
        checkedAt={props.checkedAt}
        disabled={props.disabled}
        priceFor={(group) => groupDailyRate(props.categoryRates[group.key], {
          mealPlan: value.mealPlan,
          single: !value.companions.some((companion) => companion.age >= COUPLE_MIN_AGE),
          planRates: value.ratePlan ? props.ratePlans.find((plan) => plan.id === value.ratePlan?.id)?.rates ?? [] : null,
        })}
      />
      <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
        <Field label={manualRateLabel(value.ratePlan?.billingMode)} hint={MANUAL_RATE_HINT}>
          <Input inputMode="decimal" placeholder={value.ratePlan ? "vazio = valor da tarifa" : "vazio = tarifa da categoria"} className="[&_input]:font-mono"
            value={value.adjustment.dailyRateOverride} disabled={props.disabled} onChange={(event) => setAdjustment("dailyRateOverride", event.target.value)} />
        </Field>
        <Field label="Desconto total">
          <Input inputMode="decimal" placeholder="R$ 0,00" className="[&_input]:font-mono" value={value.adjustment.discountAmount}
            disabled={props.disabled} onChange={(event) => setAdjustment("discountAmount", event.target.value)} />
        </Field>
        {adjusting && (
          <Field label="Motivo do ajuste" required error={adjustmentError} className="sm:col-span-2">
            <Input placeholder="Fica registrado com o seu nome" value={value.adjustment.priceOverrideReason} disabled={props.disabled}
              onChange={(event) => setAdjustment("priceOverrideReason", event.target.value)} />
          </Field>
        )}
      </div>
    </section>
  );
}
