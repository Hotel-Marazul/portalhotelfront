"use client";

import { useEffect, useMemo, useState, type CSSProperties, type ReactNode } from "react";
import apiClient from "../../services/api";
import { ChevronLeft, ChevronRight, Plus, Puzzle, Search } from "lucide-react";
import type { ReservationDto } from "../../types/reservations";
import {
  addReservationCalendarDays,
  formatReservationCalendarDate,
  formatReservationDisplayDate,
} from "../../utils/reservation";
import { usePersistentUiState } from "../../hooks/usePersistentUiState";
import { normalizeOperationalRoomStatus } from "../../utils/roomStatus";
import Button from "../ui/Button";
import Input from "../ui/Input";
import Select from "../ui/Select";
import { roomLabel } from "../agenda/agenda-data";
import GapSheet from "../agenda/GapSheet";
import { buildMovePayload, findGaps, gapSummary, type Gap } from "../agenda/gaps";
import { apiErrorMessage } from "../../utils/api-error";
import { getIdempotencyAttempt, type IdempotencyAttempt } from "../../utils/idempotency";
import ConfirmDialog from "../ui/ConfirmDialog";
import MotivoConcluidaDialog from "../reserva/MotivoConcluidaDialog";
import { isConcluded } from "../reserva/reserva-data";
import { toast } from "../ui/Toast";
import TimelineAvailability from "./TimelineAvailability";
import TimelineGrid, { guestName, HATCH_STYLE, type TimelineRoom } from "./TimelineGrid";

interface Props {
  /** Título e troca de visão, na mesma linha da navegação por semana. */
  heading: ReactNode;
  rooms: TimelineRoom[];
  roomsLoading?: boolean;
  reservations: ReservationDto[];
  reservationsLoading?: boolean;
  totalReservations?: number;
  error?: string | null;
  onRetry?: () => void;
  onPeriodChange?: (start: string, days: 7 | 14) => void;
  onOpenReservation: (reservation: ReservationDto) => void;
  onNewReservation: () => void;
  /** Depois de mover uma reserva para uma brecha, a página recarrega as reservas. */
  onReservationsChanged?: () => void;
}

interface AgendaPreferences {
  start: string;
  days: 7 | 14;
  category: string;
  capacity: string;
}

function isAgendaPreferences(value: unknown): value is AgendaPreferences {
  if (!value || typeof value !== "object") return false;
  const preferences = value as Record<string, unknown>;
  return typeof preferences.start === "string"
    && /^\d{4}-\d{2}-\d{2}$/.test(preferences.start)
    && (preferences.days === 7 || preferences.days === 14)
    && typeof preferences.category === "string"
    && typeof preferences.capacity === "string";
}

const todayDate = () => formatReservationCalendarDate(new Date());
const shiftDays = (date: string, amount: number) => formatReservationCalendarDate(addReservationCalendarDays(date, amount));
const normalize = (text: string) => text.normalize("NFD").replace(/[̀-ͯ]/g, "").toLocaleLowerCase("pt-BR");

const LEGEND: Array<{ label: string; className?: string; style?: CSSProperties }> = [
  { label: "Hospedado", className: "bg-fg" },
  { label: "Confirmada", className: "bg-accent" },
  { label: "Pendente", className: "bg-warn-bg shadow-[inset_0_0_0_1px_var(--warn-border)]" },
  { label: "Concluída", className: "bg-done-bg" },
  { label: "Manutenção", style: HATCH_STYLE },
];

