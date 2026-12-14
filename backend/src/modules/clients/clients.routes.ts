import { randomUUID } from "crypto";
import { Router } from "express";
import { pool, query } from "../../db/client.js";
import { validate } from "../../middlewares/validate.js";
import { inactiveDuplicateError, showsInactive } from "../deactivation/deactivation.service.js";
import { HttpError } from "../../utils/http-error.js";
import { asyncHandler } from "../../utils/async-handler.js";
import { normalizePhone } from "../whatsapp/phone.js";
import { autoLinkContactsForClient } from "../whatsapp/contact-link.service.js";
import { clientBodySchema, clientIdSchema, clientListQuerySchema, updateClientBodySchema } from "./clients.schema.js";
import { canManage } from "../../types/auth.js";
import { buildClientSearch } from "./clients.search.js";
import { auditActor, diffFields, recordAudit } from "../audit/audit.service.js";

interface ClientRow {
  id: string;
  full_name: string;
  cpf: string | null;
  email: string;
  fone: string;
  automovel: string;
  placa: string;
  address: string;
  city: string;
  state: string;
  profession: string;
  cep: string;
  neighborhood: string;
  lives_abroad: boolean;
  country: string;
  active: boolean;
}

interface ClientReservationRow {
  id: string;
  client_id: string;
  status: string;
  check_in_date: string;
  check_out_date: string;
  total_price: string;
  room_id: string | null;
  room_number: number | null;
  room_status: string | null;
  category_name: string | null;
  category_price: string | null;
}

interface ReservationGuestRow {
  id: string;
  reservation_id: string;
  name: string;
  age: number | null;
  pricing_rule_description: string | null;
  pricing_rule_price: string | null;
}

interface ReservationSummaryDto {
  id: string;
  status: string;
  checkInDate: string;
  checkOutDate: string;
  totalPrice: number;
  room?: {
    id: string;
    roomNumber: number;
    status: string;
    categoryName: string;
    categoryPrice: number;
  };
  guests: Array<{
    id: string;
    name: string;
    age: number | null;
    pricingRuleDescription: string;
    pricingRulePrice: number;
  }>;
}

interface AuditedClientRow {
  full_name: string;
  email: string;
  fone: string;
  automovel: string;
  placa: string;
  address: string;
  city: string;
  state: string;
  profession: string;
  cep: string;
  neighborhood: string;
  lives_abroad: boolean;
  country: string;
}

type AuditedClientFields = {
  fullName: string;
  email: string;
  fone: string;
  automovel: string;
  placa: string;
  address: string;
  city: string;
  state: string;
  profession: string;
  cep: string;
  neighborhood: string;
  livesAbroad: boolean;
  country: string;
};

function auditedFields(row: AuditedClientRow): AuditedClientFields {
  return {
    fullName: row.full_name,
    email: row.email,
    fone: row.fone,
    automovel: row.automovel,
    placa: row.placa,
    address: row.address,
    city: row.city,
    state: row.state,
    profession: row.profession,
    cep: row.cep,
    neighborhood: row.neighborhood,
    livesAbroad: row.lives_abroad,
    country: row.country
  };
}

function normalizeCpf(cpf: string): string {
  return cpf.replace(/\D/g, "");
}

function maskCpf(cpf: string | null): string {
  if (!cpf) return "";
  return `***.***.***-${cpf.replace(/\D/g, "").slice(-2)}`;
}

function mapClient(row: ClientRow, reservations?: ReservationSummaryDto[], includeSensitive = false) {
  return {
    id: row.id,
    fullName: row.full_name,
    cpf: includeSensitive ? row.cpf ?? "" : maskCpf(row.cpf),
    email: row.email,
    fone: row.fone,
    automovel: row.automovel,
    placa: row.placa,
    address: row.address,
    city: row.city,
    state: row.state,
    profession: row.profession,
    cep: row.cep,
    neighborhood: row.neighborhood,
    livesAbroad: row.lives_abroad,
    country: row.country,
    active: row.active,
    reservations: reservations ?? []
  };
}

