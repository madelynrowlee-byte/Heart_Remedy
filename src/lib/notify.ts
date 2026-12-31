import { createHmac } from "crypto";
import { createNotification, getService } from "./store";
import { formatStartsAtLocal } from "./time";
import { Booking, Client, Service } from "./types";

export type NotifyEvent = "client.account_created" | "booking.slot_saved" | "booking.payment_submitted";

export type NotifyPayload = {
  event: NotifyEvent;
  clientName: string;
  clientPhone: string;
  bookingId?: string;
  code?: string;
  service?: string;
  format?: string;
  startsAt?: string;
  startsAtLocal?: string;
  amountDue?: number;
};

const WEBHOOK_TIMEOUT_MS = 2500;

function webhookConfig() {
  const url = String(process.env.NOTIFY_WEBHOOK_URL ?? "").trim();
  const secret = String(process.env.NOTIFY_WEBHOOK_SIGNING_SECRET ?? "").trim();
  if (!url || !secret) return null;
  return { url, secret };
}

export function signNotifyBody(secret: string, rawBody: string, timestamp = Math.floor(Date.now() / 1000)) {
  const signature = createHmac("sha256", secret).update(`${timestamp}.${rawBody}`).digest("hex");
  return { timestamp, header: `t=${timestamp},v1=${signature}` };
}

export function sendNotifyWebhook(payload: NotifyPayload) {
  const config = webhookConfig();
  if (!config) return;
  const rawBody = JSON.stringify(payload);
  const signed = signNotifyBody(config.secret, rawBody);
  void fetch(config.url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-Heart-Remedy-Signature": signed.header,
    },
    body: rawBody,
    signal: AbortSignal.timeout(WEBHOOK_TIMEOUT_MS),
  }).catch(() => {
    // Outbound alerts must never block the client.
  });
}

function bookingFields(booking: Booking, service: Service | null, amountDueCents: number) {
  return {
    bookingId: booking.id,
    code: booking.paymentCode || undefined,
    service: service?.name,
    format: booking.format,
    startsAt: booking.startsAt,
    startsAtLocal: formatStartsAtLocal(booking.startsAt),
    amountDue: amountDueCents / 100,
  };
}

export async function notifyAccountCreated(client: Client) {
  await createNotification({
    kind: "client.account_created",
    title: `${client.name} created an account`,
    body: `${client.phone} is saved for session calls and texts.`,
    clientId: client.id,
  });
  sendNotifyWebhook({
    event: "client.account_created",
    clientName: client.name,
    clientPhone: client.phone,
  });
}

export async function notifySlotSaved(client: Client, booking: Booking, amountDueCents: number) {
  const service = await getService(booking.serviceId);
  await createNotification({
    kind: "booking.slot_saved",
    title: `${client.name} saved a session spot`,
    body: `${service?.name ?? "Session"} on ${booking.localDate} at ${booking.localTime} is held.`,
    clientId: client.id,
  });
  sendNotifyWebhook({
    event: "booking.slot_saved",
    clientName: client.name,
    clientPhone: client.phone,
    ...bookingFields(booking, service, amountDueCents),
  });
}

export async function notifyPaymentSubmitted(
  client: Client,
  booking: Booking,
  amountDueCents: number,
  coveredByPackage = false,
) {
  const service = await getService(booking.serviceId);
  await createNotification({
    kind: "booking.payment_submitted",
    title: coveredByPackage
      ? `${client.name} booked a package session`
      : `${client.name} submitted payment`,
    body: coveredByPackage
      ? `${service?.name ?? "Session"} on ${booking.localDate} at ${booking.localTime} is covered by a package. Amount due $0.`
      : `${service?.name ?? "Session"} on ${booking.localDate} at ${booking.localTime} is awaiting confirmation.${
          booking.paymentCode ? ` Code ${booking.paymentCode}.` : ""
        }`,
    clientId: client.id,
  });
  sendNotifyWebhook({
    event: "booking.payment_submitted",
    clientName: client.name,
    clientPhone: client.phone,
    ...bookingFields(booking, service, amountDueCents),
  });
}
