import { NextRequest } from "next/server";
import { hashPin, isPractitioner, isWeakPin, pinMustChange } from "@/lib/auth";
import { cutoffStatus, listSlotsForDate } from "@/lib/availability";
import { confirmBooking, createBooking } from "@/lib/booking";
import { bumpSync, getDb, getSyncRevision, newId, nowIso, saveUpload, storageStatus } from "@/lib/db";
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
  deleteClient,
  listServices,
  listSessions,
  listWeekly,
  setBookingReachedOut,
  summarizeClient,
  updateSettings,
} from "@/lib/store";
import { PaymentOption, SessionFormat } from "@/lib/types";
import { withBookingPackageLabels, withSessionPackageLabels } from "@/lib/packages";
import { releasePackageSession } from "@/lib/booking";
import { localDate } from "@/lib/time";
import { normalizeDocketDigest } from "@/lib/docket";

export const runtime = "nodejs";

async function guard() {
  if (!(await isPractitioner())) return error("Please sign in as the practitioner.", 401);
  return null;
}

async function requireChangedPin() {
  if (await pinMustChange()) {
    return error("Change the starter passcode in Settings before using the studio.", 403);
  }
  return null;
}

export async function GET(request: NextRequest) {
  const denied = await guard();
  if (denied) return denied;
  const view = new URL(request.url).searchParams.get("view") ?? "dashboard";
  const clientId = new URL(request.url).searchParams.get("clientId");
  const mustChange = await pinMustChange();

  if (mustChange && view !== "settings") {
    return error("Change the starter passcode in Settings before using the studio.", 403);
  }

  if (view === "dashboard") {
    const packages = await listPackages();
    const bookings = withBookingPackageLabels(await listBookings(), packages);
    const settings = await getSettings();
    const today = localDate(settings.timezone);
    const notifications = await listNotifications();
    return json({
      settings,
      cutoff: await cutoffStatus(),
      clients: await clientSummaries(),
      todayBookings: bookings.filter(
        (booking) => booking.localDate === today && (booking.status === "scheduled" || booking.status === "pending"),
      ),
      upcoming: bookings.filter((booking) => booking.status === "scheduled" || booking.status === "pending").slice(0, 8),
      pendingPayments: bookings.filter((booking) => booking.status === "pending"),
      notifications: notifications.slice(0, 8),
      unreadNotifications: notifications.filter((item) => !item.readAt).length,
      revision: await getSyncRevision(),
    });
  }

  if (view === "availability") {
    return json({
      settings: await getSettings(),
      weekly: await listWeekly(),
      overrides: await listOverrides(),
      cutoff: await cutoffStatus(),
    });
  }

  if (view === "services") {
    return json({ services: await listServices(true) });
  }

  if (view === "clients") {
    return json({ clients: await clientSummaries() });
  }

  if (view === "client" && clientId) {
    const client = await getClient(clientId);
    if (!client) return error("Client not found.", 404);
    const db = await getDb();
    await db.run("UPDATE messages SET read_at = ? WHERE client_id = ? AND sender = 'client' AND read_at IS NULL", [
      nowIso(),
      clientId,
    ]);
    const packages = await listPackages(clientId);
    const bookings = withBookingPackageLabels(await listBookings({ clientId }), packages);
    return json({
      client: await summarizeClient(client),
      bookings,
      sessions: withSessionPackageLabels(await listSessions(clientId), bookings, packages),
      packages,
      ledger: await listLedger(clientId),
      messages: await listMessages(clientId),
      services: await listServices(true),
      balanceCents: await balanceFor(clientId),
    });
  }

  if (view === "messages") {
    const clients = await clientSummaries();
    const threads = [];
    for (const client of clients) {
      threads.push({ client, messages: await listMessages(client.id) });
    }
    return json({ clients, threads });
  }

  if (view === "notifications") {
    return json({ notifications: await listNotifications(), settings: await getSettings() });
  }

  if (view === "settings") {
    return json({ settings: await getSettings(), storage: storageStatus(), pinMustChange: mustChange });
  }

  if (view === "slots") {
    const date = new URL(request.url).searchParams.get("date") ?? "";
    const serviceId = new URL(request.url).searchParams.get("serviceId") ?? "";
    const service = (await getService(serviceId)) ?? (await listServices())[0];
    return json({
      slots: service ? await listSlotsForDate(date, service.durationMinutes, { ignoreCutoff: true }) : [],
    });
  }

  return error("Unknown practitioner view.");
}

