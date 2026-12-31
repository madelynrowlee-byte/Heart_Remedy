import { assertSlotAvailable } from "./availability";
import { bumpSync, getDb, newId, nowIso, withTransaction } from "./db";
import { nextOpenPackage, packageCoversService } from "./packages";
import {
  createNotification,
  findClientByContact,
  generateAccessCode,
  getClient,
  getService,
  getSettings,
  listPackages,
  maybeSendWebhook,
} from "./store";
import { SessionFormat } from "./types";
import { localDate } from "./time";

export type BookInput = {
  serviceId: string;
  date: string;
  time: string;
  format: SessionFormat;
  name: string;
  email: string;
  phone: string;
  clientId?: string;
  buyNewPackage?: boolean;
  practitionerOverride?: boolean;
  requirePayment?: boolean;
  paymentCode?: string;
};

export async function createBooking(input: BookInput) {
  const service = await getService(input.serviceId);
  if (!service || (!service.enabled && !input.practitionerOverride)) {
    throw new Error("That service is not available.");
  }
  if (input.format === "phone" && !service.allowPhone) {
    throw new Error("This service is not offered over the phone.");
  }
  if (input.format === "in_person" && !service.allowInPerson) {
    throw new Error("This service is not offered in person.");
  }

  const slot = await assertSlotAvailable(
    input.date,
    input.time,
    service.durationMinutes,
    Boolean(input.practitionerOverride),
  );

  const settings = await getSettings();
  const result = await withTransaction(async (db) => {
    let client = input.clientId ? await getClient(input.clientId) : await findClientByContact(input.email, input.phone);
    let createdClient = false;
    if (!client) {
      if (!input.name.trim() || (!input.email.trim() && !input.phone.trim())) {
        throw new Error("Please share your name and a phone number or email.");
      }
      const id = newId();
      await db.run(
        `INSERT INTO clients (id, name, email, phone, access_code, start_date, notes, is_sample, created_at)
         VALUES (?, ?, ?, ?, ?, ?, '', 0, ?)`,
        [
          id,
          input.name.trim(),
          input.email.trim(),
          input.phone.trim(),
          generateAccessCode(),
          localDate(settings.timezone),
          nowIso(),
        ],
      );
      client = await getClient(id);
      createdClient = true;
    }
    if (!client) throw new Error("Could not save the client.");

    const packages = await listPackages(client.id);
    const credit = nextOpenPackage(packages);
    let packagePurchaseId: string | null = null;
    let chargeCents = 0;
    let chargeDescription = service.name;
    let usedExistingPackage = false;
    let boughtPackage = false;

    const useExistingPackage =
      Boolean(credit) &&
      !input.buyNewPackage &&
      (packageCoversService(service) || (service.kind === "package" && service.durationMinutes === 30));

    if (useExistingPackage && credit) {
      packagePurchaseId = credit.id;
      await db.run(
        "UPDATE package_purchases SET sessions_used = sessions_used + 1 WHERE id = ? AND sessions_used < sessions_total",
        [credit.id],
      );
      const updated = await db.get<{ sessions_used: number }>(
        "SELECT sessions_used FROM package_purchases WHERE id = ?",
        [credit.id],
      );
      if (!updated || Number(updated.sessions_used) !== credit.sessionsUsed + 1) {
        throw new Error("No package sessions remaining.");
      }
      usedExistingPackage = true;
      chargeDescription = `${service.name} · package session`;
    } else if (service.kind === "package") {
      chargeCents = service.priceCents;
      chargeDescription = `${service.name} · first session scheduled`;
      boughtPackage = true;
      if (!input.requirePayment) {
        packagePurchaseId = newId();
        await db.run(
          `INSERT INTO package_purchases (id, client_id, service_id, sessions_total, sessions_used, price_cents, created_at)
           VALUES (?, ?, ?, ?, 1, ?, ?)`,
          [packagePurchaseId, client.id, service.id, service.sessionCount, service.priceCents, nowIso()],
        );
      }
    } else {
      chargeCents = service.priceCents;
    }

    const pending = Boolean(input.requirePayment) && chargeCents > 0 && !usedExistingPackage;
    const paymentCode = pending ? await reservePaymentCode(db, input.paymentCode) : "";
    const bookingId = newId();
    await db.run(
      `INSERT INTO bookings (
        id, client_id, service_id, package_purchase_id, starts_at, ends_at, local_date, local_time,
        format, status, reminder_offsets, is_sample, created_at, updated_at, notes, payment_code
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '[1440,60,15]', 0, ?, ?, '', ?)`,
      [
        bookingId,
        client.id,
        service.id,
        packagePurchaseId,
        slot.startsAt,
        slot.endsAt,
        slot.date,
        slot.time,
        input.format,
        pending ? "pending" : "scheduled",
        nowIso(),
        nowIso(),
        paymentCode,
      ],
    );

    if (chargeCents > 0 && !pending) {
      await db.run(
        `INSERT INTO ledger (id, client_id, kind, amount_cents, description, method, booking_id, package_purchase_id, created_at)
         VALUES (?, ?, 'charge', ?, ?, '', ?, ?, ?)`,
        [newId(), client.id, chargeCents, chargeDescription, bookingId, packagePurchaseId, nowIso()],
      );
    }

    return { client, bookingId, createdClient, usedExistingPackage, boughtPackage, chargeCents, pending, paymentCode };
  });

  await bumpSync();
  await createNotification({
    kind: result.pending ? "payment" : "booking",
    title: result.pending ? `${result.client.name} sent a booking payment` : `${result.client.name} booked a session`,
    body: result.pending
      ? `${service.name} on ${input.date} at ${input.time} is held until you mark the Venmo payment paid. Code ${result.paymentCode}.`
      : `${service.name} on ${input.date} at ${input.time} · ${input.format === "phone" ? "Over the Phone" : "In Person"}`,
    clientId: result.client.id,
  });
  void maybeSendWebhook({
    type: "booking",
    clientName: result.client.name,
    phone: result.client.phone,
    date: input.date,
    time: input.time,
    format: input.format,
  });

  return result;
}

