import { createHmac, timingSafeEqual } from "crypto";
import { cookies } from "next/headers";
import bcrypt from "bcryptjs";
import { getAuthSecret, getDb } from "./db";

const PRACTITIONER_COOKIE = "hr_practitioner";
const CLIENT_COOKIE = "hr_client";

export async function getSecret() {
  return getAuthSecret();
}

async function sign(value: string) {
  return createHmac("sha256", await getSecret()).update(value).digest("hex");
}

async function encodeToken(payload: string) {
  return `${payload}.${await sign(payload)}`;
}

async function decodeToken(token: string | undefined) {
  if (!token) return null;
  const index = token.lastIndexOf(".");
  if (index < 0) return null;
  const payload = token.slice(0, index);
  const signature = token.slice(index + 1);
  const expected = await sign(payload);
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

export function isWeakPin(pin: string) {
  const value = pin.trim();
  return value.length < 6 || value === DEFAULT_PIN || /^(\d)\1+$/.test(value);
}

export async function setPractitionerSession() {
  const store = await cookies();
  store.set(PRACTITIONER_COOKIE, await encodeToken("practitioner"), {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
}

export async function setClientSession(clientId: string) {
  const store = await cookies();
  store.set(CLIENT_COOKIE, await encodeToken(clientId), {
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
  return (await decodeToken(store.get(PRACTITIONER_COOKIE)?.value)) === "practitioner";
}

export async function getClientId() {
  const store = await cookies();
  return decodeToken(store.get(CLIENT_COOKIE)?.value);
}

export async function getPinHash() {
  const db = await getDb();
  const row = await db.get<{ pin_hash: string }>("SELECT pin_hash FROM settings WHERE id = 1");
  return row?.pin_hash ?? "";
}

export async function pinMustChange() {
  const db = await getDb();
  const row = await db.get<{ pin_hash: string; pin_must_change: number | string }>(
    "SELECT pin_hash, pin_must_change FROM settings WHERE id = 1",
  );
  if (!row) return true;
  if (Number(row.pin_must_change) === 1) return true;
  return verifyPin(DEFAULT_PIN, row.pin_hash);
}

export const DEFAULT_PIN = "2468";
