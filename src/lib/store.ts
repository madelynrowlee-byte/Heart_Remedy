import { getDb, newId, nowIso } from "./db";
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
import { phonesMatch } from "./phone";

type Row = Record<string, unknown>;

export function getSettings(): Settings {
  const row = getDb().prepare("SELECT * FROM settings WHERE id = 1").get() as Row;
  return mapSettings(row);
}

export function getPinHash() {
  const row = getDb().prepare("SELECT pin_hash FROM settings WHERE id = 1").get() as { pin_hash: string };
  return row.pin_hash;
}

export function updateSettings(patch: Partial<Settings> & { pinHash?: string }) {
  const current = getSettings();
  const next = { ...current, ...patch };
  getDb()
    .prepare(
      `UPDATE settings SET
        practitioner_name = ?, business_name = ?, tagline = ?, description = ?, phone = ?, email = ?,
        service_area = ?, timezone = ?, seal_path = ?, photo_path = ?, docket_key_sha256 = ?, payment_options = ?, sms_webhook_url = ?,
        notify_browser = ?, sample_data = ?, cutoff_hour = ?, cutoff_minute = ?
        ${patch.pinHash ? ", pin_hash = ?" : ""}
      WHERE id = 1`,
    )
    .run(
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
      ...(patch.pinHash ? [patch.pinHash] : []),
    );
  return getSettings();
}

export function listServices(includeDisabled = false): Service[] {
  const rows = getDb()
    .prepare(
      `SELECT * FROM services ${includeDisabled ? "" : "WHERE enabled = 1"} ORDER BY sort_order ASC, name ASC`,
    )
    .all() as Row[];
  return rows.map(mapService);
}

export function getService(id: string) {
  const row = getDb().prepare("SELECT * FROM services WHERE id = ?").get(id) as Row | undefined;
  return row ? mapService(row) : null;
}

export function listWeekly(): WeeklyWindow[] {
  return (getDb().prepare("SELECT * FROM weekly_availability ORDER BY weekday, start_time").all() as Row[]).map(
    mapWeekly,
  );
}

export function listOverrides(): AvailabilityOverride[] {
  return (getDb().prepare("SELECT * FROM availability_overrides ORDER BY date, start_time").all() as Row[]).map(
    mapOverride,
  );
}

export function listClients(): Client[] {
  return (getDb().prepare("SELECT * FROM clients ORDER BY name COLLATE NOCASE").all() as Row[]).map(mapClient);
}

export function getClient(id: string) {
  const row = getDb().prepare("SELECT * FROM clients WHERE id = ?").get(id) as Row | undefined;
  return row ? mapClient(row) : null;
}

export function findClientByContact(email: string, phone: string) {
  const clients = listClients();
  const normalizedEmail = email.trim().toLowerCase();
  return (
    clients.find((client) => normalizedEmail && client.email.trim().toLowerCase() === normalizedEmail) ||
    clients.find((client) => phone && phonesMatch(client.phone, phone)) ||
    null
  );
}

export function findClientForLogin(identifier: string, accessCode: string) {
  const clients = listClients();
  const value = identifier.trim().toLowerCase();
  return (
    clients.find(
      (client) =>
        client.accessCode === accessCode.trim() &&
        (client.email.trim().toLowerCase() === value || phonesMatch(client.phone, identifier)),
    ) ?? null
  );
}

export function listBookings(filter?: { clientId?: string; status?: string }) {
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
  return (
    getDb()
      .prepare(`SELECT * FROM bookings ${where} ORDER BY starts_at ASC`)
      .all(...params) as Row[]
  ).map(mapBooking);
}

export function getBooking(id: string) {
  const row = getDb().prepare("SELECT * FROM bookings WHERE id = ?").get(id) as Row | undefined;
  return row ? mapBooking(row) : null;
}

export function listSessions(clientId?: string) {
  const rows = clientId
    ? (getDb()
        .prepare("SELECT * FROM session_records WHERE client_id = ? ORDER BY occurred_at DESC")
        .all(clientId) as Row[])
    : (getDb().prepare("SELECT * FROM session_records ORDER BY occurred_at DESC").all() as Row[]);
  return rows.map(mapSession);
}

