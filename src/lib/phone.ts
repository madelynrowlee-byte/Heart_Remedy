export function digitsOnly(value: string) {
  return value.replace(/\D/g, "");
}

export function toE164(phone: string) {
  const digits = digitsOnly(phone);
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length === 11 && digits.startsWith("1")) return `+${digits}`;
  if (phone.trim().startsWith("+") && digits.length >= 10) return `+${digits}`;
  return digits ? `+${digits}` : "";
}

export function smsHref(phone: string, body?: string) {
  const target = toE164(phone) || phone;
  const query = body ? `?&body=${encodeURIComponent(body)}` : "";
  return `sms:${target}${query}`;
}

export function telHref(phone: string) {
  return `tel:${toE164(phone) || phone}`;
}

export function phonesMatch(a: string, b: string) {
  const left = digitsOnly(a);
  const right = digitsOnly(b);
  if (!left || !right) return false;
  return left === right || left.endsWith(right) || right.endsWith(left);
}

export function isValidClientPhone(phone: string) {
  const digits = digitsOnly(phone);
  return digits.length === 10 || (digits.length === 11 && digits.startsWith("1"));
}

export function normalizePhone(phone: string) {
  const digits = digitsOnly(phone);
  const local = digits.length === 11 && digits.startsWith("1") ? digits.slice(1) : digits;
  if (local.length === 10) {
    return `(${local.slice(0, 3)}) ${local.slice(3, 6)}-${local.slice(6)}`;
  }
  return phone.trim();
}
