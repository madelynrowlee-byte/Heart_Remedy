import { createHash, timingSafeEqual } from "crypto";
import { NextRequest } from "next/server";
import { confirmPendingPayment, normalizePaymentCode } from "./booking";
import { getDb } from "./db";
import { json } from "./http";
import { getClient, getService, listBookings } from "./store";

const RATE_LIMIT = 30;
const RATE_WINDOW_MS = 60_000;
const hits = new Map<string, number[]>();

type PendingItem = {
  bookingId: string;
  code: string;
  clientName: string;
  service: string;
  amountDue: number;
  amountDueCents: number;
  startsAt: string;
  createdAt: string;
};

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

export function venmoMatchAuthorized(request: NextRequest) {
  const digest = String(process.env.VENMO_MATCH_KEY_SHA256 ?? "")
    .trim()
    .toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(digest)) return false;
  const token = bearerToken(request);
  return Boolean(token && digestMatches(token, digest));
}

export function guardVenmoMatch(request: NextRequest) {
  if (rateLimited(request)) {
    return json({ status: "rate_limited" }, 429);
  }
  const digest = String(process.env.VENMO_MATCH_KEY_SHA256 ?? "")
    .trim()
    .toLowerCase();
  if (!/^[0-9a-f]{64}$/.test(digest)) {
    return json({ status: "unavailable" }, 503);
  }
  const token = bearerToken(request);
  if (!token || !digestMatches(token, digest)) {
    return json({ status: "unauthorized" }, 401);
  }
  return null;
}

function namesMatch(clientName: string, payerName: string) {
  const normalize = (value: string) =>
    value
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, " ")
      .replace(/\s+/g, " ")
      .trim();
  const client = normalize(clientName);
  const payer = normalize(payerName);
  if (!client || !payer) return false;
  if (client === payer) return true;
  const clientParts = client.split(" ");
  const payerParts = payer.split(" ");
  if (clientParts.length < 2 || payerParts.length < 2) return false;
  return clientParts[0] === payerParts[0] && clientParts[clientParts.length - 1] === payerParts[payerParts.length - 1];
}

function brief(item: PendingItem) {
  return {
    code: item.code,
    clientName: item.clientName,
    service: item.service,
    amountDue: item.amountDue,
    startsAt: item.startsAt,
  };
}

async function pendingItems(): Promise<PendingItem[]> {
  const bookings = (await listBookings()).filter((booking) => booking.status === "pending");
  const items: PendingItem[] = [];
  for (const booking of bookings) {
    const client = await getClient(booking.clientId);
    const service = await getService(booking.serviceId);
    const amountDueCents = service?.priceCents ?? 0;
    items.push({
      bookingId: booking.id,
      code: booking.paymentCode,
      clientName: client?.name ?? "",
      service: service?.name ?? "",
      amountDue: amountDueCents / 100,
      amountDueCents,
      startsAt: booking.startsAt,
      createdAt: booking.createdAt,
    });
  }
  return items;
}

export async function listPendingVenmoMatches() {
  const items = await pendingItems();
  return items.map((item) => ({
    code: item.code,
    clientName: item.clientName,
    service: item.service,
    amountDue: item.amountDue,
    startsAt: item.startsAt,
    createdAt: item.createdAt,
  }));
}

export async function matchVenmoPayment(body: {
  code?: string;
  amount?: number;
  payerName?: string;
  note?: string;
  venmoTransactionId?: string;
  paidAt?: string;
}) {
  const amount = Number(body.amount);
  if (!Number.isFinite(amount)) {
    return { http: 422, body: { status: "amount_mismatch", due: null, received: body.amount ?? null } };
  }
  const receivedCents = Math.round(amount * 100);
  const transactionId = String(body.venmoTransactionId ?? "").trim();
  const db = await getDb();

  if (transactionId) {
    const existing = await db.get<{ id: string; status: string }>(
      "SELECT id, status FROM bookings WHERE venmo_transaction_id = ?",
      [transactionId],
    );
    if (existing) {
      return { http: 200, body: { status: "already_paid" } };
    }
  }

  const code = normalizePaymentCode(body.code || codeFromNote(body.note));
  const pending = await pendingItems();

  if (code) {
    const paid = await db.get<{ id: string; status: string; payment_code: string }>(
      "SELECT id, status, payment_code FROM bookings WHERE payment_code = ?",
      [code],
    );
    if (paid && paid.status !== "pending") {
      return { http: 200, body: { status: "already_paid" } };
    }
    const match = pending.find((item) => item.code === code);
    if (!match) {
      return { http: 404, body: { status: "no_match", candidates: pending.map(brief) } };
    }
    if (receivedCents < match.amountDueCents) {
      return { http: 422, body: { status: "amount_mismatch", due: match.amountDue, received: amount } };
    }
    return mark(match, transactionId, body.paidAt);
  }

  const payerName = String(body.payerName ?? "").trim();
  const candidates = pending.filter(
    (item) => namesMatch(item.clientName, payerName) && receivedCents === item.amountDueCents,
  );
  if (candidates.length === 0) {
    const named = pending.filter((item) => namesMatch(item.clientName, payerName));
    if (named.length === 1 && receivedCents < named[0].amountDueCents) {
      return { http: 422, body: { status: "amount_mismatch", due: named[0].amountDue, received: amount } };
    }
    return { http: 404, body: { status: "no_match", candidates: pending.map(brief) } };
  }
  if (candidates.length > 1) {
    return { http: 409, body: { status: "ambiguous", candidates: candidates.map(brief) } };
  }
  return mark(candidates[0], transactionId, body.paidAt);
}

function codeFromNote(note: string | undefined) {
  const match = String(note ?? "").toUpperCase().match(/#?(HR[A-Z0-9]{4})\b/);
  return match?.[1] ?? "";
}

async function mark(item: PendingItem, transactionId: string, paidAt?: string) {
  await confirmPendingPayment(item.bookingId, {
    source: "Venmo (auto)",
    venmoTransactionId: transactionId || null,
    paidAt: paidAt || null,
  });
  return {
    http: 200,
    body: {
      status: "marked_paid",
      bookingId: item.bookingId,
      clientName: item.clientName,
      service: item.service,
      startsAt: item.startsAt,
    },
  };
}