export async function POST(request: NextRequest) {
  const denied = await guard();
  if (denied) return denied;

  const contentType = request.headers.get("content-type") ?? "";
  if (contentType.includes("multipart/form-data")) {
    const blocked = await requireChangedPin();
    if (blocked) return blocked;
    const form = await request.formData();
    const seal = form.get("seal");
    const photo = form.get("photo");
    const file = seal instanceof File ? seal : photo instanceof File ? photo : null;
    if (!file) return error("Choose a seal or profile photo to upload.");
    if (file.size > 2_000_000) return error("Please choose an image smaller than 2 MB.");
    const bytes = Buffer.from(await file.arrayBuffer());
    const content = file.type || "image/jpeg";
    if (!content.startsWith("image/")) return error("Please upload an image file.");
    const id = await saveUpload(bytes, content);
    const path = `/api/media/${id}`;
    if (seal instanceof File) {
      await updateSettings({ sealPath: path });
      await bumpSync();
      return json({ ok: true, sealPath: (await getSettings()).sealPath });
    }
    await updateSettings({ photoPath: path });
    await bumpSync();
    return json({ ok: true, photoPath: (await getSettings()).photoPath });
  }

  const body = await readJson<Record<string, unknown>>(request);
  const action = String(body.action ?? "");
  if (action !== "saveSettings") {
    const blocked = await requireChangedPin();
    if (blocked) return blocked;
  }
  const db = await getDb();

  try {
    if (action === "saveWeekly") {
      const windows = body.windows as { weekday: number; startTime: string; endTime: string }[];
      await db.run("DELETE FROM weekly_availability");
      for (const window of windows) {
        await db.run("INSERT INTO weekly_availability (id, weekday, start_time, end_time) VALUES (?, ?, ?, ?)", [
          newId(),
          window.weekday,
          window.startTime,
          window.endTime,
        ]);
      }
      await bumpSync();
      return json({ weekly: await listWeekly() });
    }

    if (action === "addOverride") {
      await db.run(
        `INSERT INTO availability_overrides (id, date, kind, start_time, end_time, note)
         VALUES (?, ?, ?, ?, ?, ?)`,
        [newId(), body.date, body.kind, body.startTime || null, body.endTime || null, body.note ?? ""],
      );
      await bumpSync();
      return json({ overrides: await listOverrides() });
    }

    if (action === "deleteOverride") {
      await db.run("DELETE FROM availability_overrides WHERE id = ?", [String(body.id)]);
      await bumpSync();
      return json({ overrides: await listOverrides() });
    }

    if (action === "saveService") {
      const id = String(body.id || newId());
      const existing = await getService(id);
      const sortOrder = existing?.sortOrder ?? (await listServices(true)).length + 1;
      await db.run(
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
        [
          id,
          body.name,
          body.description ?? "",
          body.kind,
          Number(body.durationMinutes),
          Number(body.priceCents),
          Number(body.sessionCount || 1),
          body.compareAtCents == null || body.compareAtCents === "" ? null : Number(body.compareAtCents),
          body.allowPhone ? 1 : 0,
          body.allowInPerson ? 1 : 0,
          body.enabled === false ? 0 : 1,
          sortOrder,
        ],
      );
      await bumpSync();
      return json({ services: await listServices(true) });
    }

    if (action === "reorderServices") {
      const ids = body.ids as string[];
      for (const [index, id] of ids.entries()) {
        await db.run("UPDATE services SET sort_order = ? WHERE id = ?", [index + 1, id]);
      }
      await bumpSync();
      return json({ services: await listServices(true) });
    }

    if (action === "deleteService") {
      await db.run("UPDATE services SET enabled = 0 WHERE id = ?", [String(body.id)]);
      await bumpSync();
      return json({ services: await listServices(true) });
    }

    if (action === "saveClient") {
      const id = String(body.id || newId());
      const existing = await getClient(id);
      if (existing) {
        await db.run(`UPDATE clients SET name = ?, email = ?, phone = ?, start_date = ?, notes = ? WHERE id = ?`, [
          body.name,
          body.email ?? "",
          body.phone ?? "",
          body.startDate,
          body.notes ?? "",
          id,
        ]);
      } else {
        await db.run(
          `INSERT INTO clients (id, name, email, phone, access_code, start_date, notes, is_sample, created_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?)`,
          [
            id,
            body.name,
            body.email ?? "",
            body.phone ?? "",
            String(body.accessCode || Math.floor(1000 + Math.random() * 9000)),
            body.startDate || localDate((await getSettings()).timezone),
            body.notes ?? "",
            nowIso(),
          ],
        );
      }
      await bumpSync();
      const saved = await getClient(id);
      return json({ client: saved ? await summarizeClient(saved) : null });
    }

    if (action === "saveSession") {
      const id = String(body.id || newId());
      const emotions = (body.trappedEmotions as string[]) ?? [];
      const existing = await db.get("SELECT id FROM session_records WHERE id = ?", [id]);
      if (existing) {
        await db.run(
          `UPDATE session_records SET format = ?, trapped_emotions = ?, notes = ?, local_date = ?, updated_at = ? WHERE id = ?`,
          [body.format, JSON.stringify(emotions), body.notes ?? "", body.localDate, nowIso(), id],
        );
        if (body.bookingId) {
          await db.run("UPDATE bookings SET format = ?, notes = ?, updated_at = ? WHERE id = ?", [
            body.format,
            body.notes ?? "",
            nowIso(),
            body.bookingId,
          ]);
        }
      } else {
        await db.run(
          `INSERT INTO session_records (
            id, booking_id, client_id, occurred_at, local_date, format, trapped_emotions, notes, is_sample, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, 0, ?, ?)`,
          [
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
          ],
        );
        if (body.bookingId) {
          await db.run("UPDATE bookings SET status = 'completed', format = ?, notes = ?, updated_at = ? WHERE id = ?", [
            body.format,
            body.notes ?? "",
            nowIso(),
            body.bookingId,
          ]);
        }
      }
      await bumpSync();
      return json({ sessions: await listSessions(String(body.clientId)) });
    }

    if (action === "recordPayment") {
      await db.run(
        `INSERT INTO ledger (id, client_id, kind, amount_cents, description, method, booking_id, package_purchase_id, created_at)
         VALUES (?, ?, 'payment', ?, ?, ?, NULL, NULL, ?)`,
        [newId(), body.clientId, Number(body.amountCents), body.description || "Payment received", body.method ?? "", nowIso()],
      );
      await bumpSync();
      return json({
        balanceCents: await balanceFor(String(body.clientId)),
        ledger: await listLedger(String(body.clientId)),
      });
    }

    if (action === "adjustBalance") {
      await db.run(
        `INSERT INTO ledger (id, client_id, kind, amount_cents, description, method, booking_id, package_purchase_id, created_at)
         VALUES (?, ?, 'adjustment', ?, ?, '', NULL, NULL, ?)`,
        [newId(), body.clientId, Number(body.amountCents), body.description || "Balance adjustment", nowIso()],
      );
      await bumpSync();
      return json({
        balanceCents: await balanceFor(String(body.clientId)),
        ledger: await listLedger(String(body.clientId)),
      });
    }

    if (action === "addCharge") {
      await db.run(
        `INSERT INTO ledger (id, client_id, kind, amount_cents, description, method, booking_id, package_purchase_id, created_at)
         VALUES (?, ?, 'charge', ?, ?, '', NULL, NULL, ?)`,
        [newId(), body.clientId, Number(body.amountCents), body.description || "Session charge", nowIso()],
      );
      await bumpSync();
      return json({
        balanceCents: await balanceFor(String(body.clientId)),
        ledger: await listLedger(String(body.clientId)),
      });
    }

    if (action === "sendMessage") {
      const client = await getClient(String(body.clientId));
      if (!client) return error("Client not found.", 404);
      await db.run(
        `INSERT INTO messages (id, client_id, sender, body, created_at, read_at) VALUES (?, ?, 'practitioner', ?, ?, NULL)`,
        [newId(), client.id, String(body.body ?? "").trim(), nowIso()],
      );
      await bumpSync();
      return json({ messages: await listMessages(client.id) });
    }

    if (action === "markNotificationsRead") {
      await db.run("UPDATE notifications SET read_at = ? WHERE read_at IS NULL", [nowIso()]);
      await bumpSync();
      return json({ notifications: await listNotifications() });
    }

    if (action === "saveSettings") {
      const current = await getSettings();
      const pin = typeof body.pin === "string" ? body.pin.trim() : "";
      const mustChange = await pinMustChange();
      if (mustChange && !pin) {
        return error("Choose a new passcode before saving. Use at least 6 characters.");
      }
      if (pin && isWeakPin(pin)) {
        return error("Choose a passcode with at least 6 characters. Do not reuse the starter passcode.");
      }
      await updateSettings({
        practitionerName: String(body.practitionerName ?? current.practitionerName),
        businessName: String(body.businessName ?? current.businessName),
        tagline: String(body.tagline ?? current.tagline),
        description: String(body.description ?? current.description),
        phone: String(body.phone ?? current.phone),
        email: String(body.email ?? current.email),
        serviceArea: String(body.serviceArea ?? current.serviceArea),
        timezone: String(body.timezone ?? current.timezone),
        paymentOptions: (body.paymentOptions as PaymentOption[]) ?? current.paymentOptions,
        smsWebhookUrl: String(body.smsWebhookUrl ?? current.smsWebhookUrl),
        docketKeySha256: normalizeDocketDigest(body.docketKeySha256 ?? current.docketKeySha256),
        notifyBrowser: Boolean(body.notifyBrowser),
        profilePublished: true,
        pinHash: pin ? hashPin(pin) : undefined,
        pinMustChange: pin ? false : current.pinMustChange,
      });
      await bumpSync();
      return json({ settings: await getSettings(), storage: storageStatus() });
    }

    if (action === "resetSeal") {
      await updateSettings({ sealPath: "/seal/official-seal.png" });
      await bumpSync();
      return json({ settings: await getSettings() });
    }

    if (action === "resetPhoto") {
      await updateSettings({ photoPath: "/profile/madelyn-profile.jpg" });
      await bumpSync();
      return json({ settings: await getSettings() });
    }

    if (action === "clearSampleData") {
      await clearSampleData();
      await bumpSync();
      return json({ ok: true });
    }

    if (action === "restoreSampleData") {
      await seedAll();
      await bumpSync();
      return json({ ok: true });
    }

    if (action === "setReachedOut") {
      const booking = await getBooking(String(body.bookingId));
      if (!booking) return error("Booking not found.", 404);
      const reachedOut = Boolean(body.reachedOut);
      await setBookingReachedOut(booking.id, reachedOut);
      await bumpSync();
      return json({ ok: true, reachedOut });
    }

    if (action === "cancelBooking") {
      const booking = await getBooking(String(body.bookingId));
      if (!booking) return error("Booking not found.", 404);
      if (booking.status === "scheduled" || booking.status === "pending") {
        await db.run("UPDATE bookings SET status = 'cancelled', updated_at = ? WHERE id = ?", [nowIso(), booking.id]);
        await releasePackageSession(booking.packagePurchaseId);
      }
      await bumpSync();
      return json({ ok: true });
    }

    if (action === "markPaid") {
      const confirmed = await confirmBooking(String(body.bookingId));
      return json({ ok: true, ...confirmed });
    }

    if (action === "deleteClient") {
      const clientId = String(body.clientId ?? "");
      if (!clientId) return error("Choose a client to delete.");
      await deleteClient(clientId);
      await bumpSync();
      return json({ ok: true });
    }

    if (action === "adjustPackage") {
      const packageId = String(body.packageId ?? "");
      const sessionsLeft = Number(body.sessionsLeft);
      const pack = await db.get<{ sessions_total: number }>("SELECT sessions_total FROM package_purchases WHERE id = ?", [packageId]);
      if (!pack) return error("Package not found.", 404);
      if (!Number.isInteger(sessionsLeft) || sessionsLeft < 0 || sessionsLeft > Number(pack.sessions_total)) {
        return error(`Sessions left must be a whole number from 0 to ${pack.sessions_total}.`);
      }
      await db.run("UPDATE package_purchases SET sessions_used = ? WHERE id = ?", [
        Number(pack.sessions_total) - sessionsLeft,
        packageId,
      ]);
      await bumpSync();
      return json({ ok: true });
    }

    if (action === "bookForClient") {
      const result = await createBooking({
        serviceId: String(body.serviceId),
        date: String(body.date),
        time: String(body.time),
        format: body.format as SessionFormat,
        name: "",
        email: "",
        phone: "",
        clientId: String(body.clientId),
        buyNewPackage: Boolean(body.buyNewPackage),
        practitionerOverride: true,
      });
      return json({ ok: true, bookingId: result.bookingId });
    }

    if (action === "createTestNotification") {
      await createNotification({
        kind: "message",
        title: "Test notification",
        body: "This is a sample alert so you can confirm notifications are working.",
      });
      await bumpSync();
      return json({ notifications: await listNotifications() });
    }

    return error("Unknown practitioner action.");
  } catch (err) {
    return error(err instanceof Error ? err.message : "Could not save that change.");
  }
}
