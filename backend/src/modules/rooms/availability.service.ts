import { query } from "../../db/client.js";
import { BLOCKING_RESERVATION_STATUSES } from "../../utils/reservation-status.js";
import { EXTRA_BED_LIMIT } from "../../utils/reservation.js";

const ROOM_STATUS_MAINTENANCE = "Manutenção";

export interface AvailableRoomRow {
  connected_room_number?: number | null;
  half_board_price?: string | null;
  single_half_board_price?: string | null;
  rate_valid_from?: string | null;
  rate_valid_until?: string | null;
  id: string;
  number: number;
  type: string;
  capacity: number;
  daily_price: string;
  status: string;
  category_id: string;
  single_price: string | null;
  couple_price: string | null;
}

export async function findAvailableRooms(
  checkInDate: Date,
  checkOutDate: Date,
  guestCount: number,
  // Só a nova reserva do portal aceita colchão extra; a IA do WhatsApp fica na capacidade.
  options: { extraBeds?: boolean } = {}
) {
  return query<AvailableRoomRow>(
    `
      SELECT rm.id, rm.number, rm.connected_room_number, rm.type, rm.capacity,
             rm.daily_price::text AS daily_price, rm.status, rm.category_id,
             c.single_price::text AS single_price, c.couple_price::text AS couple_price,
             c.half_board_price::text AS half_board_price, c.single_half_board_price::text AS single_half_board_price, c.rate_valid_from::text, c.rate_valid_until::text
      FROM rooms rm
      INNER JOIN categories c ON c.id = rm.category_id
      WHERE rm.status <> $3
        AND rm.active
        AND c.active
        AND rm.capacity + $6 >= $5
        AND NOT EXISTS (
          SELECT 1
          FROM reservations r
          WHERE r.room_id = rm.id
            AND r.status = ANY($4::text[])
            AND r.check_in_date < $2::timestamptz
            AND r.check_out_date > $1::timestamptz
        )
      ORDER BY rm.number ASC
    `,
    [
      checkInDate.toISOString(),
      checkOutDate.toISOString(),
      ROOM_STATUS_MAINTENANCE,
      BLOCKING_RESERVATION_STATUSES,
      guestCount,
      options.extraBeds ? EXTRA_BED_LIMIT : 0
    ]
  );
}
