import { getClientId, isPractitioner } from "@/lib/auth";
import { buildIcs, googleCalendarUrl, outlookCalendarUrl } from "@/lib/ics";
import { error, json } from "@/lib/http";
import { getBooking, getClient, getService, getSettings, publicProfile } from "@/lib/store";

export const runtime = "nodejs";

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const booking = await getBooking(id);
  if (!booking) return error("Session not found.", 404);
  if (booking.status === "pending") {
    return error("This time is held until Madelyn confirms the Venmo payment.", 409);
  }

  const practitioner = await isPractitioner();
  const clientId = await getClientId();
  if (!practitioner && clientId !== booking.clientId) {
    return error("Please sign in to add this session to your calendar.", 401);
  }

  const settings = await getSettings();
  const profile = await publicProfile();
  const publicSettings = { ...settings, phone: profile.phone, email: profile.email };
  const client = await getClient(booking.clientId);
  const service = await getService(booking.serviceId);
  const url = new URL(request.url);
  if (url.searchParams.get("links") === "1") {
    return json({
      google: googleCalendarUrl(booking, publicSettings, service?.name ?? "Emotion Code session"),
      outlook: outlookCalendarUrl(booking, publicSettings, service?.name ?? "Emotion Code session"),
      ics: `/api/calendar/${booking.id}`,
    });
  }

  const ics = buildIcs({
    booking,
    settings: publicSettings,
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
