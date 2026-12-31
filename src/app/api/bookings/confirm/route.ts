import { NextRequest } from "next/server";
import { confirmBookingByCode } from "@/lib/booking";
import { guardBookingConfirm } from "@/lib/confirmAuth";
import { error, json, readJson } from "@/lib/http";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const denied = await guardBookingConfirm(request);
  if (denied) return denied;
  try {
    const body = await readJson<{ code?: string }>(request);
    return json(await confirmBookingByCode(String(body.code ?? "")));
  } catch (err) {
    const message = err instanceof Error ? err.message : "Could not confirm that booking.";
    return error(message, message === "Booking not found." ? 404 : 400);
  }
}
