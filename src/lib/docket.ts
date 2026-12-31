import { createHash, timingSafeEqual } from "crypto";
import { NextRequest } from "next/server";
import { bumpSync, getDb, newId, nowIso, withTransaction } from "./db";
import { error } from "./http";
import { nextOpenPackage, PACKAGE_SESSION_MINUTES } from "./packages";
import { releasePackageSession } from "./booking";
import { findClientByContact, generateAccessCode, getClient, getSettings, listPackages, listServices } from "./store";
import { formatZonedIso, getZonedParts, localDate, zonedLocalToUtc } from "./time";
import { SessionFormat } from "./types";

const TIMEZONE = "America/Denver";
const RATE_LIMIT = 60;
const RATE_WINDOW_MS = 60_000;
const MAX_RANGE_DAYS = 366;
const MIN_DURATION = 15;
const MAX_DURATION = 240;
const MAX_NOTES = 4000;

const hits = new Map<string, number[]>();

export type DocketAppointment = {
  id: string;
  title: string;
  clientName: string;
  clientPhone: string;
  format: SessionFormat;
  start: string;
  durationMinutes: number;
  end: string;
  notes: string;
  updatedAt: string;
};

type BookingRow = {
  id: string;
  client_id: string;
  package_purchase_id: string | null;
  starts_at: string;
  ends_at: string;
  local_date: string;
  local_time: string;
  format: string;
  status: string;
  notes: string;
  updated_at: string;
  created_at: string;
  client_name: string;
  client_phone: string;
  session_notes: string | null;
  session_updated_at: string | null;
};

export function normalizeDocketDigest(value: unknown) {
  const digest = String(value ?? "")
    .trim()
    .toLowerCase();
  if (!digest) return "";
  if (!/^[0-9a-f]{64}$/.test(digest)) {
    throw new Error("Docket key digest must be a 64-character SHA-256 hex string.");
  }
  return digest;
}

async function registeredDigest() {
  try {
    const fromSettings = (await getSettings()).docketKeySha256.trim().toLowerCase();
    if (/^[0-9a-f]{64}$/.test(fromSettings)) return fromSettings;
  } catch {
    // Fall through to the env digest if settings cannot be read.
  }
  const fromEnv = String(process.env.DOCKET_KEY_SHA256 ?? "")
    .trim()
    .toLowerCase();
  if (/^[0-9a-f]{64}$/.test(fromEnv)) return fromEnv;
  return "";
}

function clientIp(request: NextRequest) {
  const forwarded = request.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0]?.trim() || "unknown";
  return request.headers.get("x-real-ip") || "unknown";
}

function rateLimited(request: NextRequest) {
  const ip = clientIp(request);
  const now = Date.now();
  const recent = (hits.get(ip) ?? []).filter((stamp) => now - stamp < RATE_WINDOW_MS);
  recent.push(now);
  hits.set(ip, recent);
  return recent.length > RATE_LIMIT;
}

function bearerToken(request: NextRequest) {
  const header = request.headers.get("authorization") ?? "";
  const match = header.match(/^Bearer\s+(.+)$/i);
  return match?.[1]?.trim() ?? "";
}

function digestMatches(token: string, digest: string) {
  const incoming = createHash("sha256").update(token).digest();
  const expected = Buffer.from(digest, "hex");
  if (incoming.length !== expected.length) return false;
  return timingSafeEqual(incoming, expected);
}

export async function guardDocket(request: NextRequest) {
  if (rateLimited(request)) {
    return error("Too many Docket requests. Try again in a minute.", 429);
  }
  const token = bearerToken(request);
  if (!token) return error("Invalid Docket key.", 401);
  const digest = await registeredDigest();
  if (!digest || !digestMatches(token, digest)) {
    return error("Invalid Docket key.", 401);
  }
  return null;
}

function normalizeFormat(value: unknown): SessionFormat | null {
  const raw = String(value ?? "")
    .trim()
    .toLowerCase()
    .replace("-", "_");
  if (raw === "phone" || raw === "in_person") return raw;
  return null;
}

