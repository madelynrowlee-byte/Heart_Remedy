import { NextRequest } from "next/server";
import { cutoffStatus, listOpenDates, listSlotsForDate } from "@/lib/availability";
import { createBooking } from "@/lib/booking";
import { setClientSession, getClientId } from "@/lib/auth";
import { error, json, readJson } from "@/lib/http";
import { getService, listServices, publicProfile } from "@/lib/store";
import { SessionFormat } from "@/lib/types";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const { searchParams } = new URL(request.url);
  const view = searchParams.get("view") ?? "home";

  if (view === "home") {
    return json({
      profile: publicProfile(),
      services: listServices(),
      cutoff: cutoffStatus(),
    });
  }

  if (view === "availability") {
    const serviceId = searchParams.get("serviceId") ?? "";
    const service = getService(serviceId) ?? listServices()[0];
    if (!service) return error("No services are available yet.");
    const date = searchParams.get("date");
    if (date) {
      return json({
        date,
        slots: listSlotsForDate(date, service.durationMinutes),
        cutoff: cutoffStatus(),
      });
    }
    return json({
      dates: listOpenDates(service.durationMinutes),
      cutoff: cutoffStatus(),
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
      usePackageCredit?: boolean;
    }>(request);
    const signedInId = await getClientId();
    const result = createBooking({
      ...body,
      clientId: signedInId ?? undefined,
    });
    await setClientSession(result.client.id);
    return json({
      ok: true,
      bookingId: result.bookingId,
      accessCode: result.client.accessCode,
      clientName: result.client.name,
      createdClient: result.createdClient,
    });
  } catch (err) {
    return error(err instanceof Error ? err.message : "Could not book that session.");
  }
}
