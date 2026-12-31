import { NextRequest } from "next/server";
import { readJson } from "@/lib/http";
import { guardVenmoMatch, matchVenmoPayment } from "@/lib/venmoMatch";
import { json } from "@/lib/http";

export const runtime = "nodejs";

export async function POST(request: NextRequest) {
  const denied = guardVenmoMatch(request);
  if (denied) return denied;
  const body = await readJson<{
    code?: string;
    amount?: number;
    payerName?: string;
    note?: string;
    venmoTransactionId?: string;
    paidAt?: string;
  }>(request);
  const result = await matchVenmoPayment(body);
  return json(result.body, result.http);
}
