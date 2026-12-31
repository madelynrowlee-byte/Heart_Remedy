export type SessionFormat = "phone" | "in_person";
export type ServiceKind = "individual" | "package";
export type BookingStatus = "pending" | "scheduled" | "completed" | "cancelled";
export type OverrideKind = "blocked" | "open";
export type LedgerKind = "charge" | "payment" | "adjustment";
export type MessageSender = "client" | "practitioner";

export type PaymentOption = {
  id: string;
  label: string;
  handle: string;
  url: string;
  instructions: string;
};

export type Settings = {
  practitionerName: string;
  businessName: string;
  tagline: string;
  description: string;
  phone: string;
  email: string;
  serviceArea: string;
  timezone: string;
  sealPath: string;
  photoPath: string;
  docketKeySha256: string;
  paymentOptions: PaymentOption[];
  smsWebhookUrl: string;
  notifyBrowser: boolean;
  sampleData: boolean;
  cutoffHour: number;
  cutoffMinute: number;
  pinMustChange: boolean;
  profilePublished: boolean;
};

export type Service = {
  id: string;
  name: string;
  description: string;
  kind: ServiceKind;
  durationMinutes: number;
  priceCents: number;
  sessionCount: number;
  compareAtCents: number | null;
  allowPhone: boolean;
  allowInPerson: boolean;
  enabled: boolean;
  sortOrder: number;
};

export type WeeklyWindow = {
  id: string;
  weekday: number;
  startTime: string;
  endTime: string;
};

export type AvailabilityOverride = {
  id: string;
  date: string;
  kind: OverrideKind;
  startTime: string | null;
  endTime: string | null;
  note: string;
};

export type Client = {
  id: string;
  name: string;
  email: string;
  phone: string;
  accessCode: string;
  startDate: string;
  notes: string;
  isSample: boolean;
  createdAt: string;
};

export type Booking = {
  id: string;
  clientId: string;
  serviceId: string;
  packagePurchaseId: string | null;
  startsAt: string;
  endsAt: string;
  localDate: string;
  localTime: string;
  format: SessionFormat;
  status: BookingStatus;
  reminderOffsets: number[];
  reachedOut: boolean;
  isSample: boolean;
  createdAt: string;
  updatedAt: string;
  notes: string;
  paymentCode: string;
  paymentSource: string;
  venmoTransactionId: string;
  paidAt: string;
  paymentSubmitted: boolean;
  packageLabel?: string | null;
};

export type PackagePurchase = {
  id: string;
  clientId: string;
  serviceId: string;
  sessionsTotal: number;
  sessionsUsed: number;
  priceCents: number;
  createdAt: string;
};

export type SessionRecord = {
  id: string;
  bookingId: string | null;
  clientId: string;
  occurredAt: string;
  localDate: string;
  format: SessionFormat;
  trappedEmotions: string[];
  notes: string;
  isSample: boolean;
  createdAt: string;
  updatedAt: string;
  packageLabel?: string | null;
};

export type LedgerEntry = {
  id: string;
  clientId: string;
  kind: LedgerKind;
  amountCents: number;
  description: string;
  method: string;
  bookingId: string | null;
  packagePurchaseId: string | null;
  createdAt: string;
};

export type Message = {
  id: string;
  clientId: string;
  sender: MessageSender;
  body: string;
  createdAt: string;
  readAt: string | null;
};

export type NotificationItem = {
  id: string;
  kind: string;
  title: string;
  body: string;
  clientId: string | null;
  createdAt: string;
  readAt: string | null;
};

export type Slot = {
  date: string;
  time: string;
  startsAt: string;
  endsAt: string;
  label: string;
};

export type ClientSummary = Client & {
  balanceCents: number;
  sessionsCompleted: number;
  phoneSessions: number;
  inPersonSessions: number;
  upcomingCount: number;
  unreadCount: number;
  packageCredits: number;
  packageLines: string[];
};
