import { Booking, PackagePurchase, Service, SessionRecord } from "./types";

export const PACKAGE_SESSION_MINUTES = 30;

export function sessionsLeft(pack: Pick<PackagePurchase, "sessionsTotal" | "sessionsUsed">) {
  return Math.max(0, pack.sessionsTotal - pack.sessionsUsed);
}

export function packageCoversService(service: Pick<Service, "kind" | "durationMinutes">) {
  return service.kind === "individual" && service.durationMinutes === PACKAGE_SESSION_MINUTES;
}

export function activePackages(packages: PackagePurchase[]) {
  return packages
    .filter((pack) => sessionsLeft(pack) > 0)
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
}

export function nextOpenPackage(packages: PackagePurchase[]) {
  return activePackages(packages)[0] ?? null;
}

export function packageRemainingLines(packages: PackagePurchase[]) {
  return activePackages(packages).map((pack) => `${sessionsLeft(pack)} of ${pack.sessionsTotal} package sessions left`);
}

export function packageUseNotice(packages: PackagePurchase[]) {
  const pack = nextOpenPackage(packages);
  if (!pack) return "";
  return `This uses 1 package session. ${sessionsLeft(pack)} of ${pack.sessionsTotal} package sessions left. No charge.`;
}

export function packageLabels(bookings: Booking[], packages: PackagePurchase[]) {
  const labels = new Map<string, string>();
  for (const pack of packages) {
    const related = bookings
      .filter((booking) => booking.packagePurchaseId === pack.id && booking.status !== "cancelled")
      .sort((a, b) => a.startsAt.localeCompare(b.startsAt) || a.createdAt.localeCompare(b.createdAt));
    related.forEach((booking, index) => {
      labels.set(booking.id, `Package session ${index + 1} of ${pack.sessionsTotal}`);
    });
  }
  return labels;
}

export function withBookingPackageLabels(bookings: Booking[], packages: PackagePurchase[]) {
  const labels = packageLabels(bookings, packages);
  return bookings.map((booking) => ({ ...booking, packageLabel: labels.get(booking.id) ?? null }));
}

export function withSessionPackageLabels(sessions: SessionRecord[], bookings: Booking[], packages: PackagePurchase[]) {
  const labels = packageLabels(bookings, packages);
  return sessions.map((session) => ({
    ...session,
    packageLabel: session.bookingId ? (labels.get(session.bookingId) ?? null) : null,
  }));
}