async function getReservationsByClientIds(clientIds: string[]) {
  if (clientIds.length === 0) {
    return new Map<string, ReservationSummaryDto[]>();
  }

  const reservationRows = await query<ClientReservationRow>(
    `
      SELECT
        r.id,
        r.client_id,
        r.status,
        r.check_in_date::text AS check_in_date,
        r.check_out_date::text AS check_out_date,
        r.total_price::text AS total_price,
        rm.id AS room_id,
        rm.number AS room_number,
        rm.status AS room_status,
        c.name AS category_name,
        COALESCE(c.couple_price, c.price)::text AS category_price
      FROM reservations r
      LEFT JOIN rooms rm ON rm.id = r.room_id
      LEFT JOIN categories c ON c.id = rm.category_id
      WHERE r.client_id = ANY($1::uuid[])
      ORDER BY r.check_in_date DESC, r.created_at DESC
    `,
    [clientIds]
  );

  if (reservationRows.length === 0) {
    return new Map<string, ReservationSummaryDto[]>();
  }

  const reservationIds = reservationRows.map((row) => row.id);
  const guestRows = await query<ReservationGuestRow>(
    `
      SELECT
        g.id,
        g.reservation_id,
        g.name,
        g.age,
        pr.description AS pricing_rule_description,
        pr.price::text AS pricing_rule_price
      FROM reservation_guests g
      LEFT JOIN pricing_rules pr ON pr.id = g.pricing_rule_id
      WHERE g.reservation_id = ANY($1::uuid[])
      ORDER BY g.created_at ASC
    `,
    [reservationIds]
  );

  const guestsByReservation = new Map<string, ReservationGuestRow[]>();
  for (const guest of guestRows) {
    const current = guestsByReservation.get(guest.reservation_id) ?? [];
    current.push(guest);
    guestsByReservation.set(guest.reservation_id, current);
  }

  const reservationsByClient = new Map<string, ReservationSummaryDto[]>();
  for (const reservation of reservationRows) {
    const mappedReservation: ReservationSummaryDto = {
      id: reservation.id,
      status: reservation.status,
      checkInDate: reservation.check_in_date,
      checkOutDate: reservation.check_out_date,
      totalPrice: Number(reservation.total_price),
      room:
        reservation.room_id && reservation.room_number !== null
          ? {
              id: reservation.room_id,
              roomNumber: reservation.room_number,
              status: reservation.room_status ?? "",
              categoryName: reservation.category_name ?? "",
              categoryPrice: reservation.category_price ? Number(reservation.category_price) : 0
            }
          : undefined,
      guests: (guestsByReservation.get(reservation.id) ?? []).map((guest) => ({
        id: guest.id,
        name: guest.name,
        age: guest.age,
        pricingRuleDescription: guest.pricing_rule_description ?? "",
        pricingRulePrice: guest.pricing_rule_price ? Number(guest.pricing_rule_price) : 0
      }))
    };

    const currentClientReservations = reservationsByClient.get(reservation.client_id) ?? [];
    currentClientReservations.push(mappedReservation);
    reservationsByClient.set(reservation.client_id, currentClientReservations);
  }

  return reservationsByClient;
}

export const clientsRouter = Router();