function parseDuration(value: unknown) {
  const duration = Number(value);
  if (!Number.isInteger(duration) || duration < MIN_DURATION || duration > MAX_DURATION) {
    throw new Error(`durationMinutes must be an integer from ${MIN_DURATION} to ${MAX_DURATION}.`);
  }
  return duration;
}

export function parseAppointmentStart(value: unknown) {
  const raw = String(value ?? "").trim();
  if (!raw) throw new Error("start is required.");

  const localMatch = raw.match(/^(\d{4}-\d{2}-\d{2})[T ](\d{2}):(\d{2})(?::(\d{2}))?$/);
  if (localMatch) {
    const date = localMatch[1];
    const time = `${localMatch[2]}:${localMatch[3]}`;
    const instant = zonedLocalToUtc(date, time, TIMEZONE);
    const parts = getZonedParts(instant, TIMEZONE);
    if (parts.date !== date || parts.time !== time) {
      throw new Error("That America/Denver time does not exist because of daylight saving time.");
    }
    return instant;
  }

  const instant = new Date(raw);
  if (Number.isNaN(instant.getTime())) {
    throw new Error("start must be an ISO 8601 date and time.");
  }
  return instant;
}

function appointmentFromRow(row: BookingRow): DocketAppointment {
  const start = new Date(row.starts_at);
  const end = new Date(row.ends_at);
  const durationMinutes = Math.max(1, Math.round((end.getTime() - start.getTime()) / 60000));
  const sessionNotes = row.session_notes?.trim() ?? "";
  const notes = sessionNotes || row.notes || "";
  const updatedAt = [row.updated_at, row.session_updated_at, row.created_at]
    .filter(Boolean)
    .sort()
    .at(-1) as string;
  return {
    id: row.id,
    title: `Emotion Code: ${row.client_name}`,
    clientName: row.client_name,
    clientPhone: row.client_phone,
    format: row.format === "in_person" ? "in_person" : "phone",
    start: formatZonedIso(start, TIMEZONE),
    durationMinutes,
    end: formatZonedIso(end, TIMEZONE),
    notes,
    updatedAt,
  };
}

const ROW_SELECT = `SELECT
        b.id, b.client_id, b.package_purchase_id, b.starts_at, b.ends_at, b.local_date, b.local_time, b.format, b.status,
        b.notes, b.updated_at, b.created_at,
        c.name AS client_name, c.phone AS client_phone,
        s.notes AS session_notes, s.updated_at AS session_updated_at
      FROM bookings b
      JOIN clients c ON c.id = b.client_id
      LEFT JOIN session_records s ON s.booking_id = b.id`;

async function listRows() {
  const db = await getDb();
  return db.all<BookingRow>(`${ROW_SELECT} ORDER BY b.starts_at ASC`);
}

async function getRow(id: string) {
  const db = await getDb();
  return (await db.get<BookingRow>(`${ROW_SELECT} WHERE b.id = ?`, [id])) ?? null;
}

async function overlaps(start: Date, end: Date, ignoreId?: string) {
  const db = await getDb();
  const rows = await db.all<{ id: string; starts_at: string; ends_at: string }>(
    "SELECT id, starts_at, ends_at FROM bookings WHERE status IN ('scheduled', 'pending')",
  );
  return rows.some((row) => {
    if (ignoreId && row.id === ignoreId) return false;
    return start.getTime() < new Date(row.ends_at).getTime() && end.getTime() > new Date(row.starts_at).getTime();
  });
}

async function defaultServiceId() {
  const service = await defaultService();
  return service.id;
}

async function defaultService() {
  const services = await listServices(true);
  const individual =
    services.find((service) => service.enabled && service.kind === "individual" && service.durationMinutes === 30) ??
    services.find((service) => service.enabled && service.kind === "individual") ??
    services.find((service) => service.kind === "individual") ??
    services[0];
  if (!individual) throw new Error("No session type is available for Docket appointments.");
  return individual;
}

