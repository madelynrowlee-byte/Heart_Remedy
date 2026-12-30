import { NextRequest } from "next/server";
import { getClientId } from "@/lib/auth";
import { bumpSync, getDb, newId, nowIso } from "@/lib/db";
import { error, json, readJson } from "@/lib/http";
import {
  balanceFor,
  createNotification,
  getBooking,
  getClient,
  listBookings,
  listLedger,
  listMessages,
  listPackages,
  listServices,
  listSessions,
  markClientUpcomingReachedOut,
  maybeSendWebhook,
  publicProfile,
  setBookingReachedOut,
  summarizeClient,
} from "@/lib/store";
import { withBookingPackageLabels, withSessionPackageLabels } from "@/lib/packages";

export const runtime = "nodejs";

async function requireClient() {
  const clientId = await getClientId();
  if (!clientId) return { error: error("Please sign in to see your Heart Remedy account.", 401) };
  const client = await getClient(clientId);
  if (!client) return { error: error("Please sign in again.", 401) };
  return { client };
}

export async function GET() {
  const auth = await requireClient();
  if ("error" in auth && auth.error) return auth.error;
  const client = auth.client!;
  const db = await getDb();
  await db.run("UPDATE messages SET read_at = ? WHERE client_id = ? AND sender = 'practitioner' AND read_at IS NULL", [
    nowIso(),
    client.id,
  ]);

  const profile = await publicProfile();
  const packages = await listPackages(client.id);
  const bookings = withBookingPackageLabels(await listBookings({ clientId: client.id }), packages);
  return json({
    profile,
    client: await summarizeClient(client),
    bookings,
    sessions: withSessionPackageLabels(await listSessions(client.id), bookings, packages),
    packages,
    ledger: await listLedger(client.id),
    messages: await listMessages(client.id),
    services: await listServices(),
    balanceCents: await balanceFor(client.id),
    settings: {
      paymentOptions: profile.paymentOptions,
      phone: profile.phone,
      timezone: profile.timezone,
    },
  });
}

export async function POST(request: NextRequest) {
  const auth = await requireClient();
  if ("error" in auth && auth.error) return auth.error;
  const client = auth.client!;
  const body = await readJson<Record<string, unknown>>(request);
  const action = String(body.action ?? "");
  const db = await getDb();

  if (action === "sendMessage") {
    const text = String(body.body ?? "").trim();
    if (!text) return error("Write a message first.");
    await db.run(
      `INSERT INTO messages (id, client_id, sender, body, created_at, read_at) VALUES (?, ?, 'client', ?, ?, NULL)`,
      [newId(), client.id, text, nowIso()],
    );
    await createNotification({
      kind: "message",
      title: `${client.name} sent a message`,
      body: text,
      clientId: client.id,
    });
    await markClientUpcomingReachedOut(client.id);
    await bumpSync();
    void maybeSendWebhook({
      type: "message",
      clientName: client.name,
      phone: client.phone,
      body: text,
    });
    return json({ messages: await listMessages(client.id) });
  }

  if (action === "paymentSent") {
    await createNotification({
      kind: "payment",
      title: `${client.name} marked a payment as sent`,
      body: String(body.note || "Client tapped I've sent payment."),
      clientId: client.id,
    });
    await bumpSync();
    void maybeSendWebhook({
      type: "payment",
      clientName: client.name,
      note: body.note ?? "",
    });
    return json({ ok: true });
  }

  if (action === "saveReminders") {
    const booking = await getBooking(String(body.bookingId));
    if (!booking || booking.clientId !== client.id) return error("Session not found.", 404);
    const offsets = Array.isArray(body.offsets) ? (body.offsets as number[]) : [1440, 60, 15];
    await db.run("UPDATE bookings SET reminder_offsets = ? WHERE id = ?", [JSON.stringify(offsets), booking.id]);
    await bumpSync();
    return json({ ok: true, offsets });
  }

  if (action === "saveReachedOut") {
    const booking = await getBooking(String(body.bookingId));
    if (!booking || booking.clientId !== client.id) return error("Session not found.", 404);
    const reachedOut = Boolean(body.reachedOut);
    await setBookingReachedOut(booking.id, reachedOut);
    await bumpSync();
    return json({ ok: true, reachedOut });
  }

  return error("Unknown client action.");
}
