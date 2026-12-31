import { getDb, newId, nowIso, withTransaction } from "./db";
import {
  mapBooking,
  mapClient,
  mapLedger,
  mapMessage,
  mapNotification,
  mapOverride,
  mapPackage,
  mapService,
  mapSession,
  mapSettings,
  mapWeekly,
} from "./mappers";
import {
  publicEmail,
  publicPaymentOptions,
  publicPhone,
  withDefaultContact,
  withDefaultPaymentOptions,
} from "./placeholders";
import {
  AvailabilityOverride,
  Booking,
  Client,
  ClientSummary,
  LedgerEntry,
  Message,
  NotificationItem,
  PackagePurchase,
  Service,
  SessionRecord,
  Settings,
  WeeklyWindow,
} from "./types";
import { packageRemainingLines } from "./packages";
import { phonesMatch } from "./phone";

type Row = Record<string, unknown>;

export async function getSettings(): Promise<Settings> {
  const db = await getDb();
  const row = await db.get<Row>("SELECT * FROM settings WHERE id = 1");
  if (!row) throw new Error("Heart Remedy settings are not ready.");
  const settings = mapSettings(row);
  const contact = withDefaultContact(settings.phone, settings.email, settings.serviceArea);
  return {
    ...settings,
    phone: contact.phone,
    email: contact.email,
    serviceArea: contact.serviceArea,
    paymentOptions: withDefaultPaymentOptions(settings.paymentOptions),
  };
}

export async function getPinHash() {
  const db = await getDb();
  const row = await db.get<{ pin_hash: string }>("SELECT pin_hash FROM settings WHERE id = 1");
  return row?.pin_hash ?? "";
}

export async function updateSettings(patch: Partial<Settings> & { pinHash?: string; pinMustChange?: boolean }) {
  const current = await getSettings();
  const next = { ...current, ...patch };
  const db = await getDb();
  await db.run(
    `UPDATE settings SET
      practitioner_name = ?, business_name = ?, tagline = ?, description = ?, phone = ?, email = ?,
      service_area = ?, timezone = ?, seal_path = ?, photo_path = ?, docket_key_sha256 = ?, payment_options = ?, sms_webhook_url = ?,
      notify_browser = ?, sample_data = ?, cutoff_hour = ?, cutoff_minute = ?, profile_published = ?, pin_must_change = ?
      ${patch.pinHash ? ", pin_hash = ?" : ""}
    WHERE id = 1`,
    [
      next.practitionerName,
      next.businessName,
      next.tagline,
      next.description,
      next.phone,
      next.email,
      next.serviceArea,
      next.timezone,
      next.sealPath,
      next.photoPath,
      next.docketKeySha256,
      JSON.stringify(next.paymentOptions),
      next.smsWebhookUrl,
      next.notifyBrowser ? 1 : 0,
      next.sampleData ? 1 : 0,
      next.cutoffHour,
      next.cutoffMinute,
      next.profilePublished ? 1 : 0,
      (patch.pinMustChange ?? next.pinMustChange) ? 1 : 0,
      ...(patch.pinHash ? [patch.pinHash] : []),
    ],
  );
  return getSettings();
}

export async function listServices(includeDisabled = false): Promise<Service[]> {
  const db = await getDb();
  const rows = await db.all<Row>(
    `SELECT * FROM services ${includeDisabled ? "" : "WHERE enabled = 1"} ORDER BY sort_order ASC, name ASC`,
  );
  return rows.map(mapService);
}

export async function getService(id: string) {
  const db = await getDb();
  const row = await db.get<Row>("SELECT * FROM services WHERE id = ?", [id]);
  return row ? mapService(row) : null;
}

export async function listWeekly(): Promise<WeeklyWindow[]> {
  const db = await getDb();
  return (await db.all<Row>("SELECT * FROM weekly_availability ORDER BY weekday, start_time")).map(mapWeekly);
}

export async function listOverrides(): Promise<AvailabilityOverride[]> {
  const db = await getDb();
  return (await db.all<Row>("SELECT * FROM availability_overrides ORDER BY date, start_time")).map(mapOverride);
}

export async function listClients(): Promise<Client[]> {
  const db = await getDb();
  return (await db.all<Row>("SELECT * FROM clients ORDER BY LOWER(name)")).map(mapClient);
}

export async function getClient(id: string) {
  const db = await getDb();
  const row = await db.get<Row>("SELECT * FROM clients WHERE id = ?", [id]);
  return row ? mapClient(row) : null;
}

