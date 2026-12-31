import {
  AvailabilityOverride,
  Booking,
  Client,
  LedgerEntry,
  Message,
  NotificationItem,
  PackagePurchase,
  PaymentOption,
  Service,
  SessionRecord,
  Settings,
  WeeklyWindow,
} from "./types";

type Row = Record<string, unknown>;

export function mapSettings(row: Row): Settings {
  return {
    practitionerName: String(row.practitioner_name),
    businessName: String(row.business_name),
    tagline: String(row.tagline),
    description: String(row.description),
    phone: String(row.phone),
    email: String(row.email),
    serviceArea: String(row.service_area),
    timezone: String(row.timezone),
    sealPath: String(row.seal_path),
    photoPath: String(row.photo_path || "/profile/madelyn-profile.jpg"),
    docketKeySha256: String(row.docket_key_sha256 ?? ""),
    paymentOptions: JSON.parse(String(row.payment_options)) as PaymentOption[],
    smsWebhookUrl: String(row.sms_webhook_url ?? ""),
    notifyBrowser: Boolean(row.notify_browser),
    sampleData: Boolean(row.sample_data),
    cutoffHour: Number(row.cutoff_hour),
    cutoffMinute: Number(row.cutoff_minute),
    pinMustChange: Boolean(Number(row.pin_must_change ?? 1)),
    profilePublished: Boolean(Number(row.profile_published ?? 0)),
  };
}

export function mapService(row: Row): Service {
  return {
    id: String(row.id),
    name: String(row.name),
    description: String(row.description),
    kind: row.kind as Service["kind"],
    durationMinutes: Number(row.duration_minutes),
    priceCents: Number(row.price_cents),
    sessionCount: Number(row.session_count),
    compareAtCents: row.compare_at_cents == null ? null : Number(row.compare_at_cents),
    allowPhone: Boolean(row.allow_phone),
    allowInPerson: Boolean(row.allow_in_person),
    enabled: Boolean(row.enabled),
    sortOrder: Number(row.sort_order),
  };
}

export function mapWeekly(row: Row): WeeklyWindow {
  return {
    id: String(row.id),
    weekday: Number(row.weekday),
    startTime: String(row.start_time),
    endTime: String(row.end_time),
  };
}

export function mapOverride(row: Row): AvailabilityOverride {
  return {
    id: String(row.id),
    date: String(row.date),
    kind: row.kind as AvailabilityOverride["kind"],
    startTime: row.start_time == null ? null : String(row.start_time),
    endTime: row.end_time == null ? null : String(row.end_time),
    note: String(row.note ?? ""),
  };
}

export function mapClient(row: Row): Client {
  return {
    id: String(row.id),
    name: String(row.name),
    email: String(row.email ?? ""),
    phone: String(row.phone ?? ""),
    accessCode: String(row.access_code),
    startDate: String(row.start_date),
    notes: String(row.notes ?? ""),
    isSample: Boolean(row.is_sample),
    createdAt: String(row.created_at),
  };
}

export function mapBooking(row: Row): Booking {
  return {
    id: String(row.id),
    clientId: String(row.client_id),
    serviceId: String(row.service_id),
    packagePurchaseId: row.package_purchase_id == null ? null : String(row.package_purchase_id),
    startsAt: String(row.starts_at),
    endsAt: String(row.ends_at),
    localDate: String(row.local_date),
    localTime: String(row.local_time),
    format: row.format as Booking["format"],
    status: row.status as Booking["status"],
    reminderOffsets: JSON.parse(String(row.reminder_offsets || "[1440,60,15]")) as number[],
    reachedOut: Boolean(Number(row.reached_out ?? 0)),
    isSample: Boolean(row.is_sample),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at || row.created_at),
    notes: String(row.notes ?? ""),
    paymentCode: String(row.payment_code ?? ""),
    paymentSource: String(row.payment_source ?? ""),
    venmoTransactionId: String(row.venmo_transaction_id ?? ""),
    paidAt: String(row.paid_at ?? ""),
    paymentSubmitted: Boolean(Number(row.payment_submitted ?? 0)),
  };
}

export function mapPackage(row: Row): PackagePurchase {
  return {
    id: String(row.id),
    clientId: String(row.client_id),
    serviceId: String(row.service_id),
    sessionsTotal: Number(row.sessions_total),
    sessionsUsed: Number(row.sessions_used),
    priceCents: Number(row.price_cents),
    createdAt: String(row.created_at),
  };
}

export function mapSession(row: Row): SessionRecord {
  return {
    id: String(row.id),
    bookingId: row.booking_id == null ? null : String(row.booking_id),
    clientId: String(row.client_id),
    occurredAt: String(row.occurred_at),
    localDate: String(row.local_date),
    format: row.format as SessionRecord["format"],
    trappedEmotions: JSON.parse(String(row.trapped_emotions || "[]")) as string[],
    notes: String(row.notes ?? ""),
    isSample: Boolean(row.is_sample),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function mapLedger(row: Row): LedgerEntry {
  return {
    id: String(row.id),
    clientId: String(row.client_id),
    kind: row.kind as LedgerEntry["kind"],
    amountCents: Number(row.amount_cents),
    description: String(row.description),
    method: String(row.method ?? ""),
    bookingId: row.booking_id == null ? null : String(row.booking_id),
    packagePurchaseId: row.package_purchase_id == null ? null : String(row.package_purchase_id),
    createdAt: String(row.created_at),
  };
}

export function mapMessage(row: Row): Message {
  return {
    id: String(row.id),
    clientId: String(row.client_id),
    sender: row.sender as Message["sender"],
    body: String(row.body),
    createdAt: String(row.created_at),
    readAt: row.read_at == null ? null : String(row.read_at),
  };
}

export function mapNotification(row: Row): NotificationItem {
  return {
    id: String(row.id),
    kind: String(row.kind),
    title: String(row.title),
    body: String(row.body),
    clientId: row.client_id == null ? null : String(row.client_id),
    createdAt: String(row.created_at),
    readAt: row.read_at == null ? null : String(row.read_at),
  };
}
