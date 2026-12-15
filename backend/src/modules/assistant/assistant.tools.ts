import { z } from "zod";
import { query } from "../../db/client.js";
import { findAvailableRooms, type AvailableRoomRow } from "../rooms/availability.service.js";
import { getReservationDetailById, getReservationDetailsByIds, listReservationsRead } from "../reservations/reservations.routes.js";
import { HttpError } from "../../utils/http-error.js";
import { formatHotelDate, hotelCivilDateToUtc, resolveReservationStayPeriod } from "../../utils/reservation.js";
import { ACTIVE_RESERVATION_STATUSES } from "../../utils/reservation-status.js";
import { sanitizeAssistantText, type AssistantCard, type AssistantReservationLine, type AssistantRoomRef } from "./assistant.contract.js";
import type { AssistantTurn } from "./assistant.turns.js";

// Consultas do agente da recepção. Cada uma devolve `model` (fatos compactos, sem
// dinheiro nem documento, que vão para a IA) e `card` (o que a tela mostra).
export const MAX_AVAILABILITY_NIGHTS = 31;
const NOT_CANCELLED = ["Pendente", "Confirmada", "EmAndamento", "Concluída"];
const MAINTENANCE = "Manutenção";
const civilDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((value) => hotelCivilDateToUtc(value) !== null, "Data inválida.");

export const availabilityInput = z.object({
  checkIn: civilDate, checkOut: civilDate.optional(), guests: z.coerce.number().int().min(1).max(20).default(1)
}).strict();
export const dayInput = z.object({ date: civilDate }).strict();
export const searchInput = z.object({ name: z.string().trim().min(2).max(100) }).strict();

export function addCivilDays(date: string, days: number) {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day + days)).toISOString().slice(0, 10);
}
const nightsBetween = (from: string, to: string) => Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
const roomLabel = (room: Pick<AvailableRoomRow, "number" | "connected_room_number">) =>
  room.connected_room_number ? `${room.number}/${room.connected_room_number}` : String(room.number);
const roomRef = (room: AvailableRoomRow): AssistantRoomRef => ({ id: room.id, label: roomLabel(room), capacity: room.capacity });

function stay(checkIn: string, checkOut: string) {
  const period = resolveReservationStayPeriod({ checkInRaw: checkIn, checkOutRaw: checkOut, requireCheckIn: true });
  if (!period) throw new HttpError(400, "A saída precisa ser depois da entrada.");
  return period;
}

export async function availabilityTool(turn: AssistantTurn, raw: unknown) {
  const input = availabilityInput.parse(raw);
  const checkOut = input.checkOut ?? addCivilDays(input.checkIn, 1);
  const nights = nightsBetween(input.checkIn, checkOut);
  if (nights < 1) throw new HttpError(400, "A saída precisa ser depois da entrada.");
  if (nights > MAX_AVAILABILITY_NIGHTS) throw new HttpError(400, `Consulte no máximo ${MAX_AVAILABILITY_NIGHTS} noites.`);
  const period = stay(input.checkIn, checkOut);
  const rooms = await findAvailableRooms(period.checkInDate, period.checkOutDate, input.guests);

  const byCategory = new Map<string, AssistantRoomRef[]>();
  for (const room of rooms) byCategory.set(room.type, [...(byCategory.get(room.type) ?? []), roomRef(room)]);
  const categories = [...byCategory].map(([name, list]) => ({ name, rooms: list }));

  // Sem quarto no período todo: quais servem em parte das noites.
  let partial: Array<{ room: AssistantRoomRef; category: string; freeNights: string[] }> = [];
  if (rooms.length === 0 && nights > 1) {
    const free = new Map<string, { room: AvailableRoomRow; nights: string[] }>();
    for (let index = 0; index < nights; index += 1) {
      const night = addCivilDays(input.checkIn, index);
      const nightPeriod = stay(night, addCivilDays(night, 1));
      for (const room of await findAvailableRooms(nightPeriod.checkInDate, nightPeriod.checkOutDate, input.guests)) {
        const entry = free.get(room.id) ?? { room, nights: [] };
        entry.nights.push(night);
        free.set(room.id, entry);
      }
    }
    partial = [...free.values()]
      .sort((a, b) => b.nights.length - a.nights.length || a.room.number - b.room.number)
      .slice(0, 15)
      .map(({ room, nights: list }) => ({ room: roomRef(room), category: room.type, freeNights: list }));
  }

  const card: AssistantCard = { kind: "availability", checkIn: input.checkIn, checkOut, nights, guests: input.guests, categories, partial };
  const model = {
    checkIn: input.checkIn, checkOut, nights, guests: input.guests, pastDate: input.checkIn < turn.today,
    freeRoomsTotal: rooms.length,
    freeRooms: categories.map((category) => ({ category: category.name, rooms: category.rooms.map((room) => `${room.label} (até ${room.capacity})`) })),
    partiallyFree: partial.map((item) => ({ room: item.room.label, category: item.category, freeNights: item.freeNights }))
  };
  return { model, card };
}