export async function findClientByContact(email: string, phone: string) {
  const clients = await listClients();
  const normalizedEmail = email.trim().toLowerCase();
  return (
    clients.find((client) => normalizedEmail && client.email.trim().toLowerCase() === normalizedEmail) ||
    clients.find((client) => phone && phonesMatch(client.phone, phone)) ||
    null
  );
}

export async function findClientByPhone(phone: string) {
  if (!phone.trim()) return null;
  const clients = await listClients();
  return clients.find((client) => phonesMatch(client.phone, phone)) ?? null;
}

export async function getBookingByCode(code: string) {
  const db = await getDb();
  const row = await db.get<Row>("SELECT * FROM bookings WHERE payment_code = ?", [code]);
  return row ? mapBooking(row) : null;
}

export async function findClientForLogin(identifier: string, accessCode: string) {
  const clients = await listClients();
  const value = identifier.trim().toLowerCase();
  return (
    clients.find(
      (client) =>
        client.accessCode === accessCode.trim() &&
        (client.email.trim().toLowerCase() === value || phonesMatch(client.phone, identifier)),
    ) ?? null
  );
}

export async function setBookingReachedOut(bookingId: string, reachedOut: boolean) {
  const db = await getDb();
  await db.run("UPDATE bookings SET reached_out = ?, updated_at = ? WHERE id = ?", [reachedOut ? 1 : 0, nowIso(), bookingId]);
}

export async function markClientUpcomingReachedOut(clientId: string) {
  const db = await getDb();
  await db.run("UPDATE bookings SET reached_out = 1, updated_at = ? WHERE client_id = ? AND status = 'scheduled'", [
    nowIso(),
    clientId,
  ]);
}

export async function listBookings(filter?: { clientId?: string; status?: string }) {
  const clauses: string[] = [];
  const params: string[] = [];
  if (filter?.clientId) {
    clauses.push("client_id = ?");
    params.push(filter.clientId);
  }
  if (filter?.status) {
    clauses.push("status = ?");
    params.push(filter.status);
  }
  const where = clauses.length ? `WHERE ${clauses.join(" AND ")}` : "";
  const db = await getDb();
  return (await db.all<Row>(`SELECT * FROM bookings ${where} ORDER BY starts_at ASC`, params)).map(mapBooking);
}

export async function getBooking(id: string) {
  const db = await getDb();
  const row = await db.get<Row>("SELECT * FROM bookings WHERE id = ?", [id]);
  return row ? mapBooking(row) : null;
}

export async function listSessions(clientId?: string) {
  const db = await getDb();
  const rows = clientId
    ? await db.all<Row>("SELECT * FROM session_records WHERE client_id = ? ORDER BY occurred_at DESC", [clientId])
    : await db.all<Row>("SELECT * FROM session_records ORDER BY occurred_at DESC");
  return rows.map(mapSession);
}

export async function getSession(id: string) {
  const db = await getDb();
  const row = await db.get<Row>("SELECT * FROM session_records WHERE id = ?", [id]);
  return row ? mapSession(row) : null;
}

export async function listPackages(clientId?: string) {
  const db = await getDb();
  const rows = clientId
    ? await db.all<Row>("SELECT * FROM package_purchases WHERE client_id = ? ORDER BY created_at DESC", [clientId])
    : await db.all<Row>("SELECT * FROM package_purchases ORDER BY created_at DESC");
  return rows.map(mapPackage);
}

export async function listLedger(clientId?: string) {
  const db = await getDb();
  const rows = clientId
    ? await db.all<Row>("SELECT * FROM ledger WHERE client_id = ? ORDER BY created_at DESC", [clientId])
    : await db.all<Row>("SELECT * FROM ledger ORDER BY created_at DESC");
  return rows.map(mapLedger);
}

export async function balanceFor(clientId: string) {
  const entries = await listLedger(clientId);
  return entries.reduce((total, entry) => {
    if (entry.kind === "charge") return total + entry.amountCents;
    if (entry.kind === "payment") return total - entry.amountCents;
    return total + entry.amountCents;
  }, 0);
}

export async function listMessages(clientId: string) {
  const db = await getDb();
  return (await db.all<Row>("SELECT * FROM messages WHERE client_id = ? ORDER BY created_at ASC", [clientId])).map(
    mapMessage,
  );
}

