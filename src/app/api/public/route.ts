import { NextRequest } from "next/server";
import { cutoffStatus, listOpenDates, listSlotsForDate } from "@/lib/availability";
import { createBooking } from "@/lib/booking";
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
      serviceId: string;
      date: string;
      time: string;
      format: SessionFormat;
      name: string;
      email: string;
      phone: string;
      buyNewPackage?: boolean;
      paymentCode?: string;
    }>(request);
    const signedInId = await getClientId();
    const result = await createBooking({
      ...body,
      clientId: signedInId ?? undefined,
      buyNewPackage: Boolean(body.buyNewPackage),
      requirePayment: true,
      paymentCode: body.paymentCode,
    });
    await setClientSession(result.client.id);
    return json({
      ok: true,
      bookingId: result.bookingId,
      accessCode: result.client.accessCode,
      clientName: result.client.name,
      createdClient: result.createdClient,
      usedExistingPackage: result.usedExistingPackage,
      boughtPackage: result.boughtPackage,
      chargeCents: result.chargeCents,
      pending: result.pending,
      paymentCode: result.paymentCode,
    });
  } catch (err) {
    return error(err instanceof Error ? err.message : "Could not book that session.");
  }
}
