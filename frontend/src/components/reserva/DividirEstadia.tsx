"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Loader2, Search, UserPlus } from "lucide-react";
import apiClient from "../../services/api";
import type { ReservationDto } from "../../types/reservations";
import { apiErrorMessage } from "../../utils/api-error";
import { formatCurrency, formatNights, formatPhone } from "../../utils/format";
import { getIdempotencyAttempt, requestFingerprint, type IdempotencyAttempt } from "../../utils/idempotency";
import { formatReservationPickerDate, parseReservationPickerDate } from "../../utils/reservation";
import { clientPayload, emptyClientForm, roomLabel, validateClientForm, type AvailableRoom } from "../nova-reserva/nova-reserva-data";
import Button from "../ui/Button";
import DatePicker from "../ui/DatePicker";
import Field from "../ui/Field";
import Input from "../ui/Input";
import Segmented from "../ui/Segmented";
import Select from "../ui/Select";
import { toast } from "../ui/Toast";
import { cx } from "../ui/cx";
import {
  HOLDER_KEY,
  PIECE_LABELS,
  buildSplitBody,
  initialSplitState,
  isManualRate,
  orphanSide,
  previewTotal,
  pricedPieces,
  shortDate,
  shortPeriod,
  sideGuests,
  splitDateBounds,
  splitPeople,
  type SplitFormState,
  type SplitPreview,
} from "./dividir-estadia-data";

export interface SplitFooterState {
  ready: boolean;
  submitting: boolean;
  /** Confirma a divisão (botão do rodapé do drawer). */
  submit?: () => void;
}

interface Props {
  reservation: ReservationDto;
  /** Divisão gravada: a original atualizada (com o grupo). */
  onDone: (original: ReservationDto) => void;
  /** Avisa o rodapé do drawer se dá para confirmar. */
  onFooterChange: (state: SplitFooterState) => void;
}

interface FoundClient { id: string; fullName: string; fone?: string; email?: string }

const LEAVE = "leave";

