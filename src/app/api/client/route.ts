import { NextRequest } from "next/server";
import { getClientId } from "@/lib/auth";
import { bumpSync, getDb, newId, nowIso } from "@/lib/db";
import { error, json, readJson } from "@/lib/http";
import {
  balanceFor,
  createNotification,
  getBooking,
  getClient,
  getSettings,
  listBookings,
  listLedger,
  listMessages,
  listPackages,
  listServices,
  listSessions,
  maybeSendWebhook,
  publicProfile,
  summarizeClient,
} from "@/lib/store";

export const runtime = "nodejs";

async function requireClient() {
  const clientId = await getClientId();
  if (!clientId) return { error: error("Please sign in to see your Heart Remedy account.", 401) };
  const client = getClient(clientId);
  if (!client) return { error: error("Please sign in again.", 401) };
  return { client };
}

export async function GET() {
  const auth = await requireClient();
  if ("error" in auth && auth.error) return auth.error;
  const client = auth.client!;
  getDb()
    .prepare("UPDATE messages SET read_at = ? WHERE client_id = ? AND sender = 'practitioner' AND read_at IS NULL")
    .run(nowIso(), client.id);

  const bookings = listBookings({ clientId: client.id });
  return json({
    profile: publicProfile(),
    client: summarizeClient(client),
    bookings,
    sessions: listSessions(client.id),
    packages: listPackages(client.id),
    ledger: listLedger(client.id),
    messages: listMessages(client.id),
    services: listServices(),
    balanceCents: balanceFor(client.id),
    settings: {
      paymentOptions: getSettings().paymentOptions,
      phone: getSettings().phone,
      timezone: getSettings().timezone,
    },
  });
}

export async function POST(request: NextRequest) {
  const auth = await requireClient();
  if ("error" in auth && auth.error) return auth.error;
  const client = auth.client!;
  const body = await readJson<Record<string, unknown>>(request);
  const action = String(body.action ?? "");
  const db = getDb();

  if (action === "sendMessage") {
    const text = String(body.body ?? "").trim();
    if (!text) return error("Write a message first.");
    db.prepare(
      `INSERT INTO messages (id, client_id, sender, body, created_at, read_at) VALUES (?, ?, 'client', ?, ?, NULL)`,
    ).run(newId(), client.id, text, nowIso());
    createNotification({
      kind: "message",
      title: `${client.name} sent a message`,
      body: text,
      clientId: client.id,
    });
    bumpSync();
    void maybeSendWebhook({
      type: "message",
      clientName: client.name,
      phone: client.phone,
      body: text,
    });
    return json({ messages: listMessages(client.id) });
  }

  if (action === "paymentSent") {
    createNotification({
      kind: "payment",
      title: `${client.name} marked a payment as sent`,
      body: String(body.note || "Client tapped I've sent payment."),
      clientId: client.id,
    });
    bumpSync();
    void maybeSendWebhook({
      type: "payment",
      clientName: client.name,
      note: body.note ?? "",
    });
    return json({ ok: true });
  }

  if (action === "saveReminders") {
    const booking = getBooking(String(body.bookingId));
    if (!booking || booking.clientId !== client.id) return error("Session not found.", 404);
    const offsets = Array.isArray(body.offsets) ? (body.offsets as number[]) : [1440, 60, 15];
    db.prepare("UPDATE bookings SET reminder_offsets = ? WHERE id = ?").run(JSON.stringify(offsets), booking.id);
    bumpSync();
    return json({ ok: true, offsets });
  }

  return error("Unknown client action.");
}
