import { Booking, Settings } from "./types";
import { formatDisplayDate, formatDisplayTime } from "./time";

function stamp(date: Date) {
  return date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}Z$/, "Z");
}

function fold(line: string) {
  return line;
}

export function buildIcs(options: {
  booking: Booking;
  settings: Settings;
  clientName: string;
  serviceName: string;
}) {
  const { booking, settings, clientName, serviceName } = options;
  const start = new Date(booking.startsAt);
  const end = new Date(booking.endsAt);
  const formatLabel = booking.format === "phone" ? "Over the Phone" : "In Person";
  const description = [
    `${serviceName} with ${settings.practitionerName}`,
    `Format: ${formatLabel}`,
    `When: ${formatDisplayDate(booking.localDate)} at ${formatDisplayTime(booking.localTime)} (${settings.timezone})`,
    booking.format === "in_person"
      ? "In-person details can be confirmed by texting Madelyn."
      : "Madelyn will call or text you at the scheduled time.",
    settings.phone ? `Questions: text ${settings.phone}` : "Questions: contact Madelyn through Heart Remedy.",
  ].join("\\n");

  const alarms = booking.reminderOffsets
    .slice()
    .sort((a, b) => b - a)
    .map((minutes) => {
      const label =
        minutes >= 1440
          ? `${Math.round(minutes / 1440)} day reminder`
          : minutes >= 60
            ? `${Math.round(minutes / 60)} hour reminder`
            : `${minutes} minute reminder`;
      return [
        "BEGIN:VALARM",
        "ACTION:DISPLAY",
        `DESCRIPTION:${label}: Heart Remedy session`,
        `TRIGGER:-PT${minutes}M`,
        "END:VALARM",
      ].join("\r\n");
    });

  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Heart Remedy//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${booking.id}@heartremedy`,
    `DTSTAMP:${stamp(new Date())}`,
    `DTSTART:${stamp(start)}`,
    `DTEND:${stamp(end)}`,
    fold(`SUMMARY:Heart Remedy · ${serviceName}`),
    fold(`DESCRIPTION:${description}`),
    fold(`LOCATION:${booking.format === "phone" ? "Phone session" : settings.serviceArea}`),
    `ORGANIZER;CN=${settings.practitionerName}:MAILTO:${settings.email}`,
    `ATTENDEE;CN=${clientName}:MAILTO:client@heartremedy.local`,
    ...alarms,
    "END:VEVENT",
    "END:VCALENDAR",
  ];

  return `${lines.join("\r\n")}\r\n`;
}

export function googleCalendarUrl(booking: Booking, settings: Settings, serviceName: string) {
  const start = stamp(new Date(booking.startsAt));
  const end = stamp(new Date(booking.endsAt));
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: `Heart Remedy · ${serviceName}`,
    dates: `${start}/${end}`,
    details: settings.phone
      ? `Emotion Code session with ${settings.practitionerName}. Text ${settings.phone} with questions.`
      : `Emotion Code session with ${settings.practitionerName}.`,
    location: booking.format === "phone" ? "Phone session" : settings.serviceArea,
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}

export function outlookCalendarUrl(booking: Booking, settings: Settings, serviceName: string) {
  const params = new URLSearchParams({
    path: "/calendar/action/compose",
    rru: "addevent",
    subject: `Heart Remedy · ${serviceName}`,
    startdt: new Date(booking.startsAt).toISOString(),
    enddt: new Date(booking.endsAt).toISOString(),
    body: settings.phone
      ? `Emotion Code session with ${settings.practitionerName}. Text ${settings.phone} with questions.`
      : `Emotion Code session with ${settings.practitionerName}.`,
    location: booking.format === "phone" ? "Phone session" : settings.serviceArea,
  });
  return `https://outlook.live.com/calendar/0/deeplink/compose?${params.toString()}`;
}