type ListedReservation = Awaited<ReturnType<typeof listReservationsRead>>["items"][number];
function line(reservation: ListedReservation, extra: { balanceDue?: number; notes?: string } = {}): AssistantReservationLine {
  return {
    id: reservation.id, guest: reservation.client?.name ?? "Hóspede", room: reservation.room?.displayNumber ?? "sem quarto",
    checkIn: formatHotelDate(new Date(reservation.checkInDate)), checkOut: formatHotelDate(new Date(reservation.checkOutDate)),
    status: reservation.status, people: 1 + reservation.guests.length, ...extra
  };
}
// Para a IA: sem id e sem dinheiro; observações sem telefone, e-mail ou documento.
function modelLine(item: AssistantReservationLine) {
  const { id: _id, balanceDue, notes, ...rest } = item;
  return { ...rest, ...(balanceDue !== undefined ? { hasBalanceDue: balanceDue > 0 } : {}),
    ...(notes ? { notes: sanitizeAssistantText(notes).slice(0, 300) } : {}) };
}

export async function dayTool(turn: AssistantTurn, raw: unknown) {
  const { date } = dayInput.parse(raw);
  const isToday = date === turn.today;
  const [arrivals, departures, staying] = await Promise.all([
    listReservationsRead({ checkInFrom: date, checkInTo: date, status: NOT_CANCELLED, pageSize: 100 }),
    listReservationsRead({ checkOutFrom: date, checkOutTo: date, status: NOT_CANCELLED, pageSize: 100 }),
    // Hoje: como a tela Hoje (Hospedada). Outra data: quem entra antes e sai depois dela.
    isToday
      ? listReservationsRead({ status: ["EmAndamento"], pageSize: 100 })
      : listReservationsRead({ checkInTo: addCivilDays(date, -1), checkOutFrom: addCivilDays(date, 1), status: ACTIVE_RESERVATION_STATUSES, pageSize: 100 })
  ]);
  let toClean: string[] = [];
  let maintenance: string[] = [];
  if (isToday) {
    const rooms = await query<{ number: number; connected_room_number: number | null; status: string; housekeeping_status: string }>(
      `SELECT number, connected_room_number, status, housekeeping_status FROM rooms
       WHERE active AND (status = $1 OR housekeeping_status = 'precisa_limpar') ORDER BY number`, [MAINTENANCE]);
    maintenance = rooms.filter((room) => room.status === MAINTENANCE).map(roomLabel);
    toClean = rooms.filter((room) => room.status !== MAINTENANCE && room.housekeeping_status === "precisa_limpar").map(roomLabel);
  }
  // Troca de quarto de estadia dividida não é chegada (partes) nem saída (original).
  const card: AssistantCard = { kind: "day", date, isToday,
    arrivals: arrivals.items.filter((r) => !r.splitFromReservationId).map((r) => line(r)),
    departures: departures.items.filter((r) => r.splitInto.length === 0).map((r) => line(r)), staying: staying.items.map((r) => line(r)), toClean, maintenance };
  const model = { date, isToday, arrivals: card.arrivals.map(modelLine), departures: card.departures.map(modelLine),
    staying: card.staying.map(modelLine), ...(isToday ? { roomsToClean: toClean, roomsInMaintenance: maintenance } : {}) };
  return { model, card };
}

async function withBalances(items: ListedReservation[]) {
  const details = new Map((await getReservationDetailsByIds(items.map((item) => item.id))).map((detail) => [detail.id, detail]));
  return items.map((item) => {
    const detail = details.get(item.id);
    const notes = (item.notes ?? "").slice(0, 300);
    // Cancelada não tem conta a cobrar: sem saldo no cartão nem "há saldo" para a IA.
    if (item.status === "Cancelada") return line(item, { notes });
    return line(item, { balanceDue: Number(detail?.balanceDue ?? 0), notes });
  });
}

export async function searchTool(_turn: AssistantTurn, raw: unknown) {
  const { name } = searchInput.parse(raw);
  const result = await listReservationsRead({ search: name, pageSize: 8 });
  const items = await withBalances(result.items);
  const card: AssistantCard = { kind: "reservations", title: `Reservas de "${name}"`, items, total: result.total };
  return { model: { total: result.total, shown: items.length, reservations: items.map(modelLine) }, card };
}

export async function openReservationTool(turn: AssistantTurn) {
  if (!turn.reservationId) return { model: { open: false, message: "Nenhuma reserva aberta na tela." }, card: null };
  const reservation = await getReservationDetailById(turn.reservationId);
  if (!reservation) return { model: { open: false, message: "A reserva aberta não foi encontrada." }, card: null };
  const [item] = await withBalances([reservation]);
  const card: AssistantCard = { kind: "reservations", title: "Reserva aberta", items: [item], total: 1 };
  return { model: { open: true, reservation: modelLine(item) }, card };
}
