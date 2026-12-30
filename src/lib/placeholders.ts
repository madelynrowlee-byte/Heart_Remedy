import { PaymentOption } from "./types";

const SEED_PAYMENT_HANDLES = new Set([
  "@madelynrowley",
  "$madelynrowley",
  "paypal.me/madelynrowley",
  "card payment link",
  "madelyn@heartremedy.example",
]);

export function isPlaceholderPhone(phone: string) {
  const digits = phone.replace(/\D/g, "");
  if (!digits) return true;
  return digits.includes("55501") || /555-01\d{2}/.test(phone);
}

export function isPlaceholderEmail(email: string) {
  const value = email.trim().toLowerCase();
  if (!value) return true;
  return (
    value.endsWith(".example") ||
    value.endsWith("@example.com") ||
    value.includes("heartremedy.example")
  );
}

export function isPlaceholderPayment(option: PaymentOption) {
  const handle = option.handle.trim().toLowerCase();
  const instructions = option.instructions.trim().toLowerCase();
  const url = option.url.trim().toLowerCase();
  if (!handle) return true;
  if (SEED_PAYMENT_HANDLES.has(handle)) return true;
  if (handle.includes("heartremedy.example") || handle.includes("example.com") || handle.endsWith(".example")) {
    return true;
  }
  if (instructions.includes("heartremedy.example") || instructions.includes("example.com")) return true;
  if (url.includes("heartremedy.example")) return true;
  return false;
}

export function publicPhone(phone: string, published: boolean) {
  if (!published || isPlaceholderPhone(phone)) return "";
  return phone;
}

export function publicEmail(email: string, published: boolean) {
  if (!published || isPlaceholderEmail(email)) return "";
  return email;
}

export const DEFAULT_VENMO: PaymentOption = {
  id: "venmo",
  label: "Venmo",
  handle: "@Madelyn-Rowley-1",
  url: "https://venmo.com/u/Madelyn-Rowley-1",
  instructions: "Send payment with Venmo.",
};

function venmoProfileUrl(handle: string) {
  const username = handle.trim().replace(/^@/, "");
  return username ? `https://venmo.com/u/${username}` : DEFAULT_VENMO.url;
}

export function withDefaultPaymentOptions(options: PaymentOption[]) {
  const next = options.map((option) => ({ ...option }));
  const index = next.findIndex((option) => option.id === "venmo");
  const current = index >= 0 ? next[index] : null;
  if (!current || isPlaceholderPayment(current)) {
    if (index >= 0) next[index] = { ...DEFAULT_VENMO };
    else next.unshift({ ...DEFAULT_VENMO });
    return next;
  }
  if (!current.url.trim()) {
    next[index] = { ...current, url: venmoProfileUrl(current.handle) };
  }
  return next;
}

export function publicPaymentOptions(options: PaymentOption[], published: boolean) {
  return withDefaultPaymentOptions(options).filter((option) => {
    if (isPlaceholderPayment(option)) return false;
    if (option.id === "venmo") return true;
    return published;
  });
}
