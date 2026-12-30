import { getSyncRevision } from "@/lib/db";
import { json } from "@/lib/http";

export const runtime = "nodejs";

export async function GET() {
  return json({ revision: await getSyncRevision(), now: new Date().toISOString() });
}
