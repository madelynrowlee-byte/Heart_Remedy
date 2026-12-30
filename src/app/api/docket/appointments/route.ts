import { NextRequest } from "next/server";
import { createDocketAppointment, docketError, guardDocket, listDocketAppointments } from "@/lib/docket";
import { json, readJson } from "@/lib/http";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const denied = await guardDocket(request);
  if (denied) return denied;
  try {
    const params = new URL(request.url).searchParams;
    return json(
      await listDocketAppointments({
        from: params.get("from"),
        to: params.get("to"),
        updatedSince: params.get("updatedSince"),
      }),
    );
  } catch (err) {
    return docketError(err);
  }
}

export async function POST(request: NextRequest) {
  const denied = await guardDocket(request);
  if (denied) return denied;
  try {
    const body = await readJson<Record<string, unknown>>(request);
    return json({ appointment: await createDocketAppointment(body) }, 201);
  } catch (err) {
    return docketError(err);
  }
}
