import { NextRequest } from "next/server";
import fs from "fs";
import path from "path";
import { hashPin, isPractitioner } from "@/lib/auth";
import { cutoffStatus, listSlotsForDate } from "@/lib/availability";
import { createBooking } from "@/lib/booking";
import { bumpSync, getDb, getSyncRevision, newId, nowIso } from "@/lib/db";
import { error, json, readJson } from "@/lib/http";
import { clearSampleData, seedAll } from "@/lib/seed";
import {
  balanceFor,
  clientSummaries,
  createNotification,
  getBooking,
  getClient,
  getService,
  getSettings,
  listBookings,
  listLedger,
  listMessages,
  listNotifications,
  listOverrides,
  listPackages,
  listServices,
  listSessions,
  listWeekly,
  summarizeClient,
  updateSettings,
} from "@/lib/store";
import { PaymentOption, SessionFormat } from "@/lib/types";
import { localDate } from "@/lib/time";
import { normalizeDocketDigest } from "@/lib/docket";

export const runtime = "nodejs";

async function guard() {
  if (!(await isPractitioner())) return error("Please sign in as the practitioner.", 401);
  return null;
}

export async function GET(request: NextRequest) {
  const denied = await guard();
  if (denied) return denied;
  const view = new URL(request.url).searchParams.get("view") ?? "dashboard";
  const clientId = new URL(request.url).searchParams.get("clientId");

  if (view === "dashboard") {
    const bookings = listBookings();
    const today = localDate(getSettings().timezone);
    return json({
      settings: getSettings(),
      cutoff: cutoffStatus(),
      clients: clientSummaries(),
      todayBookings: bookings.filter((booking) => booking.localDate === today && booking.status === "scheduled"),
      upcoming: bookings.filter((booking) => booking.status === "scheduled").slice(0, 8),
      notifications: listNotifications().slice(0, 8),
      unreadNotifications: listNotifications().filter((item) => !item.readAt).length,
      revision: getSyncRevision(),
    });
  }

  if (view === "availability") {
    return json({
      settings: getSettings(),
      weekly: listWeekly(),
      overrides: listOverrides(),
      cutoff: cutoffStatus(),
    });
  }

  if (view === "services") {
    return json({ services: listServices(true) });
  }

  if (view === "clients") {
    return json({ clients: clientSummaries() });
  }

  if (view === "client" && clientId) {
    const client = getClient(clientId);
    if (!client) return error("Client not found.", 404);
    getDb()
      .prepare("UPDATE messages SET read_at = ? WHERE client_id = ? AND sender = 'client' AND read_at IS NULL")
      .run(nowIso(), clientId);
    return json({
      client: summarizeClient(client),
      bookings: listBookings({ clientId }),
      sessions: listSessions(clientId),
      packages: listPackages(clientId),
      ledger: listLedger(clientId),
      messages: listMessages(clientId),
      services: listServices(true),
      balanceCents: balanceFor(clientId),
    });
  }

  if (view === "messages") {
    return json({
      clients: clientSummaries(),
      threads: clientSummaries().map((client) => ({
        client,
        messages: listMessages(client.id),
      })),
    });
  }

  if (view === "notifications") {
    return json({ notifications: listNotifications(), settings: getSettings() });
  }

  if (view === "settings") {
    return json({ settings: getSettings() });
  }

  if (view === "slots") {
    const date = new URL(request.url).searchParams.get("date") ?? "";
    const serviceId = new URL(request.url).searchParams.get("serviceId") ?? "";
    const service = getService(serviceId) ?? listServices()[0];
    return json({ slots: service ? listSlotsForDate(date, service.durationMinutes, { ignoreCutoff: true }) : [] });
  }

  return error("Unknown practitioner view.");
}

