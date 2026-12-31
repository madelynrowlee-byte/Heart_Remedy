import { NextRequest } from "next/server";
import { confirmBooking } from "@/lib/booking";
import { guardBookingConfirm } from "@/lib/confirmAuth";
import { error, json } from "@/lib/http";

export const runtime = "nodejs";

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const denied = await guardBookingConfirm(request);
  if (denied) return denied;
  try {
    const { id } = await context.params;
    return json(await confirmBooking(id));
  } catch (err) {
    const message = err instanceof Error ? err.message : "Could not confirm that booking.";
    return error(message, message === "Booking not found." ? 404 : 400);
  }
}