async function ensureClient(name: string, phone: string) {
  const existing = await findClientByContact("", phone);
  const db = await getDb();
  if (existing) {
    if (name && existing.name !== name) {
      await db.run("UPDATE clients SET name = ? WHERE id = ?", [name, existing.id]);
    }
    return (await getClient(existing.id))!;
  }
  const id = newId();
  await db.run(
    `INSERT INTO clients (id, name, email, phone, access_code, start_date, notes, is_sample, created_at)
     VALUES (?, ?, '', ?, ?, ?, '', 0, ?)`,
    [id, name, phone, generateAccessCode(), localDate(TIMEZONE), nowIso()],
  );
  return (await getClient(id))!;
}

function localParts(instant: Date) {
  const parts = getZonedParts(instant, TIMEZONE);
  return { date: parts.date, time: parts.time };
}

export async function listDocketAppointments(params: {
  from?: string | null;
  to?: string | null;
  updatedSince?: string | null;
}) {
  const from = params.from?.trim() || "";
  const to = params.to?.trim() || "";
  const updatedSince = params.updatedSince?.trim() || "";
  if (!from || !to) {
    throw new Error("from and to are required as America/Denver dates (YYYY-MM-DD) or ISO timestamps.");
  }
  const fromDate = from.slice(0, 10);
  const toDate = to.slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(fromDate) || !/^\d{4}-\d{2}-\d{2}$/.test(toDate) || fromDate > toDate) {
    throw new Error("from and to must be a valid date range.");
  }
  const span = (Date.parse(`${toDate}T00:00:00Z`) - Date.parse(`${fromDate}T00:00:00Z`)) / 86400000;
  if (span > MAX_RANGE_DAYS) {
    throw new Error(`Date range cannot exceed ${MAX_RANGE_DAYS} days.`);
  }
  if (updatedSince && Number.isNaN(Date.parse(updatedSince))) {
    throw new Error("updatedSince must be an ISO 8601 timestamp.");
  }

  const appointments: DocketAppointment[] = [];
  const cancelled: { id: string; updatedAt: string }[] = [];
  for (const row of await listRows()) {
    if (row.local_date < fromDate || row.local_date > toDate) continue;
    const appointment = appointmentFromRow(row);
    if (updatedSince && Date.parse(appointment.updatedAt) <= Date.parse(updatedSince)) continue;
    if (row.status === "cancelled") {
      cancelled.push({ id: row.id, updatedAt: appointment.updatedAt });
      continue;
    }
    appointments.push(appointment);
  }
  return { timezone: TIMEZONE, appointments, cancelled };
}

export async function createDocketAppointment(body: Record<string, unknown>) {
  const clientName = String(body.clientName ?? "").trim();
  const clientPhone = String(body.clientPhone ?? "").trim();
  const format = normalizeFormat(body.format);
  if (!clientName || !clientPhone) throw new Error("clientName and clientPhone are required.");
  if (!format) throw new Error("format must be phone or in_person.");
  const start = parseAppointmentStart(body.start);
  const durationMinutes = parseDuration(body.durationMinutes ?? (await defaultService()).durationMinutes);
  const notes = String(body.notes ?? "").trim();
  if (notes.length > MAX_NOTES) throw new Error("notes is too long.");
  const end = new Date(start.getTime() + durationMinutes * 60_000);
  if (await overlaps(start, end)) {
    const conflict = new Error("That time overlaps an existing appointment.");
    (conflict as Error & { status: number }).status = 409;
    throw conflict;
  }

  const client = await ensureClient(clientName, clientPhone);
  const local = localParts(start);
  const id = newId();
  const stamp = nowIso();
  const serviceId = await defaultServiceId();
  await withTransaction(async (db) => {
    let packagePurchaseId: string | null = null;
    if (durationMinutes === PACKAGE_SESSION_MINUTES) {
      const credit = nextOpenPackage(await listPackages(client.id));
      if (credit) {
        await db.run(
          "UPDATE package_purchases SET sessions_used = sessions_used + 1 WHERE id = ? AND sessions_used < sessions_total",
          [credit.id],
        );
        const updated = await db.get<{ sessions_used: number }>(
          "SELECT sessions_used FROM package_purchases WHERE id = ?",
          [credit.id],
        );
        if (updated && Number(updated.sessions_used) === credit.sessionsUsed + 1) {
          packagePurchaseId = credit.id;
        }
      }
    }
    await db.run(
      `INSERT INTO bookings (
        id, client_id, service_id, package_purchase_id, starts_at, ends_at, local_date, local_time,
        format, status, reminder_offsets, is_sample, created_at, updated_at, notes
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'scheduled', '[1440,60,15]', 0, ?, ?, ?)`,
      [
        id,
        client.id,
        serviceId,
        packagePurchaseId,
        start.toISOString(),
        end.toISOString(),
        local.date,
        local.time,
        format,
        stamp,
        stamp,
        notes,
      ],
    );
  });
  await bumpSync();
  return appointmentFromRow((await getRow(id))!);
}

