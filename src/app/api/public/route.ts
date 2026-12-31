import { NextRequest } from "next/server";
import { cutoffStatus, listOpenDates, listSlotsForDate } from "@/lib/availability";
import { createBooking, createOrReuseClientAccount, currentClientBooking, markPaymentSubmitted } from "@/lib/booking";
import { setClientSession, getClientId } from "@/lib/auth";
import { error, json, readJson } from "@/lib/http";
import { getDb } from "@/lib/db";
import { findClientByContact, getClient, getService, listPackages, listServices, publicProfile } from "@/lib/store";
import { makePaymentCode } from "@/lib/booking";
import { packageRemainingLines } from "@/lib/packages";
import { SessionFormat } from "@/lib/types";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const view = searchParams.get("view") ?? "home";

  if (view === "home") {
    return json({
      profile: await publicProfile(),
      services: await listServices(),
      cutoff: await cutoffStatus(),
    });
  }

  if (view === "paymentCode") {
    const db = await getDb();
    for (let attempt = 0; attempt < 8; attempt += 1) {
      const code = makePaymentCode();
      const existing = await db.get<{ id: string }>("SELECT id FROM bookings WHERE payment_code = ?", [code]);
      if (!existing) return json({ code });
    }
    return error("Could not create a payment code.");
  }

  if (view === "packageBalance") {
    const email = searchParams.get("email") ?? "";
    const phone = searchParams.get("phone") ?? "";
    const signedInId = await getClientId();
    const client = signedInId
      ? await getClient(signedInId)
      : email.trim() || phone.trim()
        ? await findClientByContact(email, phone)
        : null;
    const packages = client ? await listPackages(client.id) : [];
    return json({ packageLines: packageRemainingLines(packages), packages });
  }

  if (view === "bookingState") {
    const signedInId = await getClientId();
    const client = signedInId ? await getClient(signedInId) : null;
    if (!client) return json({ client: null, booking: null, packages: [] });
    const packages = await listPackages(client.id);
    const current = await currentClientBooking(client);
    return json({
      client: { id: client.id, name: client.name, phone: client.phone },
      packages,
      packageLines: packageRemainingLines(packages),
      booking: current
        ? {
            id: current.booking.id,
            status: current.booking.status,
            paymentSubmitted: current.booking.paymentSubmitted,
            paymentCode: current.booking.paymentCode,
            format: current.booking.format,
            localDate: current.booking.localDate,
            localTime: current.booking.localTime,
            startsAt: current.booking.startsAt,
            serviceId: current.booking.serviceId,
            serviceName: current.serviceName,
            amountDueCents: current.amountDueCents,
            coveredByPackage: current.coveredByPackage,
          }
        : null,
    });
  }

  if (view === "availability") {
    const serviceId = searchParams.get("serviceId") ?? "";
    const service = (await getService(serviceId)) ?? (await listServices())[0];
    if (!service) return error("No services are available yet.");
    const date = searchParams.get("date");
    if (date) {
      return json({
        date,
        slots: await listSlotsForDate(date, service.durationMinutes),
        cutoff: await cutoffStatus(),
      });
    }
    return json({
      dates: await listOpenDates(service.durationMinutes),
      cutoff: await cutoffStatus(),
      durationMinutes: service.durationMinutes,
    });
  }

  return error("Unknown public view.");
}

export async function POST(request: NextRequest) {
  try {
    const body = await readJson<{
      action?: string;
      serviceId?: string;
      date?: string;
      time?: string;
      format?: SessionFormat;
      name?: string;
      phone?: string;
      buyNewPackage?: boolean;
      bookingId?: string;
    }>(request);

    if (body.action === "createAccount") {
      const result = await createOrReuseClientAccount(String(body.name ?? ""), String(body.phone ?? ""));
      await setClientSession(result.client.id);
      return json({
        ok: true,
        created: result.created,
        client: { id: result.client.id, name: result.client.name, phone: result.client.phone },
      });
    }

    if (body.action === "paymentSubmitted") {
      const clientId = await getClientId();
      if (!clientId) return error("Please set up an account first.", 401);
      const booking = await markPaymentSubmitted(String(body.bookingId ?? ""), clientId);
      return json({ ok: true, bookingId: booking.id, paymentSubmitted: true });
    }

    const signedInId = await getClientId();
    if (!signedInId) return error("Please set up an account first.", 401);
    const client = await getClient(signedInId);
    if (!client) return error("Please set up an account first.", 401);

    const result = await createBooking({
      serviceId: String(body.serviceId ?? ""),
      date: String(body.date ?? ""),
      time: String(body.time ?? ""),
      format: body.format as SessionFormat,
      name: client.name,
      email: "",
      phone: client.phone,
      clientId: client.id,
      buyNewPackage: Boolean(body.buyNewPackage),
      requirePayment: true,
    });
    return json({
      ok: true,
      bookingId: result.bookingId,
      clientName: result.client.name,
      createdClient: result.createdClient,
      usedExistingPackage: result.usedExistingPackage,
      boughtPackage: result.boughtPackage,
      chargeCents: result.chargeCents,
      pending: result.pending,
      paymentSubmitted: result.paymentSubmitted,
      coveredByPackage: result.coveredByPackage,
      paymentCode: result.paymentCode,
    });
  } catch (err) {
    return error(err instanceof Error ? err.message : "Could not book that session.");
  }
}