export async function listNotifications() {
  const db = await getDb();
  return (await db.all<Row>("SELECT * FROM notifications ORDER BY created_at DESC LIMIT 100")).map(mapNotification);
}

export async function unreadNotificationCount() {
  const db = await getDb();
  const row = await db.get<{ count: number | string }>("SELECT COUNT(*) as count FROM notifications WHERE read_at IS NULL");
  return Number(row?.count ?? 0);
}

export async function clientSummaries(): Promise<ClientSummary[]> {
  const clients = await listClients();
  const summaries: ClientSummary[] = [];
  for (const client of clients) summaries.push(await summarizeClient(client));
  return summaries;
}

export async function summarizeClient(client: Client): Promise<ClientSummary> {
  const sessions = await listSessions(client.id);
  const bookings = await listBookings({ clientId: client.id });
  const packages = await listPackages(client.id);
  const db = await getDb();
  const unread = Number(
    (
      await db.get<{ count: number | string }>(
        "SELECT COUNT(*) as count FROM messages WHERE client_id = ? AND sender = 'client' AND read_at IS NULL",
        [client.id],
      )
    )?.count ?? 0,
  );
  return {
    ...client,
    balanceCents: await balanceFor(client.id),
    sessionsCompleted: sessions.length,
    phoneSessions: sessions.filter((session) => session.format === "phone").length,
    inPersonSessions: sessions.filter((session) => session.format === "in_person").length,
    upcomingCount: bookings.filter((booking) => booking.status === "scheduled" || booking.status === "pending").length,
    unreadCount: unread,
    packageCredits: packages.reduce((sum, pack) => sum + Math.max(0, pack.sessionsTotal - pack.sessionsUsed), 0),
    packageLines: packageRemainingLines(packages),
  };
}

export async function publicProfile() {
  const settings = await getSettings();
  return {
    practitionerName: settings.practitionerName,
    businessName: settings.businessName,
    tagline: settings.tagline,
    description: settings.description,
    phone: publicPhone(settings.phone, settings.profilePublished),
    email: publicEmail(settings.email, settings.profilePublished),
    serviceArea: settings.serviceArea,
    timezone: settings.timezone,
    sealPath: settings.sealPath,
    photoPath: settings.photoPath,
    paymentOptions: publicPaymentOptions(settings.paymentOptions, settings.profilePublished),
    cutoffHour: settings.cutoffHour,
    cutoffMinute: settings.cutoffMinute,
  };
}

export async function deleteClient(clientId: string) {
  const client = await getClient(clientId);
  if (!client) throw new Error("Client not found.");
  await withTransaction(async (db) => {
    await db.run("DELETE FROM messages WHERE client_id = ?", [clientId]);
    await db.run("DELETE FROM ledger WHERE client_id = ?", [clientId]);
    await db.run("DELETE FROM session_records WHERE client_id = ?", [clientId]);
    await db.run("DELETE FROM bookings WHERE client_id = ?", [clientId]);
    await db.run("DELETE FROM package_purchases WHERE client_id = ?", [clientId]);
    await db.run("DELETE FROM notifications WHERE client_id = ?", [clientId]);
    await db.run("DELETE FROM clients WHERE id = ?", [clientId]);
  });
}

export function generateAccessCode() {
  return String(Math.floor(1000 + Math.random() * 9000));
}

export async function createNotification(input: {
  kind: string;
  title: string;
  body: string;
  clientId?: string | null;
}) {
  const item: NotificationItem = {
    id: newId(),
    kind: input.kind,
    title: input.title,
    body: input.body,
    clientId: input.clientId ?? null,
    createdAt: nowIso(),
    readAt: null,
  };
  const db = await getDb();
  await db.run(
    `INSERT INTO notifications (id, kind, title, body, client_id, created_at, read_at)
     VALUES (?, ?, ?, ?, ?, ?, NULL)`,
    [item.id, item.kind, item.title, item.body, item.clientId, item.createdAt],
  );
  return item;
}

export async function maybeSendWebhook(payload: Record<string, unknown>) {
  const settings = await getSettings();
  if (!settings.smsWebhookUrl) return;
  try {
    await fetch(settings.smsWebhookUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
  } catch {
    // Optional outbound alert; in-app notifications still land.
  }
}

export type {
  AvailabilityOverride,
  Booking,
  Client,
  LedgerEntry,
  Message,
  PackagePurchase,
  Service,
  SessionRecord,
  WeeklyWindow,
};
