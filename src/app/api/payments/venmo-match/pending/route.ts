import { NextRequest } from "next/server";
import { json } from "@/lib/http";
import { guardVenmoMatch, listPendingVenmoMatches } from "@/lib/venmoMatch";

export const runtime = "nodejs";

export async function GET(request: NextRequest) {
  const denied = guardVenmoMatch(request);
  if (denied) return denied;
  return json({ pending: await listPendingVenmoMatches() });
}