export function getSession(id: string) {
  const row = getDb().prepare("SELECT * FROM session_records WHERE id = ?").get(id) as Row | undefined;
  return row ? mapSession(row) : null;
}

export function listPackages(clientId?: string) {
  const rows = clientId
    ? (getDb().prepare("SELECT * FROM package_purchases WHERE client_id = ? ORDER BY created_at DESC").all(clientId) as Row[])
    : (getDb().prepare("SELECT * FROM package_purchases ORDER BY created_at DESC").all() as Row[]);
  return rows.map(mapPackage);
}

export function listLedger(clientId?: string) {
  const rows = clientId
    ? (getDb().prepare("SELECT * FROM ledger WHERE client_id = ? ORDER BY created_at DESC").all(clientId) as Row[])
    : (getDb().prepare("SELECT * FROM ledger ORDER BY created_at DESC").all() as Row[]);
  return rows.map(mapLedger);
}

export function balanceFor(clientId: string) {
  const entries = listLedger(clientId);
  return entries.reduce((total, entry) => {
    if (entry.kind === "charge") return total + entry.amountCents;
    if (entry.kind === "payment") return total - entry.amountCents;
    return total + entry.amountCents;
  }, 0);
}

export function listMessages(clientId: string) {
  return (
    getDb().prepare("SELECT * FROM messages WHERE client_id = ? ORDER BY created_at ASC").all(clientId) as Row[]
  ).map(mapMessage);
}

export function listNotifications() {
  return (getDb().prepare("SELECT * FROM notifications ORDER BY created_at DESC LIMIT 100").all() as Row[]).map(
    mapNotification,
  );
}

export function unreadNotificationCount() {
  const row = getDb().prepare("SELECT COUNT(*) as count FROM notifications WHERE read_at IS NULL").get() as {
    count: number;
  };
  return row.count;
}

export function clientSummaries(): ClientSummary[] {
  return listClients().map((client) => summarizeClient(client));
}

export function summarizeClient(client: Client): ClientSummary {
  const sessions = listSessions(client.id);
  const bookings = listBookings({ clientId: client.id });
  const packages = listPackages(client.id);
  const unread = (
    getDb()
      .prepare("SELECT COUNT(*) as count FROM messages WHERE client_id = ? AND sender = 'client' AND read_at IS NULL")
      .get(client.id) as { count: number }
  ).count;
  return {
    ...client,
    balanceCents: balanceFor(client.id),
    sessionsCompleted: sessions.length,
    phoneSessions: sessions.filter((session) => session.format === "phone").length,
    inPersonSessions: sessions.filter((session) => session.format === "in_person").length,
    upcomingCount: bookings.filter((booking) => booking.status === "scheduled").length,
    unreadCount: unread,
    packageCredits: packages.reduce((sum, pack) => sum + Math.max(0, pack.sessionsTotal - pack.sessionsUsed), 0),
  };
}

export function publicProfile() {
  const settings = getSettings();
  return {
    practitionerName: settings.practitionerName,
    businessName: settings.businessName,
    tagline: settings.tagline,
    description: settings.description,
    phone: settings.phone,
    email: settings.email,
    serviceArea: settings.serviceArea,
    timezone: settings.timezone,
    sealPath: settings.sealPath,
    photoPath: settings.photoPath,
    paymentOptions: settings.paymentOptions,
    cutoffHour: settings.cutoffHour,
    cutoffMinute: settings.cutoffMinute,
  };
}

export function generateAccessCode() {
  return String(Math.floor(1000 + Math.random() * 9000));
}

export function createNotification(input: {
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
  getDb()
    .prepare(
      `INSERT INTO notifications (id, kind, title, body, client_id, created_at, read_at)
       VALUES (?, ?, ?, ?, ?, ?, NULL)`,
    )
    .run(item.id, item.kind, item.title, item.body, item.clientId, item.createdAt);
  return item;
}

export async function maybeSendWebhook(payload: Record<string, unknown>) {
  const settings = getSettings();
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
