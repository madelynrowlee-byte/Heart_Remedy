"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ClientShell } from "@/components/ClientShell";
import { ReminderWatcher } from "@/components/ReminderWatcher";
import { api } from "@/components/api";
import { useLive } from "@/components/useLive";
import { smsHref } from "@/lib/phone";
import { formatDisplayDate, formatDisplayTime } from "@/lib/time";
import { packageRemainingLines } from "@/lib/packages";
import { Booking, PackagePurchase, SessionRecord } from "@/lib/types";

type ClientData = {
  client: { name: string };
  profile: { phone: string };
  bookings: Booking[];
  sessions: SessionRecord[];
  packages: PackagePurchase[];
};

const reminderChoices = [
  { minutes: 1440, label: "24 hours before" },
  { minutes: 60, label: "1 hour before" },
  { minutes: 15, label: "15 minutes before" },
];

export default function HistoryPage() {
  const [data, setData] = useState<ClientData | null>(null);
  const [error, setError] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);

  const load = useCallback(() => {
    api<ClientData>("/api/client")
      .then(setData)
      .catch((err) => setError(err instanceof Error ? err.message : "Please sign in."));
  }, []);

  useEffect(() => {
    load();
  }, [load]);
  useLive(load);

  async function saveReachedOut(bookingId: string, reachedOut: boolean) {
    await api("/api/client", {
      method: "POST",
      body: JSON.stringify({ action: "saveReachedOut", bookingId, reachedOut }),
    });
    load();
  }

  if (error) {
    return (
      <ClientShell>
        <section className="card p-6">
          <h1 className="serif text-4xl">Session history</h1>
          <p className="my-3 muted">{error}</p>
          <Link href="/signin" className="btn btn-primary">
            Client sign in
          </Link>
        </section>
      </ClientShell>
    );
  }

  const upcoming = data?.bookings.filter((booking) => booking.status === "scheduled" || booking.status === "pending") ?? [];
  const past = data?.sessions ?? [];
  const phone = data?.profile.phone ?? "";

  return (
    <ClientShell>
      {data ? <ReminderWatcher bookings={data.bookings} /> : null}
      <h1 className="serif mb-2 text-4xl">Your sessions</h1>
      <p className="mb-5 muted">Your upcoming and past sessions with Madelyn.</p>
      {packageRemainingLines(data?.packages ?? []).length ? (
        <div className="card mb-5 p-4 text-sm leading-6">
          {packageRemainingLines(data?.packages ?? []).map((line) => (
            <p key={line}>{line}</p>
          ))}
        </div>
      ) : null}

      <section className="mb-6 grid gap-3">
        <h2 className="serif text-2xl">Upcoming</h2>
        {upcoming.map((booking) => (
          <article key={booking.id} className="card p-5">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="serif text-2xl">{formatDisplayDate(booking.localDate)}</div>
                <div className="muted">
                  {formatDisplayTime(booking.localTime)} · {booking.format === "phone" ? "Over the Phone" : "In Person"}
                </div>
                {booking.packageLabel ? <div className="mt-1 text-sm">{booking.packageLabel}</div> : null}
                {booking.paymentSource === "Venmo (auto)" ? <div className="mt-1 text-sm">Paid via Venmo (auto)</div> : null}
              </div>
              <span className={`chip ${booking.status === "pending" ? "chip-gold" : "chip-sage"}`}>
                {booking.status === "pending"
                  ? booking.paymentSubmitted
                    ? "Payment submitted – awaiting confirmation"
                    : "Pending payment"
                  : "Scheduled"}
              </span>
            </div>
            {booking.status === "pending" ? (
              <p className="mb-3 text-sm">
                {booking.paymentSubmitted
                  ? "Your payment is being processed. You'll receive a text confirmation once your session time and payment have been approved by Madelyn."
                  : "Your time is held. Madelyn will confirm once your Venmo payment comes through."}
              </p>
            ) : null}
            {phone ? (
              <a
                className="btn btn-secondary mt-3 text-sm"
                href={smsHref(
                  phone,
                  `Hi Madelyn, I am reaching out to confirm my session on ${formatDisplayDate(booking.localDate)} at ${formatDisplayTime(booking.localTime)}.`,
                )}
                onClick={() => {
                  void saveReachedOut(booking.id, true);
                }}
              >
                Text Madelyn
              </a>
            ) : null}
            <label className="mt-4 flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={Boolean(booking.reachedOut)}
                onChange={(event) => {
                  void saveReachedOut(booking.id, event.target.checked);
                }}
              />
              Reached out to Madelyn to confirm
            </label>
            <div className="mt-4">
              <div className="label mb-2">Remind me</div>
              <div className="flex flex-wrap gap-3">
                {reminderChoices.map((choice) => (
                  <label key={choice.minutes} className="flex items-center gap-2 text-sm">
                    <input
                      type="checkbox"
                      checked={booking.reminderOffsets.includes(choice.minutes)}
                      onChange={async (event) => {
                        const offsets = event.target.checked
                          ? [...booking.reminderOffsets, choice.minutes]
                          : booking.reminderOffsets.filter((item) => item !== choice.minutes);
                        await api("/api/client", {
                          method: "POST",
                          body: JSON.stringify({ action: "saveReminders", bookingId: booking.id, offsets }),
                        });
                        load();
                      }}
                    />
                    {choice.label}
                  </label>
                ))}
              </div>
              <button
                className="btn btn-secondary mt-3 text-sm"
                onClick={async () => {
                  if ("Notification" in window) await Notification.requestPermission();
                }}
              >
                Allow appointment reminders
              </button>
            </div>
          </article>
        ))}
        {!upcoming.length ? <p className="muted">No upcoming sessions yet.</p> : null}
      </section>

      <section className="grid gap-3">
        <h2 className="serif text-2xl">Past sessions</h2>
        {past.map((session) => (
          <article key={session.id} className="card p-5">
            <button className="flex w-full items-center justify-between text-left" onClick={() => setOpenId(openId === session.id ? null : session.id)}>
              <div>
                <div className="serif text-2xl">{formatDisplayDate(session.localDate)}</div>
                <div className="muted">
                  {session.format === "phone" ? "Over the Phone" : "In Person"} · {session.trappedEmotions.length} trapped emotion
                  {session.trappedEmotions.length === 1 ? "" : "s"} released
                </div>
                {session.packageLabel ? <div className="mt-1 text-sm">{session.packageLabel}</div> : null}
              </div>
              <span className="chip">{openId === session.id ? "Hide" : "Details"}</span>
            </button>
            {openId === session.id ? (
              <div className="mt-4 rounded-2xl bg-[var(--cream)] p-4">
                <div className="mb-2 flex flex-wrap gap-2">
                  {session.trappedEmotions.map((emotion) => (
                    <span key={emotion} className="chip">
                      {emotion}
                    </span>
                  ))}
                </div>
                <p className="leading-7">{session.notes || "Madelyn will add notes after the session."}</p>
              </div>
            ) : null}
          </article>
        ))}
      </section>
    </ClientShell>
  );
}
