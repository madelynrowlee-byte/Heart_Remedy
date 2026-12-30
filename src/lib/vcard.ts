import { Settings } from "./types";
import { toE164 } from "./phone";

export function buildVCard(settings: Settings) {
  const lines = [
    "BEGIN:VCARD",
    "VERSION:3.0",
    `FN:${escapeVCard(settings.practitionerName)}`,
    `N:${escapeVCard(lastName(settings.practitionerName))};${escapeVCard(firstName(settings.practitionerName))};;;`,
    `ORG:${escapeVCard(settings.businessName)}`,
    "TITLE:Emotion Code Practitioner",
  ];
  if (settings.phone) {
    lines.push(`TEL;TYPE=CELL:${toE164(settings.phone) || settings.phone}`);
  }
  if (settings.email) {
    lines.push(`EMAIL;TYPE=INTERNET:${settings.email}`);
  }
  lines.push(`NOTE:Text preferred for questions or problems. ${escapeVCard(settings.serviceArea)}`);
  lines.push("END:VCARD");
  return `${lines.join("\r\n")}\r\n`;
}

function firstName(name: string) {
  return name.trim().split(/\s+/)[0] ?? name;
}

function lastName(name: string) {
  const parts = name.trim().split(/\s+/);
  return parts.length > 1 ? parts.slice(1).join(" ") : "";
}

function escapeVCard(value: string) {
  return value.replace(/\\/g, "\\\\").replace(/\n/g, "\\n").replace(/,/g, "\\,").replace(/;/g, "\\;");
}