export function normalizePaymentCode(value: string | undefined) {
  return String(value ?? "")
    .trim()
    .replace(/^#/, "")
    .toUpperCase();
}

export function isPaymentCode(value: string) {
  return /^HR[A-Z0-9]{4}$/.test(value);
}

export function makePaymentCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let suffix = "";
  for (let i = 0; i < 4; i += 1) suffix += alphabet[Math.floor(Math.random() * alphabet.length)];
  return `HR${suffix}`;
}

async function reservePaymentCode(db: { get: <T>(sql: string, params?: unknown[]) => Promise<T | undefined> }, requested?: string) {
  const wanted = normalizePaymentCode(requested);
  if (wanted) {
    if (!isPaymentCode(wanted)) throw new Error("That payment code is not valid.");
    const existing = await db.get<{ id: string }>("SELECT id FROM bookings WHERE payment_code = ?", [wanted]);
    if (existing) throw new Error("That payment code is already in use. Refresh the payment step and try again.");
    return wanted;
  }
  for (let attempt = 0; attempt < 8; attempt += 1) {
    const code = makePaymentCode();
    const existing = await db.get<{ id: string }>("SELECT id FROM bookings WHERE payment_code = ?", [code]);
    if (!existing) return code;
  }
  throw new Error("Could not create a payment code.");
}

export async function confirmPendingPayment(
  bookingId: string,
  options?: { source?: string; venmoTransactionId?: string | null; paidAt?: string | null },
) {
  const db = await getDb();
  const booking = await db.get<{
    id: string;
    client_id: string;
    service_id: string;
    package_purchase_id: string | null;
    status: string;
  }>("SELECT id, client_id, service_id, package_purchase_id, status FROM bookings WHERE id = ?", [bookingId]);
  if (!booking) throw new Error("Booking not found.");
  if (booking.status !== "pending") throw new Error("That booking is not waiting for payment.");
  const service = await getService(booking.service_id);
  if (!service) throw new Error("That service is not available.");

  await withTransaction(async (tx) => {
    let packagePurchaseId = booking.package_purchase_id;
    if (service.kind === "package" && !packagePurchaseId) {
      packagePurchaseId = newId();
      await tx.run(
        `INSERT INTO package_purchases (id, client_id, service_id, sessions_total, sessions_used, price_cents, created_at)
         VALUES (?, ?, ?, ?, 1, ?, ?)`,
        [packagePurchaseId, booking.client_id, service.id, service.sessionCount, service.priceCents, nowIso()],
      );
    }
    const existingCharge = await tx.get<{ id: string }>("SELECT id FROM ledger WHERE booking_id = ? AND kind = 'charge'", [
      bookingId,
    ]);
    if (!existingCharge && service.priceCents > 0) {
      const description =
        service.kind === "package" ? `${service.name} · first session scheduled` : service.name;
      await tx.run(
        `INSERT INTO ledger (id, client_id, kind, amount_cents, description, method, booking_id, package_purchase_id, created_at)
         VALUES (?, ?, 'charge', ?, ?, '', ?, ?, ?)`,
        [newId(), booking.client_id, service.priceCents, description, bookingId, packagePurchaseId, nowIso()],
      );
      const source = options?.source || "Venmo";
      await tx.run(
        `INSERT INTO ledger (id, client_id, kind, amount_cents, description, method, booking_id, package_purchase_id, created_at)
         VALUES (?, ?, 'payment', ?, ?, ?, ?, ?, ?)`,
        [
          newId(),
          booking.client_id,
          service.priceCents,
          source === "Venmo (auto)" ? "Venmo payment confirmed automatically" : "Venmo payment confirmed",
          source,
          bookingId,
          packagePurchaseId,
          options?.paidAt || nowIso(),
        ],
      );
    }
    await tx.run(
      `UPDATE bookings
       SET status = 'scheduled', package_purchase_id = ?, payment_source = ?, venmo_transaction_id = ?, paid_at = ?, updated_at = ?
       WHERE id = ? AND status = 'pending'`,
      [
        packagePurchaseId,
        options?.source || "Venmo",
        options?.venmoTransactionId || "",
        options?.paidAt || nowIso(),
        nowIso(),
        bookingId,
      ],
    );
  });
  await bumpSync();
  const client = await getClient(booking.client_id);
  await createNotification({
    kind: "payment",
    title: `${client?.name ?? "A client"} is confirmed`,
    body: `${service.name} is confirmed after payment.`,
    clientId: booking.client_id,
  });
  void maybeSendWebhook({
    type: "payment_confirmed",
    clientName: client?.name ?? "",
    bookingId,
    source: options?.source || "Venmo",
  });
}

export async function releasePackageSession(packagePurchaseId: string | null) {
  if (!packagePurchaseId) return;
  const db = await getDb();
  await db.run(
    "UPDATE package_purchases SET sessions_used = CASE WHEN sessions_used > 0 THEN sessions_used - 1 ELSE 0 END WHERE id = ?",
    [packagePurchaseId],
  );
}