clientsRouter.get(
  "/client",
  validate({ query: clientListQuerySchema }),
  asyncHandler(async (req, res) => {
    const page = Number(req.query.page);
    const limit = Number(req.query.pageSize ?? req.query.limit ?? 20);
    const offset = (page - 1) * limit;
    const search = buildClientSearch(req.query.search, req.user?.role);
    const searchConditions: string[] = [];
    const filterParams: string[] = [];
    if (search.text) {
      filterParams.push(search.text);
      searchConditions.push(
        `full_name ILIKE $${filterParams.length} ESCAPE '\\'`,
        `email ILIKE $${filterParams.length} ESCAPE '\\'`,
        `fone ILIKE $${filterParams.length} ESCAPE '\\'`
      );
    }
    if (search.cpf) {
      filterParams.push(search.cpf);
      const operator = search.cpfMatch === "partial" ? "ILIKE" : "=";
      searchConditions.push(`regexp_replace(cpf, '\\D', '', 'g') ${operator} $${filterParams.length}`);
    }
    const filters = searchConditions.length > 0 ? [`(${searchConditions.join(" OR ")})`] : [];
    if (!showsInactive(req.user?.role, req.query.includeInactive)) filters.push("active");
    const whereClause = filters.length > 0 ? `WHERE ${filters.join(" AND ")}` : "";
    const limitParam = filterParams.length + 1;
    const offsetParam = filterParams.length + 2;

    const [rows, countResult] = await Promise.all([
      query<ClientRow>(
        `SELECT id, full_name, cpf, email, fone, automovel, placa, address, city, state, profession, cep, neighborhood, lives_abroad, country, active
         FROM clients
         ${whereClause}
         ORDER BY full_name ASC, id ASC
         LIMIT $${limitParam} OFFSET $${offsetParam}`,
        [...filterParams, limit, offset]
      ),
      query<{ total: number }>(
        `SELECT COUNT(*)::int AS total FROM clients ${whereClause}`,
        filterParams
      )
    ]);

    const total = countResult[0]?.total ?? 0;
    const clientIds = rows.map(r => r.id);
    const reservationsByClient = clientIds.length > 0
      ? await getReservationsByClientIds(clientIds)
      : new Map<string, ReservationSummaryDto[]>();
    res.json({
      items: rows.map(row => mapClient(row, reservationsByClient.get(row.id))),
      total,
      page,
      pageSize: limit
    });
  })
);

clientsRouter.get(
  "/client/:id",
  validate({ params: clientIdSchema }),
  asyncHandler(async (req, res) => {
    const rows = await query<ClientRow>(
      `
        SELECT id, full_name, cpf, email, fone, automovel, placa, address, city, state, profession, cep, neighborhood, lives_abroad, country, active
        FROM clients
        WHERE id = $1
        LIMIT 1
      `,
      [req.params.id]
    );

    const client = rows[0];
    if (!client) {
      throw new HttpError(404, "Cliente não encontrado.");
    }

    const reservationsByClient = await getReservationsByClientIds([client.id]);
    res.json(mapClient(client, reservationsByClient.get(client.id), canManage(req.user?.role)));
  })
);

clientsRouter.post(
  "/client/create",
  validate({ body: clientBodySchema }),
  asyncHandler(async (req, res) => {
    const cpf = normalizeCpf(req.body.cpf);
    const client = {
      id: randomUUID(),
      fullName: req.body.fullName,
      cpf,
      email: req.body.email,
      fone: req.body.fone,
      automovel: req.body.automovel ?? "",
      placa: req.body.placa ?? "",
      address: req.body.address ?? "",
      city: req.body.city ?? "",
      state: req.body.state ?? "",
      profession: req.body.profession ?? "",
      cep: req.body.cep ?? "",
      neighborhood: req.body.neighborhood ?? "",
      livesAbroad: req.body.livesAbroad ?? false,
      country: req.body.country ?? ""
    };
    const foneE164 = normalizePhone(client.fone);
    const db = await pool.connect();

    try {
      await db.query("BEGIN");
      if (cpf) {
        const duplicate = await db.query<{ id: string; active: boolean }>(`SELECT id, active FROM clients WHERE cpf = $1 LIMIT 1`, [cpf]);
        const found = duplicate.rows[0];
        if (found && !found.active) {
          throw inactiveDuplicateError(found.id, "Já existe um hóspede desativado com este CPF. Reative o cadastro.");
        }
        if (found) {
          throw new HttpError(409, "Já existe cliente com este CPF.");
        }
      }

      await db.query(
        `
          INSERT INTO clients (id, full_name, cpf, email, fone, fone_e164, automovel, placa, address, city, state, profession,
                               cep, neighborhood, lives_abroad, country)
          VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16)
        `,
        [
          client.id, client.fullName, client.cpf || null, client.email, client.fone, foneE164,
          client.automovel, client.placa, client.address, client.city, client.state, client.profession,
          client.cep, client.neighborhood, client.livesAbroad, client.country
        ]
      );
      await autoLinkContactsForClient(db, client.id, foneE164);
      await db.query("COMMIT");
    } catch (error) {
      await db.query("ROLLBACK");
      throw error;
    } finally {
      db.release();
    }

    res.status(201).json({ ...client, cpf: canManage(req.user?.role) ? client.cpf : maskCpf(client.cpf) });
  })
);

