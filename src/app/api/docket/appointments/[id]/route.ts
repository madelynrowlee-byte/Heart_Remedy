import { NextRequest } from "next/server";
import { cancelDocketAppointment, docketError, guardDocket, updateDocketAppointment } from "@/lib/docket";
import { json, readJson } from "@/lib/http";

export const runtime = "nodejs";

export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const denied = await guardDocket(request);
  if (denied) return denied;
  try {
    const { id } = await context.params;
    const body = await readJson<Record<string, unknown>>(request);
    return json({ appointment: await updateDocketAppointment(id, body) });
  } catch (err) {
    return docketError(err);
  }
}

export async function DELETE(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const denied = await guardDocket(request);
  if (denied) return denied;
  try {
    const { id } = await context.params;
    return json(await cancelDocketAppointment(id));
  } catch (err) {
    return docketError(err);
  }
}
