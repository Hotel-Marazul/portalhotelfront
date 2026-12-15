import { listRatePlans } from "../rate-plans/rate-plans.service.js";
import { formatHotelDate, hotelCivilDateToUtc, calculateReservationPricing } from "../../utils/reservation.js";
import type { PricingRule, ReservationGuest } from "../../domain/models.js";
import { query } from "../../db/client.js";
import { findAvailableRooms } from "../rooms/availability.service.js";
import { bookingDecisions } from "./booking-reading.js";
import { quoteBreakdown, quotedRatePlan, weekdayName, type QuoteBreakdown } from "./quote.js";

interface ReadingFactsInput {
  checkIn: string | null;
  checkOut: string | null;
  adults: number | null;
  childrenAges: number[];
  requests?: string[];
}

interface CategoryRow {
  id: string;
  name: string;
  price: string;
  single_price: string | null;
  couple_price: string | null;
  half_board_price: string | null;
  single_half_board_price: string | null;
  rate_valid_from: string | null;
  rate_valid_until: string | null;
  tariff_catalog_code: string | null;
}

function pricingGuests(reading: ReadingFactsInput, rules: PricingRule[]): ReservationGuest[] {
  const adults = Math.max(0, (reading.adults ?? 0) - 1);
  const guests: ReservationGuest[] = Array.from({ length: adults }, (_, index) => ({
    id: `adult-${index + 1}`,
    reservationId: "",
    name: "adulto",
    age: 18,
    pricingRuleId: rules.find((rule) => 18 >= rule.minAge && 18 <= rule.maxAge)?.id ?? null
  }));
  for (const [index, age] of reading.childrenAges.entries()) {
    const rule = rules.find((item) => age >= item.minAge && age <= item.maxAge);
    guests.push({
      id: `child-${index + 1}`,
      reservationId: "",
      name: "criança",
      age,
      pricingRuleId: rule?.id ?? null
    });
  }
  return guests;
}