clientsRouter.put(
  "/client/:id",
  validate({ params: clientIdSchema, body: updateClientBodySchema }),
  asyncHandler(async (req, res) => {
    const db = await pool.connect();
    let cpf: string | null = null;
    let saved: AuditedClientFields | null = null;
    const foneE164 = normalizePhone(req.body.fone);

    try {
      await db.query("BEGIN");
      const existing = await db.query<{ id: string; cpf: string | null } & AuditedClientRow>(
        `SELECT id, cpf, full_name, email, fone, automovel, placa, address, city, state, profession,
                cep, neighborhood, lives_abroad, country
         FROM clients WHERE id = $1 LIMIT 1 FOR UPDATE`,
        [req.params.id]
      );
      if (existing.rows.length === 0) {
        throw new HttpError(404, "Cliente não encontrado.");
      }
      const before = auditedFields(existing.rows[0]);

      cpf = req.body.cpf ? normalizeCpf(req.body.cpf) : existing.rows[0].cpf;
      if (req.body.cpf) {
        const duplicate = await db.query<{ id: string }>(
          `
            SELECT id
            FROM clients
            WHERE cpf = $1 AND id <> $2
            LIMIT 1
          `,
          [cpf, req.params.id]
        );
        if (duplicate.rows.length > 0) {
          throw new HttpError(409, "CPF já cadastrado para outro cliente.");
        }
      }

      await db.query(
        `
          UPDATE clients
          SET full_name = $1, cpf = $2, email = $3, fone = $4, fone_e164 = $5, automovel = $6, placa = $7,
              address = COALESCE($9, address), city = COALESCE($10, city), state = COALESCE($11, state),
              profession = COALESCE($12, profession), cep = COALESCE($13, cep),
              neighborhood = COALESCE($14, neighborhood), lives_abroad = COALESCE($15, lives_abroad),
              country = COALESCE($16, country)
          WHERE id = $8
        `,
        [
          req.body.fullName,
          cpf,
          req.body.email,
          req.body.fone,
          foneE164,
          req.body.automovel ?? "",
          req.body.placa ?? "",
          req.params.id,
          req.body.address ?? null,
          req.body.city ?? null,
          req.body.state ?? null,
          req.body.profession ?? null,
          req.body.cep ?? null,
          req.body.neighborhood ?? null,
          req.body.livesAbroad ?? null,
          req.body.country ?? null
        ]
      );
      saved = {
        fullName: req.body.fullName,
        email: req.body.email,
        fone: req.body.fone,
        automovel: req.body.automovel ?? "",
        placa: req.body.placa ?? "",
        address: req.body.address ?? before.address,
        city: req.body.city ?? before.city,
        state: req.body.state ?? before.state,
        profession: req.body.profession ?? before.profession,
        cep: req.body.cep ?? before.cep,
        neighborhood: req.body.neighborhood ?? before.neighborhood,
        livesAbroad: req.body.livesAbroad ?? before.livesAbroad,
        country: req.body.country ?? before.country
      };
      // CPF fica fora do histórico: é dado sensível e o histórico guarda só o necessário.
      const changes = diffFields(before, saved);
      if (Object.keys(changes).length > 0) {
        await recordAudit(db, auditActor(req), {
          action: "client_updated",
          target: { type: "client", id: req.params.id },
          details: { name: req.body.fullName, changes }
        });
      }
      await autoLinkContactsForClient(db, req.params.id, foneE164);
      await db.query("COMMIT");
    } catch (error) {
      await db.query("ROLLBACK");
      throw error;
    } finally {
      db.release();
    }

    res.json({
      id: req.params.id,
      ...saved,
      cpf: canManage(req.user?.role) ? cpf ?? "" : maskCpf(cpf)
    });
  })
);