export async function POST(request: NextRequest) {
  const denied = await guard();
  if (denied) return denied;

  const contentType = request.headers.get("content-type") ?? "";
  if (contentType.includes("multipart/form-data")) {
    const form = await request.formData();
    const seal = form.get("seal");
    const photo = form.get("photo");
    if (seal instanceof File) {
      const bytes = Buffer.from(await seal.arrayBuffer());
      const ext = seal.type.includes("png") ? "png" : seal.type.includes("svg") ? "svg" : "jpg";
      const filename = `seal-upload.${ext}`;
      const dest = path.join(process.cwd(), "public", "uploads", filename);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, bytes);
      updateSettings({ sealPath: `/uploads/${filename}?v=${Date.now()}` });
      bumpSync();
      return json({ ok: true, sealPath: getSettings().sealPath });
    }
    if (photo instanceof File) {
      const bytes = Buffer.from(await photo.arrayBuffer());
      const ext = photo.type.includes("png") ? "png" : photo.type.includes("webp") ? "webp" : "jpg";
      const filename = `profile-upload.${ext}`;
      const dest = path.join(process.cwd(), "public", "uploads", filename);
      fs.mkdirSync(path.dirname(dest), { recursive: true });
      fs.writeFileSync(dest, bytes);
      updateSettings({ photoPath: `/uploads/${filename}?v=${Date.now()}` });
      bumpSync();
      return json({ ok: true, photoPath: getSettings().photoPath });
    }
    return error("Choose a seal or profile photo to upload.");
  }

  const body = await readJson<Record<string, unknown>>(request);
  const action = String(body.action ?? "");
  const db = getDb();

  try {
    if (action === "saveWeekly") {
      const windows = body.windows as { weekday: number; startTime: string; endTime: string }[];
      db.prepare("DELETE FROM weekly_availability").run();
      const insert = db.prepare(
        "INSERT INTO weekly_availability (id, weekday, start_time, end_time) VALUES (?, ?, ?, ?)",
      );
      windows.forEach((window) => insert.run(newId(), window.weekday, window.startTime, window.endTime));
      bumpSync();
      return json({ weekly: listWeekly() });
    }

    if (action === "addOverride") {
      db.prepare(
        `INSERT INTO availability_overrides (id, date, kind, start_time, end_time, note)
         VALUES (?, ?, ?, ?, ?, ?)`,
      ).run(
        newId(),
        body.date,
        body.kind,
        body.startTime || null,
        body.endTime || null,
        body.note ?? "",
      );
      bumpSync();
      return json({ overrides: listOverrides() });
    }

    if (action === "deleteOverride") {
      db.prepare("DELETE FROM availability_overrides WHERE id = ?").run(body.id);
      bumpSync();
      return json({ overrides: listOverrides() });
    }

    if (action === "saveService") {
      const id = String(body.id || newId());
      const existing = getService(id);
      const sortOrder = existing?.sortOrder ?? listServices(true).length + 1;
      db.prepare(
        `INSERT INTO services (
          id, name, description, kind, duration_minutes, price_cents, session_count, compare_at_cents,
          allow_phone, allow_in_person, enabled, sort_order
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(id) DO UPDATE SET
          name = excluded.name, description = excluded.description, kind = excluded.kind,
          duration_minutes = excluded.duration_minutes, price_cents = excluded.price_cents,
          session_count = excluded.session_count, compare_at_cents = excluded.compare_at_cents,
          allow_phone = excluded.allow_phone, allow_in_person = excluded.allow_in_person,
          enabled = excluded.enabled`,
      ).run(
        id,
        body.name,
        body.description,
        body.kind,
        Number(body.durationMinutes),
        Number(body.priceCents),
        Number(body.sessionCount || 1),
        body.compareAtCents == null || body.compareAtCents === "" ? null : Number(body.compareAtCents),
        body.allowPhone ? 1 : 0,
        body.allowInPerson ? 1 : 0,
        body.enabled === false ? 0 : 1,
        sortOrder,
      );
      bumpSync();
      return json({ services: listServices(true) });
    }

    if (action === "reorderServices") {
      const ids = body.ids as string[];
      ids.forEach((id, index) => {
        db.prepare("UPDATE services SET sort_order = ? WHERE id = ?").run(index + 1, id);
      });
      bumpSync();
      return json({ services: listServices(true) });
    }

    if (action === "deleteService") {
      db.prepare("UPDATE services SET enabled = 0 WHERE id = ?").run(body.id);
      bumpSync();
      return json({ services: listServices(true) });
    }

    if (action === "saveClient") {
      const id = String(body.id || newId());
      const existing = getClient(id);
      if (existing) {
        db.prepare(
          `UPDATE clients SET name = ?, email = ?, phone = ?, start_date = ?, notes = ? WHERE id = ?`,
        ).run(body.name, body.email ?? "", body.phone ?? "", body.startDate, body.notes ?? "", id);
      } else {
        db.prepare(
          `INSERT INTO clients (id, name, email, phone, access_code, start_date, notes, is_sample, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`,
        ).run(
          id,
          body.name,
          body.email ?? "",
          body.phone ?? "",
          String(body.accessCode || Math.floor(1000 + Math.random() * 9000)),
          body.startDate || localDate(getSettings().timezone),
          body.notes ?? "",
          nowIso(),
        );
      }
      bumpSync();
      return json({ client: summarizeClient(getClient(id)!) });
    }

    if (action === "saveSession") {
      const id = String(body.id || newId());
      const emotions = (body.trappedEmotions as string[]) ?? [];
      const existing = db.prepare("SELECT id FROM session_records WHERE id = ?").get(id);
      if (existing) {
        db.prepare(
          `UPDATE session_records SET format = ?, trapped_emotions = ?, notes = ?, local_date = ?, updated_at = ? WHERE id = ?`,
        ).run(body.format, JSON.stringify(emotions), body.notes ?? "", body.localDate, nowIso(), id);
        if (body.bookingId) {
          db.prepare("UPDATE bookings SET format = ?, notes = ?, updated_at = ? WHERE id = ?").run(
            body.format,
            body.notes ?? "",
            nowIso(),
            body.bookingId,
          );
        }
      } else {
        db.prepare(
          `INSERT INTO session_records (
            id, booking_id, client_id, occurred_at, local_date, format, trapped_emotions, notes, is_sample, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
        ).run(
          id,
          body.bookingId || null,
          body.clientId,
          nowIso(),
          body.localDate,
          body.format,
          JSON.stringify(emotions),
          body.notes ?? "",
          nowIso(),
          nowIso(),
        );
        if (body.bookingId) {
          db.prepare("UPDATE bookings SET status = 'completed', format = ?, notes = ?, updated_at = ? WHERE id = ?").run(
          body.format,
          body.notes ?? "",
          nowIso(),
          body.bookingId,
        );
        }
      }
      bumpSync();
      return json({ sessions: listSessions(String(body.clientId)) });
    }

    if (action === "recordPayment") {
      db.prepare(
        `INSERT INTO ledger (id, client_id, kind, amount_cents, description, method, booking_id, package_purchase_id, created_at)
         VALUES (?, ?, 'payment', ?, ?, ?, NULL, NULL, ?)`,
      ).run(newId(), body.clientId, Number(body.amountCents), body.description || "Payment received", body.method ?? "", nowIso());
      bumpSync();
      return json({ balanceCents: balanceFor(String(body.clientId)), ledger: listLedger(String(body.clientId)) });
    }

    if (action === "adjustBalance") {
      db.prepare(
        `INSERT INTO ledger (id, client_id, kind, amount_cents, description, method, booking_id, package_purchase_id, created_at)
         VALUES (?, ?, 'adjustment', ?, ?, '', NULL, NULL, ?)`,
      ).run(newId(), body.clientId, Number(body.amountCents), body.description || "Balance adjustment", nowIso());
      bumpSync();
      return json({ balanceCents: balanceFor(String(body.clientId)), ledger: listLedger(String(body.clientId)) });
    }

    if (action === "addCharge") {
      db.prepare(
        `INSERT INTO ledger (id, client_id, kind, amount_cents, description, method, booking_id, package_purchase_id, created_at)
         VALUES (?, ?, 'charge', ?, ?, '', NULL, NULL, ?)`,
      ).run(newId(), body.clientId, Number(body.amountCents), body.description || "Session charge", nowIso());
      bumpSync();
      return json({ balanceCents: balanceFor(String(body.clientId)), ledger: listLedger(String(body.clientId)) });
    }

    if (action === "sendMessage") {
      const client = getClient(String(body.clientId));
      if (!client) return error("Client not found.", 404);
      db.prepare(
        `INSERT INTO messages (id, client_id, sender, body, created_at, read_at) VALUES (?, ?, 'practitioner', ?, ?, NULL)`,
      ).run(newId(), client.id, String(body.body ?? "").trim(), nowIso());
      bumpSync();
      return json({ messages: listMessages(client.id) });
    }

    if (action === "markNotificationsRead") {
      db.prepare("UPDATE notifications SET read_at = ? WHERE read_at IS NULL").run(nowIso());
      bumpSync();
      return json({ notifications: listNotifications() });
    }

    if (action === "saveSettings") {
      const pin = typeof body.pin === "string" ? body.pin.trim() : "";
      updateSettings({
        practitionerName: String(body.practitionerName ?? getSettings().practitionerName),
        businessName: String(body.businessName ?? getSettings().businessName),
        tagline: String(body.tagline ?? getSettings().tagline),
        description: String(body.description ?? getSettings().description),
        phone: String(body.phone ?? getSettings().phone),
        email: String(body.email ?? getSettings().email),
        serviceArea: String(body.serviceArea ?? getSettings().serviceArea),
        timezone: String(body.timezone ?? getSettings().timezone),
        paymentOptions: (body.paymentOptions as PaymentOption[]) ?? getSettings().paymentOptions,
        smsWebhookUrl: String(body.smsWebhookUrl ?? getSettings().smsWebhookUrl),
        docketKeySha256: normalizeDocketDigest(body.docketKeySha256 ?? getSettings().docketKeySha256),
        notifyBrowser: Boolean(body.notifyBrowser),
        pinHash: pin ? hashPin(pin) : undefined,
      });
      bumpSync();
      return json({ settings: getSettings() });
    }

    if (action === "resetSeal") {
      updateSettings({ sealPath: "/seal/official-seal.png" });
      bumpSync();
      return json({ settings: getSettings() });
    }

    if (action === "resetPhoto") {
      updateSettings({ photoPath: "/profile/madelyn-profile.jpg" });
      bumpSync();
      return json({ settings: getSettings() });
    }

    if (action === "clearSampleData") {
      clearSampleData(db);
      bumpSync();
      return json({ ok: true });
    }

    if (action === "restoreSampleData") {
      seedAll(db);
      bumpSync();
      return json({ ok: true });
    }

    if (action === "cancelBooking") {
      const booking = getBooking(String(body.bookingId));
      if (!booking) return error("Booking not found.", 404);
      db.prepare("UPDATE bookings SET status = 'cancelled', updated_at = ? WHERE id = ?").run(nowIso(), booking.id);
      if (booking.packagePurchaseId) {
        db.prepare(
          "UPDATE package_purchases SET sessions_used = MAX(sessions_used - 1, 0) WHERE id = ?",
        ).run(booking.packagePurchaseId);
      }
      bumpSync();
      return json({ ok: true });
    }

    if (action === "bookForClient") {
      const result = createBooking({
        serviceId: String(body.serviceId),
        date: String(body.date),
        time: String(body.time),
        format: body.format as SessionFormat,
        name: "",
        email: "",
        phone: "",
        clientId: String(body.clientId),
        usePackageCredit: Boolean(body.usePackageCredit),
        practitionerOverride: true,
      });
      return json({ ok: true, bookingId: result.bookingId });
    }

    if (action === "createTestNotification") {
      createNotification({
        kind: "message",
        title: "Test notification",
        body: "This is a sample alert so you can confirm notifications are working.",
      });
      bumpSync();
      return json({ notifications: listNotifications() });
    }

    return error("Unknown practitioner action.");
  } catch (err) {
    return error(err instanceof Error ? err.message : "Could not save that change.");
  }
}
