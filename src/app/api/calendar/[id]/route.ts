import { getClientId, isPractitioner } from "@/lib/auth";
import { buildIcs, googleCalendarUrl, outlookCalendarUrl } from "@/lib/ics";
import { error, json } from "@/lib/http";
import { getBooking, getClient, getService, getSettings } from "@/lib/store";

export const runtime = "nodejs";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const booking = getBooking(id);
  if (!booking) return error("Session not found.", 404);

  const practitioner = await isPractitioner();
  const clientId = await getClientId();
  if (!practitioner && clientId !== booking.clientId) {
    return error("Please sign in to add this session to your calendar.", 401);
  }

  const settings = getSettings();
  const client = getClient(booking.clientId);
  const service = getService(booking.serviceId);
  const url = new URL(request.url);
  if (url.searchParams.get("links") === "1") {
    return json({
      google: googleCalendarUrl(booking, settings, service?.name ?? "Emotion Code session"),
      outlook: outlookCalendarUrl(booking, settings, service?.name ?? "Emotion Code session"),
      ics: `/api/calendar/${booking.id}`,
    });
  }

  const ics = buildIcs({
    booking,
    settings,
    clientName: client?.name ?? "Client",
    serviceName: service?.name ?? "Emotion Code session",
  });
  return new Response(ics, {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": `attachment; filename="heart-remedy-${booking.localDate}.ics"`,
    },
  });
}