export async function updateDocketAppointment(id: string, body: Record<string, unknown>) {
  const row = await getRow(id);
  if (!row || row.status === "cancelled") {
    const missing = new Error("Appointment not found.");
    (missing as Error & { status: number }).status = 404;
    throw missing;
  }

  const clientName = body.clientName == null ? row.client_name : String(body.clientName).trim();
  const clientPhone = body.clientPhone == null ? row.client_phone : String(body.clientPhone).trim();
  const format = body.format == null ? (row.format as SessionFormat) : normalizeFormat(body.format);
  if (!clientName || !clientPhone) throw new Error("clientName and clientPhone cannot be empty.");
  if (!format) throw new Error("format must be phone or in_person.");

  const start = body.start == null ? new Date(row.starts_at) : parseAppointmentStart(body.start);
  const currentDuration = Math.max(
    1,
    Math.round((new Date(row.ends_at).getTime() - new Date(row.starts_at).getTime()) / 60000),
  );
  const durationMinutes = body.durationMinutes == null ? currentDuration : parseDuration(body.durationMinutes);
  const notes = body.notes == null ? row.notes : String(body.notes).trim();
  if (notes.length > MAX_NOTES) throw new Error("notes is too long.");
  const end = new Date(start.getTime() + durationMinutes * 60_000);

  if (row.status === "scheduled" && (await overlaps(start, end, id))) {
    const conflict = new Error("That time overlaps an existing appointment.");
    (conflict as Error & { status: number }).status = 409;
    throw conflict;
  }

  const stamp = nowIso();
  const local = localParts(start);
  const db = await getDb();
  await db.run("UPDATE clients SET name = ?, phone = ? WHERE id = ?", [clientName, clientPhone, row.client_id]);
  await db.run(
    `UPDATE bookings SET starts_at = ?, ends_at = ?, local_date = ?, local_time = ?, format = ?, notes = ?, updated_at = ?
     WHERE id = ?`,
    [start.toISOString(), end.toISOString(), local.date, local.time, format, notes, stamp, id],
  );
  await db.run("UPDATE session_records SET notes = ?, format = ?, updated_at = ? WHERE booking_id = ?", [
    notes,
    format,
    stamp,
    id,
  ]);
  await bumpSync();
  return appointmentFromRow((await getRow(id))!);
}

export async function cancelDocketAppointment(id: string) {
  const row = await getRow(id);
  if (!row) {
    const missing = new Error("Appointment not found.");
    (missing as Error & { status: number }).status = 404;
    throw missing;
  }
  if (row.status !== "cancelled") {
    const db = await getDb();
    await db.run("UPDATE bookings SET status = 'cancelled', updated_at = ? WHERE id = ?", [nowIso(), id]);
    await releasePackageSession(row.package_purchase_id);
    await bumpSync();
  }
  const updated = (await getRow(id))!;
  return { id, cancelled: true, updatedAt: appointmentFromRow(updated).updatedAt };
}

export function docketError(err: unknown) {
  const status = typeof err === "object" && err && "status" in err ? Number((err as { status: number }).status) : 400;
  const message = err instanceof Error ? err.message : "Could not save that appointment.";
  return error(message, status || 400);
}
