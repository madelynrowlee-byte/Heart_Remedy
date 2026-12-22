import { createHmac, randomBytes, timingSafeEqual } from "crypto";
import fs from "fs";
import path from "path";
import { cookies } from "next/headers";
import bcrypt from "bcryptjs";
import { getDb } from "./db";

const PRACTITIONER_COOKIE = "hr_practitioner";
const CLIENT_COOKIE = "hr_client";

function secretPath() {
  return path.join(process.cwd(), "data", "secret");
}

export function getSecret() {
  const file = secretPath();
  fs.mkdirSync(path.dirname(file), { recursive: true });
  if (!fs.existsSync(file)) {
    fs.writeFileSync(file, randomBytes(32).toString("hex"), { mode: 0o600 });
  }
  return fs.readFileSync(file, "utf8").trim();
}

function sign(value: string) {
  return createHmac("sha256", getSecret()).update(value).digest("hex");
}

function encodeToken(payload: string) {
  return `${payload}.${sign(payload)}`;
}

function decodeToken(token: string | undefined) {
  if (!token) return null;
  const index = token.lastIndexOf(".");
  if (index < 0) return null;
  const payload = token.slice(0, index);
  const signature = token.slice(index + 1);
  const expected = sign(payload);
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  return payload;
}

export function hashPin(pin: string) {
  return bcrypt.hashSync(pin, 10);
}

export function verifyPin(pin: string, hash: string) {
  return bcrypt.compareSync(pin, hash);
}

export async function setPractitionerSession() {
  const store = await cookies();
  store.set(PRACTITIONER_COOKIE, encodeToken("practitioner"), {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
}

export async function setClientSession(clientId: string) {
  const store = await cookies();
  store.set(CLIENT_COOKIE, encodeToken(clientId), {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 90,
  });
}

export async function clearSessions() {
  const store = await cookies();
  store.delete(PRACTITIONER_COOKIE);
  store.delete(CLIENT_COOKIE);
}

export async function clearClientSession() {
  const store = await cookies();
  store.delete(CLIENT_COOKIE);
}

export async function clearPractitionerSession() {
  const store = await cookies();
  store.delete(PRACTITIONER_COOKIE);
}

export async function isPractitioner() {
  const store = await cookies();
  return decodeToken(store.get(PRACTITIONER_COOKIE)?.value) === "practitioner";
}

export async function getClientId() {
  const store = await cookies();
  return decodeToken(store.get(CLIENT_COOKIE)?.value);
}

export function getPinHash() {
  const row = getDb().prepare("SELECT pin_hash FROM settings WHERE id = 1").get() as
    | { pin_hash: string }
    | undefined;
  return row?.pin_hash ?? "";
}

export const DEFAULT_PIN = "2468";
