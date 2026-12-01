"use client";

import * as Popover from "@radix-ui/react-popover";
import { useId, useState, useSyncExternalStore, type FormEvent } from "react";
import { DayPicker, type DateRange } from "react-day-picker";
import { ptBR } from "react-day-picker/locale";
import { Minus, Plus } from "lucide-react";
import WhatsappIcon from "./WhatsappIcon";
import {
  MAX_ADULTS, MAX_CHILD_AGE, MAX_CHILDREN, describeGuests, formatDateBR, fromIsoDate, getStayRequestUrl,
  isStayValid, nightsBetween, toIsoDate, validateStay, type StayRequest,
} from "./booking-request";
import { fraunces } from "../../styles/fonts";
import styles from "./landing.module.css";

type Props = { stay: StayRequest; onChange: (stay: StayRequest) => void; today: string | null };

const subscribeToResize = (callback: () => void) => {
  const query = window.matchMedia("(min-width: 860px)");
  query.addEventListener("change", callback);
  return () => query.removeEventListener("change", callback);
};

function useTwoMonths() {
  return useSyncExternalStore(subscribeToResize, () => window.matchMedia("(min-width: 860px)").matches, () => true);
}

// Dia do calendário estilizado pelas classes do CSS module, sem o CSS da biblioteca.
const calendarClassNames = {
  root: styles.calendar, months: styles.calMonths, month: styles.calMonth, month_caption: styles.calCaption,
  caption_label: styles.calCaptionLabel, nav: styles.calNav, button_previous: styles.calNavButton,
  button_next: styles.calNavButton, chevron: styles.calChevron, month_grid: styles.calGrid, weekday: styles.calWeekday,
  day: styles.calDay, day_button: styles.calDayButton, today: styles.calToday, disabled: styles.calDisabled,
  outside: styles.calOutside, hidden: styles.calHidden, range_start: styles.calRangeStart,
  range_middle: styles.calRangeMiddle, range_end: styles.calRangeEnd, selected: styles.calSelected,
};

const popoverClass = `${styles.popover} ${fraunces.variable}`;