// Liga o novo titular a um cadastro: busca já preenchida com o nome do acompanhante, ou cadastro rápido com nome e telefone.
function HolderClientPicker({ guestName, excludeClientId, selected, onSelect }: {
  guestName: string;
  excludeClientId: string;
  selected: FoundClient | null;
  onSelect: (client: FoundClient | null) => void;
}) {
  const [mode, setMode] = useState<"search" | "new">("search");
  const [search, setSearch] = useState(guestName);
  const [results, setResults] = useState<FoundClient[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [name, setName] = useState(guestName);
  const [phone, setPhone] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [creating, setCreating] = useState(false);
  const term = search.trim();

  useEffect(() => {
    setResults([]);
    setSearchError(null);
    if (selected || mode !== "search" || term.length < 2) {
      setSearching(false);
      return;
    }
    let cancelled = false;
    setSearching(true);
    const timer = window.setTimeout(() => {
      apiClient.get<{ items: FoundClient[] } | FoundClient[]>("/api/client", { params: { page: 1, pageSize: 6, search: term } })
        .then(({ data }) => {
          if (cancelled) return;
          const items = Array.isArray(data) ? data : data.items ?? [];
          setResults(items.filter((client) => client.id !== excludeClientId));
        })
        .catch((error) => { if (!cancelled) setSearchError(apiErrorMessage(error, "Não foi possível buscar os hóspedes.")); })
        .finally(() => { if (!cancelled) setSearching(false); });
    }, 300);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [term, selected, mode, excludeClientId]);

  const create = async () => {
    if (creating) return;
    const form = { ...emptyClientForm, fullName: name, fone: phone };
    const errors = validateClientForm(form);
    const first = errors.fullName ?? errors.fone;
    if (first) {
      setFormError(first);
      return;
    }
    setFormError(null);
    setCreating(true);
    try {
      const { data } = await apiClient.post<FoundClient>("/api/client/create", clientPayload(form));
      toast.success("Hóspede cadastrado.");
      onSelect({ id: data.id, fullName: data.fullName ?? name.trim(), fone: data.fone ?? phone });
      setMode("search");
    } catch (error) {
      setFormError(apiErrorMessage(error, "Erro ao cadastrar hóspede."));
    } finally {
      setCreating(false);
    }
  };

  if (selected) {
    return (
      <div className="flex items-center gap-3 rounded-block bg-muted px-3 py-2">
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="truncate text-[13px] font-medium">{selected.fullName}</span>
          <span className="truncate text-xs text-fg-2">{formatPhone(selected.fone) || selected.email || "Sem contato cadastrado"}</span>
        </span>
        <Button size="sm" variant="ghost" onClick={() => onSelect(null)}>Trocar</Button>
      </div>
    );
  }

  if (mode === "new") {
    return (
      <div className="flex flex-col gap-2" onKeyDown={(event) => {
        if (event.key === "Enter" && event.target instanceof HTMLInputElement) { event.preventDefault(); void create(); }
      }}>
        <div className="grid grid-cols-2 gap-2 max-[480px]:grid-cols-1">
          <Field label="Nome completo" required>
            <Input value={name} disabled={creating} onChange={(event) => setName(event.target.value)} />
          </Field>
          <Field label="Telefone" required>
            <Input value={phone} inputMode="tel" disabled={creating} onChange={(event) => setPhone(event.target.value)} />
          </Field>
        </div>
        {formError && <p role="alert" className="m-0 text-xs text-danger">{formError}</p>}
        <div className="flex flex-wrap gap-2">
          <Button size="sm" variant="primary" onClick={() => void create()} disabled={creating}>
            {creating ? <Loader2 aria-hidden="true" className="animate-spin" /> : <UserPlus aria-hidden="true" />}
            Cadastrar
          </Button>
          <Button size="sm" variant="ghost" onClick={() => setMode("search")} disabled={creating}>Buscar cadastro</Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-1.5">
      <Input
        icon={<Search />}
        type="search"
        aria-label="Buscar hóspede por nome, telefone ou CPF"
        placeholder="Buscar por nome, telefone ou CPF"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
      />
      {term.length >= 2 && (
        <div aria-live="polite" className="flex flex-col">
          {searching && <span className="py-1.5 text-[13px] text-fg-3">Buscando…</span>}
          {searchError && <span role="alert" className="py-1.5 text-[13px] text-danger">{searchError}</span>}
          {!searching && !searchError && results.length === 0 && <span className="py-1.5 text-[13px] text-fg-3">Nenhum cadastro encontrado.</span>}
          {!searching && results.length > 0 && (
            <ul className="m-0 flex list-none flex-col p-0">
              {results.map((client) => (
                <li key={client.id} className="border-b border-rule last:border-b-0">
                  <button type="button" onClick={() => onSelect(client)}
                    className="flex w-full items-center justify-between gap-3 rounded-bar px-2 py-1.5 text-left hover:bg-muted">
                    <span className="truncate text-[13px]">{client.fullName}</span>
                    <span className="shrink-0 truncate text-xs text-fg-3">{formatPhone(client.fone) || client.email}</span>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      <Button size="sm" variant="ghost" className="self-start" onClick={() => { setName(term || guestName); setMode("new"); }}>
        <UserPlus aria-hidden="true" />
        Sem cadastro? Cadastrar com nome e telefone
      </Button>
    </div>
  );
}

export default function DividirEstadia({ reservation, onDone, onFooterChange }: Props) {
  const [form, setForm] = useState<SplitFormState>(() => initialSplitState(reservation));
  const [holderClient, setHolderClient] = useState<FoundClient | null>(null);
  const [rooms, setRooms] = useState<AvailableRoom[]>([]);
  const [roomsLoading, setRoomsLoading] = useState(false);
  const [roomsError, setRoomsError] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ fingerprint: string; data: SplitPreview } | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [attempt, setAttempt] = useState<IdempotencyAttempt | null>(null);
  const submittingRef = useRef(false);
  const roomsRequestId = useRef(0);

  const bounds = splitDateBounds(reservation.checkInDate, reservation.checkOutDate);
  const people = useMemo(() => splitPeople(reservation), [reservation]);
  const holderMoves = form.moving.includes(HOLDER_KEY);
  const moversCount = form.moving.length;
  const orphan = orphanSide(holderMoves, form.destination);
  const orphanCandidates = useMemo(() => {
    if (!orphan) return [];
    const names = new Map(people.map((person) => [person.key, person.name]));
    return sideGuests(reservation.guests, form.moving, orphan).map((guest) => ({ id: guest.id, name: names.get(guest.id) ?? guest.name }));
  }, [orphan, reservation.guests, form.moving, people]);
  const manual = isManualRate(reservation);
  const checkOut = formatReservationPickerDate(parseReservationPickerDate(reservation.checkOutDate));
  const currentRoomLabel = reservation.room?.displayNumber ?? (reservation.room?.number !== undefined ? String(reservation.room.number) : "");

  const built = useMemo(() => buildSplitBody(form, reservation), [form, reservation]);
  const body = "body" in built ? built.body : null;
  const fingerprint = body ? requestFingerprint(body) : null;
  const previewIsCurrent = Boolean(preview && fingerprint && preview.fingerprint === fingerprint);

  // Quem muda ou o titular escolhido deixou de valer: limpa a escolha do novo titular.
  useEffect(() => {
    if (form.newHolderGuestId && !orphanCandidates.some((guest) => guest.id === form.newHolderGuestId)) {
      setForm((prev) => ({ ...prev, newHolderGuestId: null, newHolderClientId: null }));
      setHolderClient(null);
    }
  }, [form.newHolderGuestId, orphanCandidates]);

  // Quartos livres de data da divisão até a saída, para quem muda; sem o quarto atual.
  useEffect(() => {
    const requestId = ++roomsRequestId.current;
    setRoomsError(null);
    if (!form.splitDate || !checkOut) {
      setRooms([]);
      return;
    }
    let cancelled = false;
    setRoomsLoading(true);
    apiClient
      .get<AvailableRoom[]>("/api/rooms/availability", {
        params: { checkIn: form.splitDate, checkOut, guestCount: String(Math.max(1, moversCount)), extraBeds: "1" },
      })
      .then((response) => {
        if (cancelled || requestId !== roomsRequestId.current) return;
        const list = (Array.isArray(response.data) ? response.data : []).filter((room) => room.id !== reservation.roomId);
        setRooms(list);
        setForm((prev) => prev.destination?.kind === "room" && !list.some((room) => room.id === (prev.destination as { roomId: string }).roomId)
          ? { ...prev, destination: null } : prev);
      })
      .catch((error) => {
        if (cancelled || requestId !== roomsRequestId.current) return;
        setRooms([]);
        setRoomsError(apiErrorMessage(error, "Não foi possível consultar os quartos livres."));
      })
      .finally(() => {
        if (!cancelled && requestId === roomsRequestId.current) setRoomsLoading(false);
      });
    return () => { cancelled = true; };
  }, [form.splitDate, checkOut, moversCount, reservation.roomId]);

  // Prévia: recalculada pelo servidor sempre que o pedido fica válido. Cada chamada leva uma chave nova (nada é gravado).
  useEffect(() => {
    setPreviewError(null);
    if (!body || !fingerprint) {
      setPreviewLoading(false);
      return;
    }
    let cancelled = false;
    setPreviewLoading(true);
    const timer = window.setTimeout(() => {
      apiClient
        .post<SplitPreview>(`/api/reservations/${reservation.id}/split/preview`, { ...body, idempotencyKey: crypto.randomUUID() })
        .then((response) => {
          if (cancelled) return;
          if (!response.data?.original) throw new Error("Prévia inválida");
          setPreview({ fingerprint, data: response.data });
        })
        .catch((error) => {
          if (cancelled) return;
          setPreview(null);
          setPreviewError(apiErrorMessage(error, "Não foi possível calcular a prévia."));
        })
        .finally(() => { if (!cancelled) setPreviewLoading(false); });
    }, 400);
    return () => { cancelled = true; window.clearTimeout(timer); };
    // O fingerprint resume o corpo inteiro.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fingerprint, reservation.id]);

  const ready = Boolean(body) && previewIsCurrent && !previewLoading;

  const toggle = (key: string, moves: boolean) => {
    setForm((prev) => ({
      ...prev,
      moving: moves ? [...prev.moving.filter((item) => item !== key), key] : prev.moving.filter((item) => item !== key),
    }));
  };

  const submit = async () => {
    if (!body || !ready || submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    setSubmitError(null);
    const next = getIdempotencyAttempt(attempt, body);
    setAttempt(next);
    try {
      const response = await apiClient.post<{ original: ReservationDto; parts: ReservationDto[] }>(
        `/api/reservations/${reservation.id}/split`,
        { ...body, idempotencyKey: next.key },
      );
      setAttempt(null);
      toast.success(`Estadia dividida em ${shortDate(body.splitDate)}.`);
      onDone(response.data.original);
    } catch (error) {
      setSubmitError(apiErrorMessage(error, "Não foi possível dividir a estadia."));
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  // O rodapé do drawer chama sempre a versão atual do submit (confirmação só por clique, nunca por Enter).
  const submitRef = useRef(submit);
  useEffect(() => { submitRef.current = submit; });
  useEffect(() => {
    onFooterChange({ ready, submitting, submit: () => void submitRef.current() });
  }, [ready, submitting, onFooterChange]);

  const moveLabel = form.destination?.kind === LEAVE ? "sai" : "muda";
  const destinationValue = form.destination?.kind === "room" ? form.destination.roomId : form.destination?.kind === LEAVE ? LEAVE : "";
  const pieceRoom = { original: currentRoomLabel, stay: currentRoomLabel, move: rooms.find((room) => form.destination?.kind === "room" && room.id === form.destination.roomId) };
  const showBuildError = "error" in built && (form.moving.length > 0 || form.destination !== null);

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-col gap-1">
        <h2 className="m-0 text-[15px] font-semibold">Dividir estadia</h2>
        <p className="m-0 text-xs text-fg-2">
          A reserva fica até a data escolhida. Dali em diante, quem fica e quem muda de quarto ganham reservas próprias, no mesmo grupo.
        </p>
      </div>

      <div className="grid grid-cols-2 gap-3 max-[480px]:grid-cols-1">
        <Field label="A partir de" hint={bounds ? `Entre ${shortDate(bounds.min)} e ${shortDate(bounds.max)}` : undefined}>
          <DatePicker
            value={form.splitDate ? parseReservationPickerDate(form.splitDate) : null}
            minDate={bounds ? parseReservationPickerDate(bounds.min) : undefined}
            maxDate={bounds ? parseReservationPickerDate(bounds.max) : undefined}
            onChange={(date) => setForm((prev) => ({ ...prev, splitDate: date ? formatReservationPickerDate(date) : "" }))}
          />
        </Field>
        <Field label="Vai para" hint={roomsLoading ? "Buscando quartos livres…" : undefined} error={roomsError ?? undefined}>
          <Select
            value={destinationValue}
            onChange={(event) => {
              const value = event.target.value;
              setForm((prev) => ({ ...prev, destination: value === LEAVE ? { kind: "leave" } : value ? { kind: "room", roomId: value } : null }));
            }}
          >
            <option value="">Escolha…</option>
            {rooms.map((room) => (
              <option key={room.id} value={room.id}>Quarto {roomLabel(room)} · {room.type}</option>
            ))}
            <option value={LEAVE}>Sai do hotel</option>
          </Select>
        </Field>
      </div>

      <section aria-labelledby="dividir-pessoas" className="flex flex-col gap-1">
        <h3 id="dividir-pessoas" className="m-0 text-[13px] font-semibold text-fg-2">Pessoas</h3>
        <ul className="m-0 flex list-none flex-col p-0">
          {people.map((person) => {
            const moves = form.moving.includes(person.key);
            return (
              <li key={person.key} className="flex items-center justify-between gap-3 border-b border-rule py-1.5 text-[13px] last:border-b-0">
                <span className="flex min-w-0 items-center gap-2">
                  <span className="truncate">{person.name}</span>
                  {person.isHolder && <span className="text-xs text-fg-3">titular</span>}
                </span>
                <Segmented
                  label={`${person.name}: fica ou ${moveLabel}`}
                  value={moves ? "move" : "stay"}
                  onChange={(value) => toggle(person.key, value === "move")}
                  options={[{ value: "stay", label: "fica" }, { value: "move", label: moveLabel }]}
                />
              </li>
            );
          })}
        </ul>
      </section>

      {orphan && (
        <section aria-labelledby="dividir-titular" className="flex flex-col gap-2">
          <h3 id="dividir-titular" className="m-0 text-[13px] font-semibold text-fg-2">
            Titular de quem {orphan === "stay" ? "fica" : "muda"}
          </h3>
          {orphanCandidates.length === 0 ? (
            <p className="m-0 text-xs text-fg-3">Marque quem {orphan === "stay" ? "fica" : "muda"} para escolher o titular.</p>
          ) : (
            <>
              <Field label="Acompanhante que vira titular">
                <Select
                  value={form.newHolderGuestId ?? ""}
                  onChange={(event) => {
                    const value = event.target.value || null;
                    setForm((prev) => ({ ...prev, newHolderGuestId: value, newHolderClientId: null }));
                    setHolderClient(null);
                  }}
                >
                  <option value="">Escolha…</option>
                  {orphanCandidates.map((guest) => <option key={guest.id} value={guest.id}>{guest.name}</option>)}
                </Select>
              </Field>
              {form.newHolderGuestId && (
                <HolderClientPicker
                  key={form.newHolderGuestId}
                  guestName={orphanCandidates.find((guest) => guest.id === form.newHolderGuestId)?.name ?? ""}
                  excludeClientId={reservation.clientId}
                  selected={holderClient}
                  onSelect={(client) => {
                    setHolderClient(client);
                    setForm((prev) => ({ ...prev, newHolderClientId: client?.id ?? null }));
                  }}
                />
              )}
            </>
          )}
        </section>
      )}

      {manual && (
        <section aria-labelledby="dividir-diaria" className="flex flex-col gap-2">
          <h3 id="dividir-diaria" className="m-0 text-[13px] font-semibold text-fg-2">Diária ajustada</h3>
          <div className="grid grid-cols-3 gap-3 max-[480px]:grid-cols-1">
            {pricedPieces(form.destination).map((piece) => {
              const room = piece === "move" ? (pieceRoom.move ? roomLabel(pieceRoom.move) : "") : pieceRoom[piece];
              return (
                <Field key={piece} label={`${PIECE_LABELS[piece]}${room ? ` · ${room}` : ""}`}>
                  <Input type="number" min={0.01} step="0.01" className="[&_input]:font-mono" value={form.prices[piece]}
                    onChange={(event) => setForm((prev) => ({ ...prev, prices: { ...prev.prices, [piece]: event.target.value } }))} />
                </Field>
              );
            })}
          </div>
          <Field label="Motivo do ajuste" hint="Obrigatório se algum valor mudar.">
            <Input value={form.prices.reason} onChange={(event) => setForm((prev) => ({ ...prev, prices: { ...prev.prices, reason: event.target.value } }))} />
          </Field>
        </section>
      )}

      <section aria-labelledby="dividir-previa" className="flex flex-col gap-2 rounded-block bg-bg p-3.5">
        <h3 id="dividir-previa" className="m-0 text-[13px] font-semibold text-fg-2">Como fica</h3>
        {showBuildError && <p className="m-0 text-[13px] text-fg-3">{"error" in built ? built.error : ""}</p>}
        {!showBuildError && !body && <p className="m-0 text-[13px] text-fg-3">Marque quem muda e para onde vai.</p>}
        {body && previewLoading && <p role="status" className="m-0 text-[13px] text-fg-3">Calculando…</p>}
        {body && previewError && <p role="alert" className="m-0 text-[13px] text-danger">{previewError}</p>}
        {body && preview && !previewError && (
          <div className={cx("flex flex-col", !previewIsCurrent && "opacity-50")}>
            <ul className="m-0 flex list-none flex-col p-0 text-[13px]">
              {[preview.data.original, ...preview.data.parts].map((piece) => (
                <li key={piece.role} className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-3 border-b border-rule py-1.5">
                  <span className="flex min-w-0 flex-col">
                    <span>
                      <span className="font-medium">{PIECE_LABELS[piece.role]}</span>
                      {" · "}Quarto <span className="font-mono">{piece.roomLabel}</span>
                      {" · "}<span className="font-mono">{shortPeriod(piece.checkInDate, piece.checkOutDate)}</span>
                    </span>
                    <span className="text-xs text-fg-3">
                      {piece.people} {piece.people === 1 ? "pessoa" : "pessoas"} · {formatNights(piece.pricing.nights)}
                      {piece.pricing.dailyRate !== null && <> · diária <span className="font-mono">{formatCurrency(piece.pricing.dailyRate)}</span></>}
                    </span>
                  </span>
                  <span className="text-right font-mono">{formatCurrency(piece.pricing.totalPrice)}</span>
                </li>
              ))}
            </ul>
            <p className="m-0 flex justify-between pt-2 text-[13px]">
              <span className="font-semibold">Total da estadia</span>
              <span className="font-mono font-medium">{formatCurrency(previewTotal(preview.data))}</span>
            </p>
            {reservation.pricing && (
              <p className="m-0 text-xs text-fg-3">Antes: <span className="font-mono">{formatCurrency(reservation.pricing.totalPrice)}</span></p>
            )}
          </div>
        )}
      </section>

      {submitError && <p role="alert" className="m-0 text-[13px] text-danger">{submitError}</p>}
    </div>
  );
}