export async function buildConversationFacts(conversationId: string, reading: ReadingFactsInput) {
  const contact = await query<{ client_id: string | null }>(
    `SELECT contact.client_id
     FROM whatsapp_conversations conversation
     JOIN whatsapp_contacts contact ON contact.id = conversation.contact_id
     WHERE conversation.id = $1 LIMIT 1`,
    [conversationId]
  );
  const categories = await query<CategoryRow>(
    `SELECT id, name, price::text, single_price::text, couple_price::text, half_board_price::text, single_half_board_price::text, rate_valid_from::text, rate_valid_until::text, tariff_catalog_code FROM categories WHERE active ORDER BY name`
  );
  const booking = bookingDecisions(reading.requests ?? [], categories);
  // Categoria pedida pelo hóspede vem primeiro; as outras com vaga continuam, para o agente
  // oferecer uma alternativa (pedido de 15/12/2026: só a pedida escondia as outras com vaga).
  const orderedCategories = booking.category
    ? [...categories.filter((category) => category.id === booking.category!.id), ...categories.filter((category) => category.id !== booking.category!.id)]
    : categories;
  const rulesRows = await query<{
    id: string; description: string; min_age: number; max_age: number; price: string; half_board_price: string | null; billing_basis: "per_stay" | "per_daily"; catalog_code: string | null;
  }>("SELECT id, description, min_age, max_age, price::text, half_board_price::text, billing_basis, catalog_code FROM pricing_rules ORDER BY catalog_code NULLS LAST, min_age");
  const rules: PricingRule[] = rulesRows.map((rule) => ({
    id: rule.id,
    name: rule.description,
    description: rule.description,
    minAge: rule.min_age,
    maxAge: rule.max_age,
    price: Number(rule.price),
    halfBoardPrice: rule.half_board_price == null ? null : Number(rule.half_board_price),
    billingBasis: rule.billing_basis
  }));
  const operational = await query<{ count: number }>(
    "SELECT COUNT(*)::int AS count FROM rooms WHERE status <> 'Manutenção' AND active"
  );
  const ratePlans = await listRatePlans();
  let availability: Array<{ category: string; roomsFree: number }> = [];
  // `category` e `total` continuam para a fila e o painel; o resto detalha a diária para a sugestão.
  let prices: Array<{
    category: string; total: string; categoryName: string; mealPlan: "breakfast" | "half_board";
    ratePlan: string | null; roomsFree: number; nights: number;
  } & QuoteBreakdown> = [];
  if (reading.checkIn && reading.checkOut && reading.adults) {
    const checkIn = hotelCivilDateToUtc(reading.checkIn, 0);
    const checkOut = hotelCivilDateToUtc(reading.checkOut, 0);
    if (checkIn && checkOut) {
      const rooms = await findAvailableRooms(checkIn, checkOut, reading.adults + reading.childrenAges.length);
      const roomsByCategory = new Map<string, number>();
      for (const room of rooms) roomsByCategory.set(room.category_id, (roomsByCategory.get(room.category_id) ?? 0) + 1);
      availability = orderedCategories
        .filter((category) => category.id === booking.category?.id || roomsByCategory.has(category.id))
        .map((category) => ({ category: category.name, roomsFree: roomsByCategory.get(category.id) ?? 0 }));
      // Diária especial pelo período das festas ou pelo fim de semana curto; senão, tabela padrão.
      const special = quotedRatePlan(ratePlans, reading.checkIn, reading.checkOut);
      const packages = ratePlans.filter((plan) => plan.active && plan.billingMode === "package");
      for (const category of orderedCategories.filter((item) => roomsByCategory.has(item.id))) {
        const categoryRules = rules.filter((_, index) => rulesRows[index].catalog_code === category.tariff_catalog_code);
        const guests = pricingGuests(reading, categoryRules);
        const price = (mealPlan: "breakfast" | "half_board", ratePlan: (typeof ratePlans)[number] | undefined) => calculateReservationPricing({
          checkInDate: reading.checkIn!,
          checkOutDate: reading.checkOut!,
          guests,
          pricingRules: categoryRules,
          mealPlan,
          ratePlan, categoryId: category.id,
          halfBoardPrice: category.half_board_price == null ? null : Number(category.half_board_price),
          singleHalfBoardPrice: category.single_half_board_price == null ? null : Number(category.single_half_board_price),
          rateValidFrom: category.rate_valid_from,
          rateValidUntil: category.rate_valid_until,
          singlePrice: category.single_price ? Number(category.single_price) : null,
          couplePrice: category.couple_price ? Number(category.couple_price) : null,
          legacyDailyPrice: Number(category.price)
        });
        for (const mealPlan of booking.mealPlan ? [booking.mealPlan] : ["breakfast", "half_board"] as const) {
          const options: Array<(typeof ratePlans)[number] | undefined> = [special ?? undefined, ...packages];
          for (const ratePlan of options) {
            let pricing: ReturnType<typeof calculateReservationPricing>;
            let quoted = ratePlan;
            try {
              pricing = price(mealPlan, ratePlan);
            } catch {
              // Diária especial sem valor para a categoria ou recusando a estadia: tabela padrão.
              // Pacote com período incompatível ou preço ausente fica de fora, nunca é adivinhado.
              if (!ratePlan || ratePlan.billingMode === "package") continue;
              try {
                pricing = price(mealPlan, undefined);
                quoted = undefined;
              } catch {
                continue;
              }
            }
            prices.push({
              category: `${category.name} — ${mealPlan === "breakfast" ? "só café" : "meia pensão"}${quoted ? ` — ${quoted.name} (${quoted.billingMode === "package" ? "pacote fechado" : "diária especial"})` : " — tarifa padrão"}`,
              total: pricing.totalPrice.toFixed(2),
              categoryName: category.name,
              mealPlan,
              ratePlan: quoted?.name ?? null,
              roomsFree: roomsByCategory.get(category.id) ?? 0,
              nights: pricing.nights,
              ...quoteBreakdown(pricing, guests, categoryRules, mealPlan)
            });
          }
        }
      }
    }
  }
  const reservations = contact[0]?.client_id
    ? await query<{
        id: string; status: string; room_number: number | null; category_name: string | null;
        check_in: string; check_out: string;
      }>(
        `SELECT r.id, r.status, rm.number AS room_number, category.name AS category_name,
                r.check_in_date::text AS check_in, r.check_out_date::text AS check_out
         FROM reservations r
         LEFT JOIN rooms rm ON rm.id = r.room_id
         LEFT JOIN categories category ON category.id = rm.category_id
         WHERE r.client_id = $1 AND r.status IN ('Pendente', 'Confirmada', 'EmAndamento')
         ORDER BY r.check_in_date ASC LIMIT 3`,
        [contact[0].client_id]
      )
    : [];
  const lastStay = contact[0]?.client_id
    ? await query<{ month: string }>(
      `SELECT to_char(check_in_date, 'YYYY-MM') AS month
       FROM reservations WHERE client_id = $1 AND status = 'Concluída'
       ORDER BY check_out_date DESC LIMIT 1`,
      [contact[0].client_id]
    )
    : [];
  return {
    booking,
    hotelToday: formatHotelDate(new Date()),
    stay: {
      checkIn: reading.checkIn,
      checkOut: reading.checkOut,
      nights: reading.checkIn && reading.checkOut
        ? Math.max(0, Math.round((Date.parse(`${reading.checkOut}T00:00:00Z`) - Date.parse(`${reading.checkIn}T00:00:00Z`)) / 86_400_000))
        : null,
      adults: reading.adults,
      childrenAges: reading.childrenAges,
      checkInWeekday: reading.checkIn ? weekdayName(reading.checkIn) : null,
      checkOutWeekday: reading.checkOut ? weekdayName(reading.checkOut) : null
    },
    availability,
    operationalRooms: operational[0]?.count ?? 0,
    prices: reading.adults ? prices : [],
    reservations: reservations.map((reservation) => ({
      code: reservation.id.slice(0, 8).toUpperCase(),
      status: reservation.status,
      room: reservation.room_number === null ? "" : String(reservation.room_number),
      category: reservation.category_name ?? "",
      checkIn: reservation.check_in,
      checkOut: reservation.check_out
    })),
    lastStay: lastStay[0]?.month ?? null
  };
}
