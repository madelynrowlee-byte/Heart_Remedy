"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { PractitionerShell } from "@/components/PractitionerShell";
import { api } from "@/components/api";
import { useLive } from "@/components/useLive";
import { formatMoney } from "@/lib/money";
import { smsHref } from "@/lib/phone";
import { formatDisplayTime } from "@/lib/time";
import { Booking, ClientSummary, NotificationItem } from "@/lib/types";

type ConfirmText = {
  bookingId: string;
  clientPhone: string;
  smsBody: string;
};

type Dashboard = {
  cutoff: { message: string; active: boolean };
  clients: ClientSummary[];
  todayBookings: Booking[];
  upcoming: Booking[];
  pendingPayments: Booking[];
  notifications: NotificationItem[];
};

export default function PractitionerDashboardPage() {
  const [data, setData] = useState<Dashboard | null>(null);
  const [confirmText, setConfirmText] = useState<ConfirmText | null>(null);

  const load = useCallback(() => {
    api<Dashboard>("/api/practitioner?view=dashboard").then(setData).catch(() => undefined);
  }, []);

  useEffect(() => {
    load();
  }, [load]);
  useLive(load);

  const owed = data?.clients.filter((client) => client.balanceCents > 0) ?? [];

  return (
    <PractitionerShell>
      <div className="mb-4 rounded-2xl bg-[var(--cream)] p-4 text-sm">{data?.cutoff.message}</div>
      <div className="mb-5 grid gap-3 md:grid-cols-3">
        <article className="card p-4">
          <div className="label">Clients</div>
          <div className="serif text-4xl">{data?.clients.length ?? 0}</div>
        </article>
        <article className="card p-4">
          <div className="label">Today</div>
          <div className="serif text-4xl">{data?.todayBookings.length ?? 0}</div>
        </article>
        <article className="card p-4">
          <div className="label">Open balances</div>
          <div className="serif text-4xl">{owed.length}</div>
        </article>
      </div>

      <section className="card mb-5 p-5">
        <h2 className="serif mb-3 text-2xl">Pending payments</h2>
        <div className="grid gap-2">
          {(data?.pendingPayments ?? []).map((booking) => {
            const client = data?.clients.find((item) => item.id === booking.clientId);
            return (
              <div key={booking.id} className="rounded-2xl bg-white/70 px-3 py-3">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <Link href={`/practitioner/clients/${booking.clientId}`} className="no-underline">
                      {client?.name ?? "Client"}
                    </Link>
                    <div className="text-sm muted">
                      {booking.localDate} · {formatDisplayTime(booking.localTime)} ·{" "}
                      {booking.format === "phone" ? "Phone" : "In person"}
                      {booking.paymentCode ? ` · #${booking.paymentCode}` : ""}
                    </div>
                  </div>
                  <span className="chip chip-gold">
                    {booking.paymentSubmitted ? "Payment submitted – awaiting confirmation" : "Pending payment"}
                  </span>
                </div>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    className="btn btn-primary text-sm"
                    type="button"
                    onClick={async () => {
                      const confirmed = await api<{ clientPhone: string; smsBody: string }>("/api/practitioner", {
                        method: "POST",
                        body: JSON.stringify({ action: "markPaid", bookingId: booking.id }),
                      });
                      setConfirmText({
                        bookingId: booking.id,
                        clientPhone: confirmed.clientPhone,
                        smsBody: confirmed.smsBody,
                      });
                      load();
                    }}
                  >
                    Confirm
                  </button>
                  <button
                    className="btn btn-secondary text-sm"
                    type="button"
                    onClick={async () => {
                      await api("/api/practitioner", {
                        method: "POST",
                        body: JSON.stringify({ action: "cancelBooking", bookingId: booking.id }),
                      });
                      load();
                    }}
                  >
                    Decline/Release
                  </button>
                </div>
              </div>
            );
          })}
          {!data?.pendingPayments.length ? <p className="muted">No bookings are waiting for payment.</p> : null}
        </div>
        {confirmText ? (
          <div className="mt-4 rounded-2xl bg-[var(--cream)] p-4">
            <p className="mb-3 text-sm">Session confirmed. Text the client from your phone.</p>
            <a className="btn btn-gold text-sm" href={smsHref(confirmText.clientPhone, confirmText.smsBody)}>
              Text client
            </a>
          </div>
        ) : null}
      </section>

      <section className="card mb-5 p-5">
        <div className="mb-3 flex items-center justify-between">
          <h2 className="serif text-2xl">Upcoming sessions</h2>
          <Link href="/practitioner/availability" className="text-sm muted">
            Edit availability
          </Link>
        </div>
        <div className="grid gap-2">
          {(data?.upcoming ?? []).map((booking) => {
            const client = data?.clients.find((item) => item.id === booking.clientId);
            return (
              <div key={booking.id} className="rounded-2xl bg-white/70 px-3 py-3">
                <Link href={`/practitioner/clients/${booking.clientId}`} className="flex items-center justify-between no-underline">
                  <div>
                    <div>{client?.name ?? "Client"}</div>
                    <div className="text-sm muted">
                      {booking.localDate} · {formatDisplayTime(booking.localTime)} · {booking.format === "phone" ? "Phone" : "In person"}
                      {booking.packageLabel ? ` · ${booking.packageLabel}` : ""}
                      {booking.paymentSource === "Venmo (auto)" ? " · Paid via Venmo (auto)" : ""}
                    </div>
                  </div>
                  <span className={`chip ${booking.status === "pending" ? "chip-gold" : ""}`}>
                    {booking.status === "pending"
                      ? booking.paymentSubmitted
                        ? "Awaiting confirmation"
                        : "Held"
                      : "Open"}
                  </span>
                </Link>
                <label className="mt-2 flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    checked={Boolean(booking.reachedOut)}
                    onChange={async (event) => {
                      await api("/api/practitioner", {
                        method: "POST",
                        body: JSON.stringify({ action: "setReachedOut", bookingId: booking.id, reachedOut: event.target.checked }),
                      });
                      load();
                    }}
                  />
                  Reached out to Madelyn to confirm
                </label>
              </div>
            );
          })}
        </div>
      </section>

      <section className="card p-5">
        <h2 className="serif mb-3 text-2xl">Recent alerts</h2>
        <div className="grid gap-2">
          {(data?.notifications ?? []).map((item) => (
            <div key={item.id} className="rounded-2xl bg-white/70 px-3 py-3">
              <div>{item.title}</div>
              <div className="text-sm muted">{item.body}</div>
            </div>
          ))}
        </div>
        {owed[0] ? (
          <p className="mt-4 text-sm muted">
            {owed[0].name} currently owes {formatMoney(owed[0].balanceCents)}.
          </p>
        ) : null}
      </section>
    </PractitionerShell>
  );
}