export default function ReservationTimeline({
  heading,
  rooms,
  roomsLoading = false,
  reservations,
  reservationsLoading = false,
  totalReservations = reservations.length,
  error = null,
  onRetry,
  onPeriodChange,
  onOpenReservation,
  onNewReservation,
  onReservationsChanged,
}: Props) {
  const [preferences, setPreferences] = usePersistentUiState<AgendaPreferences>(
    "agenda:map",
    { start: todayDate(), days: 14, category: "", capacity: "" },
    isAgendaPreferences,
  );
  const [search, setSearch] = useState("");
  const [today, setToday] = useState<string | null>(null);
  const [moveRequest, setMoveRequest] = useState<{ reservation: ReservationDto; room: TimelineRoom } | null>(null);
  const [moving, setMoving] = useState(false);
  const [moveAttempt, setMoveAttempt] = useState<IdempotencyAttempt | null>(null);
  useEffect(() => { setToday(todayDate()); }, []);

  const { start, days, category, capacity } = preferences;
  const update = (patch: Partial<AgendaPreferences>) => setPreferences((current) => ({ ...current, ...patch }));

  useEffect(() => {
    onPeriodChange?.(start, days);
  }, [onPeriodChange, start, days]);

  const categories = useMemo(() => {
    const byId = new Map<string, string>();
    for (const room of rooms) byId.set(room.categoryId || room.type, room.type);
    return [...byId.entries()].sort((a, b) => a[1].localeCompare(b[1], "pt-BR"));
  }, [rooms]);
  const capacities = useMemo(() => [...new Set(rooms.map((room) => room.capacity))].sort((a, b) => a - b), [rooms]);

  // Cancelada não ocupa o quarto: fica só na lista.
  const mapReservations = useMemo(() => reservations.filter((reservation) => reservation.status !== "Cancelada"), [reservations]);

  const visibleRooms = useMemo(() => {
    const term = normalize(search.trim());
    return rooms.filter((room) => {
      if (category && (room.categoryId || room.type) !== category) return false;
      if (capacity && room.capacity < Number(capacity)) return false;
      if (!term) return true;
      if (normalize(roomLabel(room)).includes(term)) return true;
      return mapReservations.some((reservation) =>
        (reservation.room?.id || reservation.roomId) === room.id && normalize(guestName(reservation)).includes(term));
    });
  }, [rooms, category, capacity, search, mapReservations]);

  // Brechas usam todos os quartos (o encaixe pode vir de um quarto filtrado), mas só aparecem nos visíveis.
  const [showGaps, setShowGaps] = useState(true);
  const [selectedGapId, setSelectedGapId] = useState<string | null>(null);
  const gaps = useMemo(() => {
    if (reservationsLoading || !today) return [];
    const origin = Date.parse(`${start}T00:00:00Z`);
    const todayOffset = Math.round((Date.parse(`${today}T00:00:00Z`) - origin) / 86_400_000);
    const gapRooms = rooms.map((room) => ({ ...room, categoryId: room.categoryId || room.type, maintenance: normalizeOperationalRoomStatus(room.status) === "Manutencao" }));
    return findGaps(gapRooms, mapReservations, start, days, todayOffset);
  }, [rooms, mapReservations, start, days, today, reservationsLoading]);
  const visibleIds = new Set(visibleRooms.map((room) => room.id));
  const shownGaps: Gap<ReservationDto>[] = showGaps ? gaps.filter((gap) => visibleIds.has(gap.roomId)) : [];
  const selectedGap = shownGaps.find((gap) => gap.id === selectedGapId) ?? null;

  const periodLabel = `${formatReservationDisplayDate(start, { day: "numeric", month: "short" })} – ${formatReservationDisplayDate(addReservationCalendarDays(start, days - 1), { day: "numeric", month: "short", year: "numeric" })}`.replace(/\./g, "");
  // No celular o ano sai para o período caber numa linha só.
  const shortPeriodLabel = `${formatReservationDisplayDate(start, { day: "numeric", month: "short" })} – ${formatReservationDisplayDate(addReservationCalendarDays(start, days - 1), { day: "numeric", month: "short" })}`.replace(/\./g, "");
  const partial = !reservationsLoading && !error && totalReservations > reservations.length;
  const originRoom = moveRequest ? rooms.find((room) => room.id === (moveRequest.reservation.room?.id || moveRequest.reservation.roomId)) : undefined;

  // Concluída: a troca pede o motivo, que vai para o histórico.
  const concludedMove = Boolean(moveRequest && isConcluded(moveRequest.reservation.status));

  async function confirmRoomMove(editReason?: string) {
    if (!moveRequest || !originRoom) return;
    setMoving(true);
    try {
      const { data: detail } = await apiClient.get<ReservationDto>(`/api/reservations/${moveRequest.reservation.id}`);
      const payload = buildMovePayload(
        detail,
        { id: moveRequest.room.id, categoryId: moveRequest.room.categoryId, label: roomLabel(moveRequest.room) },
        { categoryId: originRoom.categoryId, label: roomLabel(originRoom) },
      );
      const body = editReason ? { ...payload, editReason } : payload;
      const attempt = getIdempotencyAttempt(moveAttempt, body);
      setMoveAttempt(attempt);
      await apiClient.put(`/api/reservations/${moveRequest.reservation.id}`, { ...body, idempotencyKey: attempt.key });
      toast.success(`${guestName(moveRequest.reservation)} foi movido para ${roomLabel(moveRequest.room)}.`);
      setMoveAttempt(null);
      setMoveRequest(null);
      onReservationsChanged?.();
    } catch (error) {
      toast.error(apiErrorMessage(error, "Não foi possível alterar o quarto. Verifique disponibilidade e tente novamente."));
      onReservationsChanged?.();
    } finally {
      setMoving(false);
    }
  }

  return (
    <>
      <header className="flex shrink-0 flex-wrap items-center justify-between gap-x-5 gap-y-3">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
          {heading}
          <div className="inline-flex items-center gap-2">
            <Button variant="ghost" size="sm" className="w-8 px-0" aria-label="Semana anterior" onClick={() => update({ start: shiftDays(start, -7) })}>
              <ChevronLeft aria-hidden="true" />
            </Button>
            <Button variant="ghost" size="sm" className="w-8 px-0" aria-label="Próxima semana" onClick={() => update({ start: shiftDays(start, 7) })}>
              <ChevronRight aria-hidden="true" />
            </Button>
            <span aria-live="polite" className="px-1.5 font-medium whitespace-nowrap">
              <span className="max-[599px]:hidden">{periodLabel}</span>
              <span className="min-[600px]:hidden">{shortPeriodLabel}</span>
            </span>
            <Button size="sm" onClick={() => update({ start: todayDate() })}>Hoje</Button>
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <Button aria-pressed={showGaps} title="Brechas de 1 a 4 noites e reservas que cabem nelas" onClick={() => { setShowGaps((value) => !value); setSelectedGapId(null); }}>
            <Puzzle aria-hidden="true" />
            <span>Brechas<span className="max-[599px]:hidden"> e encaixes</span></span>
            {gaps.length > 0 && <span className="font-mono text-xs text-accent">{gapSummary(gaps.filter((gap) => visibleIds.has(gap.roomId)))}</span>}
          </Button>
          <Button variant="primary" onClick={onNewReservation}>
            <Plus aria-hidden="true" />
            Nova reserva
          </Button>
        </div>
      </header>

      <div className="flex shrink-0 flex-wrap items-center gap-3">
        <Input
          type="search"
          aria-label="Buscar hóspede ou quarto"
          placeholder="Buscar hóspede ou quarto"
          icon={<Search />}
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          className="w-full min-[600px]:w-[260px]"
        />
        {/* No celular os filtros ficam numa linha só, que rola para o lado. */}
        <div className="flex w-full items-center gap-3 overflow-x-auto [scrollbar-width:none] min-[600px]:contents">
          <Select aria-label="Categoria" value={category} onChange={(event) => update({ category: event.target.value })} className="shrink-0 w-44">
            <option value="">Categoria: todas</option>
            {categories.map(([id, name]) => <option key={id} value={id}>{name}</option>)}
          </Select>
          <Select aria-label="Capacidade" value={capacity} onChange={(event) => update({ capacity: event.target.value })} className="shrink-0 w-[208px]">
            <option value="">Capacidade: qualquer</option>
            {capacities.map((value) => <option key={value} value={String(value)}>Para {value} ou mais</option>)}
          </Select>
          <Select aria-label="Dias visíveis" value={String(days)} onChange={(event) => update({ days: Number(event.target.value) === 7 ? 7 : 14 })} className="shrink-0 w-[104px]">
            <option value="14">14 dias</option>
            <option value="7">7 dias</option>
          </Select>
          <div className="shrink-0 min-[600px]:ml-auto">
            <TimelineAvailability />
          </div>
        </div>
      </div>

      {partial && (
        <p role="status" className="m-0 shrink-0 rounded-control bg-warn-bg px-3 py-2 text-[13px] text-warn-fg">
          Mapa parcial: <span className="font-mono">{reservations.length}</span> de <span className="font-mono">{totalReservations}</span> reservas carregadas. Confirme a disponibilidade na consulta por período antes de reservar.
        </p>
      )}

      {roomsLoading ? (
        <div aria-busy="true" className="flex flex-col gap-2">
          <span className="sr-only">Carregando agenda</span>
          {[0, 1, 2, 3].map((row) => <span key={row} aria-hidden="true" className="h-9 animate-pulse rounded-bar bg-muted" />)}
        </div>
      ) : error ? (
        <div role="alert" className="flex flex-wrap items-center gap-3 py-6 text-[13px] text-danger">
          {error}
          {onRetry && <Button size="sm" onClick={onRetry}>Tentar novamente</Button>}
        </div>
      ) : (
        <TimelineGrid
          rooms={visibleRooms}
          reservations={mapReservations}
          start={start}
          days={days}
          today={today}
          onSelect={onOpenReservation}
          onMoveReservation={(reservation, room) => {
            const origin = rooms.find((item) => item.id === (reservation.room?.id || reservation.roomId));
            if (!origin || origin.id === room.id || normalizeOperationalRoomStatus(room.status) === "Manutencao") return;
            setMoveAttempt(null);
            setMoveRequest({ reservation, room });
          }}
          gaps={shownGaps}
          selectedGapId={selectedGapId}
          onSelectGap={(gap) => setSelectedGapId(gap.id)}
          onShiftDays={(amount) => setPreferences((current) => ({ ...current, start: shiftDays(current.start, amount) }))}
        />
      )}

      <div id="agenda-legenda" className="flex shrink-0 flex-wrap items-center gap-x-4 gap-y-1.5 text-xs text-fg-2">
        {LEGEND.map((item) => (
          <span key={item.label} className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className={`h-2.5 w-3.5 rounded-[3px] ${item.className ?? ""}`} style={item.style} />
            {item.label}
          </span>
        ))}
        {reservationsLoading && <span role="status" className="text-fg-3">Atualizando as reservas deste período…</span>}
        <span className="text-fg-3 min-[900px]:ml-auto">Saída à esquerda, entrada à direita<span className="max-[899px]:hidden"> · Shift + roda do mouse anda pelos dias</span>.</span>
      </div>

      <GapSheet
        gap={selectedGap}
        rooms={rooms}
        periodStart={start}
        onClose={() => setSelectedGapId(null)}
        onOpenReservation={(reservation) => { setSelectedGapId(null); onOpenReservation(reservation); }}
        onMoved={() => onReservationsChanged?.()}
      />
      <MotivoConcluidaDialog
        open={Boolean(moveRequest && originRoom) && concludedMove}
        description={moveRequest && originRoom ? `${guestName(moveRequest.reservation)}: ${roomLabel(originRoom)} → ${roomLabel(moveRequest.room)}. As datas, hóspedes e diária serão mantidos.` : ""}
        confirmLabel="Alterar quarto"
        busy={moving}
        onCancel={() => { if (!moving) setMoveRequest(null); }}
        onConfirm={(reason) => void confirmRoomMove(reason)}
      />
      <ConfirmDialog
        open={Boolean(moveRequest && originRoom) && !concludedMove}
        onOpenChange={(open) => { if (!open && !moving) setMoveRequest(null); }}
        title="Alterar quarto da reserva?"
        description={moveRequest && originRoom ? `${guestName(moveRequest.reservation)}: ${roomLabel(originRoom)} → ${roomLabel(moveRequest.room)}. As datas, hóspedes e diária serão mantidos. A troca só será salva se o quarto estiver disponível.` : ""}
        confirmLabel="Alterar quarto"
        busy={moving}
        onConfirm={() => void confirmRoomMove()}
      />
    </>
  );
}
