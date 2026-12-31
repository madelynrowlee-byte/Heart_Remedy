import { getSettings, listBookings, listOverrides, listWeekly } from "./store";
import {
  addDays,
  formatDisplayTime,
  formatTime,
  getZonedParts,
  isCutoffActive,
  isDateBookableForClients,
  localDate,
  parseTime,
  weekdayOf,
  zonedLocalToUtc,
} from "./time";
import { Slot } from "./types";

type Window = { startTime: string; endTime: string };

export async function cutoffStatus(now = new Date()) {
  const settings = await getSettings();
  const active = isCutoffActive(settings.timezone, settings.cutoffHour, settings.cutoffMinute, now);
  const today = localDate(settings.timezone, now);
  return {
    timezone: settings.timezone,
    cutoffHour: settings.cutoffHour,
    cutoffMinute: settings.cutoffMinute,
    active,
    today,
    tomorrow: addDays(today, 1),
    message: active
      ? `It is after 9:00 PM ${settings.timezone === "America/Denver" ? "Mountain Time" : settings.timezone}. Tomorrow is closed for new client bookings.`
      : `Next-day booking stays open until 9:00 PM. After 9:00 PM, tomorrow becomes unavailable for clients.`,
  };
}

async function windowsForDate(date: string): Promise<Window[]> {
  const overrides = (await listOverrides()).filter((item) => item.date === date);
  if (overrides.some((item) => item.kind === "blocked" && !item.startTime && !item.endTime)) {
    return [];
  }
  const openOverrides = overrides.filter((item) => item.kind === "open" && item.startTime && item.endTime);
  if (openOverrides.length) {
    return openOverrides.map((item) => ({ startTime: item.startTime!, endTime: item.endTime! }));
  }
  const weekday = weekdayOf(date);
  let windows = (await listWeekly())
    .filter((item) => item.weekday === weekday)
    .map((item) => ({ startTime: item.startTime, endTime: item.endTime }));

  const blocked = overrides.filter((item) => item.kind === "blocked" && item.startTime && item.endTime);
  if (blocked.length) {
    windows = subtractBlocked(windows, blocked.map((item) => ({ startTime: item.startTime!, endTime: item.endTime! })));
  }
  return windows;
}

function subtractBlocked(windows: Window[], blocked: Window[]) {
  let result = windows;
  for (const block of blocked) {
    const next: Window[] = [];
    for (const window of result) {
      const start = parseTime(window.startTime);
      const end = parseTime(window.endTime);
      const blockStart = parseTime(block.startTime);
      const blockEnd = parseTime(block.endTime);
      if (blockEnd <= start || blockStart >= end) {
        next.push(window);
        continue;
      }
      if (blockStart > start) next.push({ startTime: formatTime(start), endTime: formatTime(blockStart) });
      if (blockEnd < end) next.push({ startTime: formatTime(blockEnd), endTime: formatTime(end) });
    }
    result = next;
  }
  return result;
}

export async function listSlotsForDate(
  date: string,
  durationMinutes: number,
  options?: { ignoreCutoff?: boolean; now?: Date },
) {
  const settings = await getSettings();
  const now = options?.now ?? new Date();
  if (!options?.ignoreCutoff && !isDateBookableForClients(date, settings.timezone, settings.cutoffHour, settings.cutoffMinute, now)) {
    return [] as Slot[];
  }
  if (date < localDate(settings.timezone, now) && !options?.ignoreCutoff) return [] as Slot[];

  const windows = await windowsForDate(date);
  const bookings = (await listBookings()).filter(
    (booking) => booking.localDate === date && (booking.status === "scheduled" || booking.status === "pending"),
  );
  const slots: Slot[] = [];
  const nowParts = getZonedParts(now, settings.timezone);

  for (const window of windows) {
    let cursor = parseTime(window.startTime);
    const end = parseTime(window.endTime);
    while (cursor + durationMinutes <= end) {
      const time = formatTime(cursor);
      const startsAt = zonedLocalToUtc(date, time, settings.timezone);
      const endsAt = new Date(startsAt.getTime() + durationMinutes * 60 * 1000);
      const overlaps = bookings.some((booking) => {
        const bookedStart = new Date(booking.startsAt).getTime();
        const bookedEnd = new Date(booking.endsAt).getTime();
        return startsAt.getTime() < bookedEnd && endsAt.getTime() > bookedStart;
      });
      const inPast = date === nowParts.date && nowParts.hour * 60 + nowParts.minute >= cursor;
      if (!overlaps && !inPast) {
        slots.push({
          date,
          time,
          startsAt: startsAt.toISOString(),
          endsAt: endsAt.toISOString(),
          label: formatDisplayTime(time),
        });
      }
      cursor += durationMinutes;
    }
  }
  return slots;
}

export async function listOpenDates(durationMinutes: number, days = 28) {
  const settings = await getSettings();
  const today = localDate(settings.timezone);
  const dates: { date: string; slotCount: number; lockedByCutoff: boolean }[] = [];
  for (let i = 0; i < days; i += 1) {
    const date = addDays(today, i);
    const lockedByCutoff = !isDateBookableForClients(
      date,
      settings.timezone,
      settings.cutoffHour,
      settings.cutoffMinute,
    );
    const slotCount = lockedByCutoff ? 0 : (await listSlotsForDate(date, durationMinutes)).length;
    dates.push({ date, slotCount, lockedByCutoff });
  }
  return dates;
}

export async function assertSlotAvailable(date: string, time: string, durationMinutes: number, ignoreCutoff = false) {
  const slots = await listSlotsForDate(date, durationMinutes, { ignoreCutoff });
  const slot = slots.find((item) => item.time === time);
  if (!slot) {
    throw new Error("That time is no longer available.");
  }
  return slot;
}