export default function BookingBar({ stay, onChange, today }: Props) {
  const [datesOpen, setDatesOpen] = useState(false);
  const [guestsOpen, setGuestsOpen] = useState(false);
  const [attempted, setAttempted] = useState(false);
  const twoMonths = useTwoMonths();
  const errorId = useId();
  const reference = today ?? "0000-00-00";
  const errors = validateStay(stay, reference);
  const datesError = attempted ? errors.dates : undefined;
  const agesMissing = attempted && errors.missingAges.length > 0;
  const nights = stay.checkIn && stay.checkOut && stay.checkOut > stay.checkIn ? nightsBetween(stay.checkIn, stay.checkOut) : null;

  const range: DateRange | undefined = stay.checkIn
    ? { from: fromIsoDate(stay.checkIn), to: stay.checkOut ? fromIsoDate(stay.checkOut) : undefined }
    : undefined;

  const selectRange = (next: DateRange | undefined) => {
    const checkIn = next?.from ? toIsoDate(next.from) : null;
    const checkOut = next?.to && checkIn && toIsoDate(next.to) > checkIn ? toIsoDate(next.to) : null;
    onChange({ ...stay, checkIn, checkOut });
    if (checkIn && checkOut) setDatesOpen(false);
  };

  const setChildren = (count: number) => {
    const childAges = stay.childAges.slice(0, count);
    while (childAges.length < count) childAges.push(null);
    onChange({ ...stay, childAges });
  };

  const submit = (event: FormEvent) => {
    event.preventDefault();
    setAttempted(true);
    if (!isStayValid(stay, reference)) {
      // Abre direto o que falta, em vez de só avisar.
      if (errors.dates) setDatesOpen(true);
      else setGuestsOpen(true);
      return;
    }
    window.open(getStayRequestUrl(stay), "_blank", "noopener,noreferrer");
  };

  return (
    <section className={styles.booking} aria-labelledby="booking-title">
      <h2 id="booking-title" className={styles.srOnly}>Consultar datas</h2>
      <form className={styles.bookingForm} onSubmit={submit} noValidate aria-describedby={attempted ? errorId : undefined}>
        <Popover.Root open={datesOpen} onOpenChange={setDatesOpen}>
          <Popover.Trigger className={styles.bookingDates} data-invalid={!!datesError}
            aria-label={`Datas da estadia: entrada ${stay.checkIn ? formatDateBR(stay.checkIn) : "a escolher"}, saída ${stay.checkOut ? formatDateBR(stay.checkOut) : "a escolher"}`}>
            <span className={styles.bookingField}>
              <span className={styles.bookingLabel}>Entrada</span>
              <span className={styles.bookingValue} data-empty={!stay.checkIn}>{stay.checkIn ? formatDateBR(stay.checkIn) : "Escolher"}</span>
            </span>
            <span className={styles.bookingField}>
              <span className={styles.bookingLabel}>Saída{nights ? ` · ${nights} ${nights === 1 ? "noite" : "noites"}` : ""}</span>
              <span className={styles.bookingValue} data-empty={!stay.checkOut}>{stay.checkOut ? formatDateBR(stay.checkOut) : "Escolher"}</span>
            </span>
          </Popover.Trigger>
          <Popover.Portal>
            <Popover.Content className={popoverClass} align="start" sideOffset={10} collisionPadding={12}>
              <DayPicker mode="range" locale={ptBR} numberOfMonths={twoMonths ? 2 : 1} selected={range} onSelect={selectRange}
                disabled={today ? { before: fromIsoDate(today) } : undefined} defaultMonth={range?.from ?? (today ? fromIsoDate(today) : undefined)}
                resetOnSelect autoFocus classNames={calendarClassNames} />
              <p className={styles.popoverHint}>
                {stay.checkIn && !stay.checkOut ? "Agora escolha o dia da saída." : "Escolha o dia da entrada e depois o da saída."}
              </p>
            </Popover.Content>
          </Popover.Portal>
        </Popover.Root>

        <Popover.Root open={guestsOpen} onOpenChange={setGuestsOpen}>
          <Popover.Trigger className={styles.bookingGuests} data-invalid={agesMissing}>
            <span className={styles.bookingField}>
              <span className={styles.bookingLabel}>Hóspedes</span>
              <span className={styles.bookingValue}>{describeGuests({ ...stay, childAges: stay.childAges.map(() => null) })}</span>
            </span>
          </Popover.Trigger>
          <Popover.Portal>
            <Popover.Content className={popoverClass} align="start" sideOffset={10} collisionPadding={12}>
              <Stepper label="Adultos" hint={`${MAX_CHILD_AGE + 1} anos ou mais`} value={stay.adults} min={1} max={MAX_ADULTS}
                onChange={adults => onChange({ ...stay, adults })} />
              <Stepper label="Crianças" hint={`Até ${MAX_CHILD_AGE} anos`} value={stay.childAges.length} min={0} max={MAX_CHILDREN}
                onChange={setChildren} />
              {stay.childAges.length > 0 && (
                <div className={styles.childAges}>
                  <p>A idade muda o valor da diária.</p>
                  {stay.childAges.map((age, index) => (
                    <label key={index} data-invalid={attempted && age === null}>
                      <span>{index + 1}ª criança</span>
                      <select value={age ?? ""} aria-invalid={attempted && age === null}
                        onChange={event => {
                          const childAges = [...stay.childAges];
                          childAges[index] = event.target.value === "" ? null : Number(event.target.value);
                          onChange({ ...stay, childAges });
                        }}>
                        <option value="">Idade</option>
                        <option value="0">Menos de 1 ano</option>
                        {Array.from({ length: MAX_CHILD_AGE }, (_, i) => i + 1).map(years => (
                          <option key={years} value={years}>{years} {years === 1 ? "ano" : "anos"}</option>
                        ))}
                      </select>
                    </label>
                  ))}
                </div>
              )}
              <Popover.Close className={styles.popoverDone}>Pronto</Popover.Close>
            </Popover.Content>
          </Popover.Portal>
        </Popover.Root>

        <button type="submit" className={`${styles.primaryButton} ${styles.bookingSubmit}`}>
          <WhatsappIcon aria-hidden="true" />Consultar disponibilidade
        </button>
      </form>
      <p id={errorId} className={styles.bookingNote} role={attempted && (datesError || agesMissing) ? "alert" : undefined}
        data-error={!!(datesError || agesMissing)}>
        {datesError ?? (agesMissing ? "Escolha a idade de cada criança." : "Você fala direto com a recepção pelo WhatsApp. Nada é cobrado agora.")}
      </p>
    </section>
  );
}

function Stepper({ label, hint, value, min, max, onChange }: {
  label: string; hint?: string; value: number; min: number; max: number; onChange: (value: number) => void;
}) {
  const id = useId();
  return (
    <div className={styles.guestRow} role="group" aria-labelledby={id}>
      <span id={id}><strong>{label}</strong>{hint && <small>{hint}</small>}</span>
      <span className={styles.stepper}>
        <button type="button" aria-label={`Menos ${label.toLowerCase()}`} disabled={value <= min} onClick={() => onChange(value - 1)}><Minus aria-hidden="true" /></button>
        <output aria-live="polite">{value}</output>
        <button type="button" aria-label={`Mais ${label.toLowerCase()}`} disabled={value >= max} onClick={() => onChange(value + 1)}><Plus aria-hidden="true" /></button>
      </span>
    </div>
  );
}
