import { NextRequest } from "next/server";
import { isPractitioner } from "./auth";
import { error } from "./http";
import { venmoMatchAuthorized } from "./venmoMatch";

export async function guardBookingConfirm(request: NextRequest) {
  if (await isPractitioner()) return null;
  if (venmoMatchAuthorized(request)) return null;
  return error("Please sign in as the practitioner.", 401);
}
