import { NextRequest } from "next/server";
import {
  clearClientSession,
  clearPractitionerSession,
  getClientId,
  getPinHash,
  isPractitioner,
  pinMustChange,
  setClientSession,
  setPractitionerSession,
  verifyPin,
} from "@/lib/auth";
import { error, json, readJson } from "@/lib/http";
import { findClientForLogin, getClient, listPackages, publicProfile } from "@/lib/store";
import { packageRemainingLines } from "@/lib/packages";

export const runtime = "nodejs";

export async function GET() {
  const practitioner = await isPractitioner();
  const clientId = await getClientId();
  const client = clientId ? await getClient(clientId) : null;
  return json({
    practitioner,
    pinMustChange: practitioner ? await pinMustChange() : false,
    client: client ? { id: client.id, name: client.name, email: client.email, phone: client.phone } : null,
    packages: client ? await listPackages(client.id) : [],
    packageLines: client ? packageRemainingLines(await listPackages(client.id)) : [],
    profile: await publicProfile(),
  });
}

export async function POST(request: NextRequest) {
  const body = await readJson<{
    role?: string;
    pin?: string;
    identifier?: string;
    accessCode?: string;
    action?: string;
  }>(request);

  if (body.action === "logout") {
    if (body.role === "practitioner") await clearPractitionerSession();
    else if (body.role === "client") await clearClientSession();
    else {
      await clearPractitionerSession();
      await clearClientSession();
    }
    return json({ ok: true });
  }

  if (body.role === "practitioner") {
    if (!body.pin || !verifyPin(body.pin, await getPinHash())) {
      return error("That passcode did not match.", 401);
    }
    await setPractitionerSession();
    return json({ ok: true, pinMustChange: await pinMustChange() });
  }

  if (body.role === "client") {
    if (!body.identifier || !body.accessCode) {
      return error("Enter your email or phone and access code.");
    }
    const client = await findClientForLogin(body.identifier, body.accessCode);
    if (!client) return error("We could not find that client sign-in.", 401);
    await setClientSession(client.id);
    return json({
      ok: true,
      client: { id: client.id, name: client.name, accessCode: client.accessCode },
    });
  }

  return error("Unknown sign-in request.");
}
