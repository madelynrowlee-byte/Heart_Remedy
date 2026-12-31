"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { PractitionerShell } from "@/components/PractitionerShell";
import { api } from "@/components/api";
import { useLive } from "@/components/useLive";
import { COMMON_EMOTIONS, TRAPPED_EMOTIONS } from "@/lib/emotions";
import { formatMoney } from "@/lib/money";
import { smsHref } from "@/lib/phone";
import { formatDisplayDate, formatDisplayTime } from "@/lib/time";
import { Booking, ClientSummary, LedgerEntry, Message, PackagePurchase, Service, SessionFormat, SessionRecord } from "@/lib/types";

type Detail = {
  client: ClientSummary;
  bookings: Booking[];
  sessions: SessionRecord[];
  packages: PackagePurchase[];
  ledger: LedgerEntry[];
  messages: Message[];
  services: Service[];
  balanceCents: number;
};

function PackageAdjust({
  packageId,
  sessionsLeft,
  sessionsTotal,
  onSaved,
}: {
  packageId: string;
  sessionsLeft: number;
  sessionsTotal: number;
  onSaved: () => void;
}) {
  const [value, setValue] = useState(String(sessionsLeft));
  const [message, setMessage] = useState("");

  useEffect(() => {
    setValue(String(sessionsLeft));
  }, [sessionsLeft]);

  return (
    <div className="mt-2 grid gap-2">
      <label className="field">
        <span>Adjust sessions left</span>
        <input
          className="input"
          type="number"
          min={0}
          max={sessionsTotal}
          value={value}
          onChange={(event) => setValue(event.target.value)}
        />
      </label>
      <button
        className="btn btn-secondary text-sm"
        type="button"
        onClick={async () => {
          try {
            await api("/api/practitioner", {
              method: "POST",
              body: JSON.stringify({ action: "adjustPackage", packageId, sessionsLeft: Number(value) }),
            });
            setMessage("Package sessions updated.");
            onSaved();
          } catch (err) {
            setMessage(err instanceof Error ? err.message : "Could not update package sessions.");
          }
        }}
      >
        Save sessions left
      </button>
      {message ? <p className="text-sm muted">{message}</p> : null}
    </div>
  );
}

export default function ClientDetailPage() {
  const params = useParams<{ id: string }>();
  const router = useRouter();
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleteError, setDeleteError] = useState("");
  const [data, setData] = useState<Detail | null>(null);
  const [confirmText, setConfirmText] = useState<{ clientPhone: string; smsBody: string } | null>(null);
  const [emotions, setEmotions] = useState<string[]>([]);
  const [custom, setCustom] = useState("");
  const [notes, setNotes] = useState("");
  const [format, setFormat] = useState<SessionFormat>("phone");
  const [bookingId, setBookingId] = useState("");
  const [localDate, setLocalDate] = useState("");
  const [payment, setPayment] = useState("85");
  const [method, setMethod] = useState("Venmo");
  const [reply, setReply] = useState("");
  const [adjust, setAdjust] = useState("0");

  const load = useCallback(() => {
    api<Detail>(`/api/practitioner?view=client&clientId=${params.id}`).then((detail) => {
      setData(detail);
      const upcoming = detail.bookings.find((booking) => booking.status === "scheduled" || booking.status === "pending");
      if (upcoming && !bookingId) {
        setBookingId(upcoming.id);
        setLocalDate(upcoming.localDate);
        setFormat(upcoming.format);
      }
    });
  }, [params.id, bookingId]);

  useEffect(() => {
    load();
  }, [load]);
  useLive(load);

  function toggleEmotion(emotion: string) {
    setEmotions((current) => (current.includes(emotion) ? current.filter((item) => item !== emotion) : [...current, emotion]));
  }

  async function saveSession(event: FormEvent) {
    event.preventDefault();
    await api("/api/practitioner", {
      method: "POST",
      body: JSON.stringify({
        action: "saveSession",
        clientId: params.id,
        bookingId: bookingId || null,
        localDate,
        format,
        trappedEmotions: emotions,
        notes,
      }),
    });
    setEmotions([]);
    setNotes("");
    load();
  }

  if (!data) {
    return (
      <PractitionerShell>
        <p className="muted">Opening client...</p>
      </PractitionerShell>
    );
  }

  return (
    <PractitionerShell>
      <h1 className="serif text-4xl">{data.client.name}</h1>
      <p className="mb-4 muted">
        Started {data.client.startDate} · {data.client.phone} · {data.client.email} · Access code {data.client.accessCode}
      </p>
      <div className="mb-5 grid gap-3 md:grid-cols-3">
        <article className="card p-4">
          <div className="label">Sessions</div>
          <div className="serif text-3xl">{data.client.sessionsCompleted}</div>
          <div className="text-sm muted">
            {data.client.phoneSessions} phone · {data.client.inPersonSessions} in person
          </div>
        </article>
        <article className="card p-4">
          <div className="label">Balance</div>
          <div className="serif text-3xl">{data.balanceCents > 0 ? formatMoney(data.balanceCents) : "Up to date"}</div>
        </article>
        <article className="card p-4">
          <div className="label">Package sessions</div>
          {data.packages.length ? (
            <div className="mt-2 grid gap-3">
              {data.packages.map((pack) => {
                const left = Math.max(0, pack.sessionsTotal - pack.sessionsUsed);
                return (
                  <div key={pack.id}>
                    <div className="serif text-3xl">
                      {left} of {pack.sessionsTotal} sessions left
                    </div>
                    <PackageAdjust
                      packageId={pack.id}
                      sessionsLeft={left}
                      sessionsTotal={pack.sessionsTotal}
                      onSaved={load}
                    />
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="serif text-3xl">None</div>
          )}
        </article>
      </div>

      <section className="card mb-5 p-5">
        <h2 className="serif mb-3 text-2xl">Bookings</h2>
        {confirmText ? (
          <div className="mb-3 rounded-2xl bg-[var(--cream)] p-4">
            <p className="mb-3 text-sm">Session confirmed. Text the client from your phone.</p>
            <a className="btn btn-gold text-sm" href={smsHref(confirmText.clientPhone, confirmText.smsBody)}>
              Text client
            </a>
          </div>
        ) : null}
        {data.bookings.map((booking) => (
          <div key={booking.id} className="mb-2 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-white/70 px-3 py-3 text-sm">
            <div>
              {formatDisplayDate(booking.localDate)} · {formatDisplayTime(booking.localTime)} ·{" "}
              {booking.format === "phone" ? "Over the Phone" : "In Person"} ·{" "}
              {booking.status === "pending"
                ? booking.paymentSubmitted
                  ? "Payment submitted – awaiting confirmation"
                  : "Pending payment"
                : booking.status}
              {booking.paymentCode ? ` · #${booking.paymentCode}` : ""}
              {booking.packageLabel ? ` · ${booking.packageLabel}` : ""}
              {booking.paymentSource === "Venmo (auto)" ? " · Paid via Venmo (auto)" : ""}
            </div>
            {booking.status === "pending" ? (
              <div className="flex flex-wrap items-center gap-2">
                <span className="chip chip-gold">
                  {booking.paymentSubmitted ? "Payment submitted – awaiting confirmation" : "Pending payment"}
                </span>
                <button
                  className="btn btn-primary text-sm"
                  type="button"
                  onClick={async () => {
                    const confirmed = await api<{ clientPhone: string; smsBody: string }>("/api/practitioner", {
                      method: "POST",
                      body: JSON.stringify({ action: "markPaid", bookingId: booking.id }),
                    });
                    setConfirmText(confirmed);
                    load();
                  }}
                >
                  Confirm
                </button>
                <button
                  className="btn btn-secondary text-sm"
                  type="button"
                  onClick={async () => {
                    await api("/api/practitioner", { method: "POST", body: JSON.stringify({ action: "cancelBooking", bookingId: booking.id }) });
                    load();
                  }}
                >
                  Decline/Release
                </button>
              </div>
            ) : null}
            {booking.status === "scheduled" ? (
              <div className="flex flex-wrap items-center gap-3">
                <label className="flex items-center gap-2">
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
                <button
                  className="btn btn-secondary text-sm"
                  onClick={async () => {
                    await api("/api/practitioner", { method: "POST", body: JSON.stringify({ action: "cancelBooking", bookingId: booking.id }) });
                    load();
                  }}
                >
                  Cancel
                </button>
              </div>
            ) : null}
          </div>
        ))}
      </section>

      <form className="card mb-5 grid gap-3 p-5" onSubmit={saveSession}>
        <h2 className="serif text-2xl">Session notes & trapped emotions</h2>
        <select className="input" value={bookingId} onChange={(event) => setBookingId(event.target.value)}>
          <option value="">No linked booking</option>
          {data.bookings.map((booking) => (
            <option key={booking.id} value={booking.id}>
              {booking.localDate} {booking.localTime} · {booking.status}
            </option>
          ))}
        </select>
        <input className="input" type="date" value={localDate} onChange={(event) => setLocalDate(event.target.value)} required />
        <div className="flex gap-2">
          <button type="button" className={`btn ${format === "phone" ? "btn-primary" : "btn-secondary"}`} onClick={() => setFormat("phone")}>
            Over the Phone
          </button>
          <button type="button" className={`btn ${format === "in_person" ? "btn-primary" : "btn-secondary"}`} onClick={() => setFormat("in_person")}>
            In Person
          </button>
        </div>
        <div>
          <div className="label mb-2">Common emotions</div>
          <div className="flex flex-wrap gap-2">
            {COMMON_EMOTIONS.map((emotion) => (
              <button
                type="button"
                key={emotion}
                className={`chip ${emotions.includes(emotion) ? "chip-gold" : ""}`}
                onClick={() => toggleEmotion(emotion)}
              >
                {emotion}
              </button>
            ))}
          </div>
        </div>
        <select
          className="input"
          onChange={(event) => {
            if (event.target.value) toggleEmotion(event.target.value);
            event.target.value = "";
          }}
        >
          <option value="">Add from the full Emotion Code list</option>
          {TRAPPED_EMOTIONS.map((emotion) => (
            <option key={emotion} value={emotion}>
              {emotion}
            </option>
          ))}
        </select>
        <div className="flex gap-2">
          <input className="input" placeholder="Custom emotion" value={custom} onChange={(event) => setCustom(event.target.value)} />
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => {
              if (custom.trim()) toggleEmotion(custom.trim());
              setCustom("");
            }}
          >
            Add
          </button>
        </div>
        <p className="text-sm">Released this session: {emotions.length}</p>
        <div className="flex flex-wrap gap-2">
          {emotions.map((emotion) => (
            <span key={emotion} className="chip">
              {emotion}
            </span>
          ))}
        </div>
        <textarea className="input" placeholder="Notes the client can read in their receipt" value={notes} onChange={(event) => setNotes(event.target.value)} />
        <button className="btn btn-primary" type="submit">
          Save session receipt
        </button>
      </form>

      <section className="card mb-5 grid gap-3 p-5">
        <h2 className="serif text-2xl">Past receipts</h2>
        {data.sessions.map((session) => (
          <article key={session.id} className="rounded-2xl bg-white/70 p-4">
            <div className="serif text-xl">{formatDisplayDate(session.localDate)}</div>
            <div className="text-sm muted">
              {session.format === "phone" ? "Over the Phone" : "In Person"} · {session.trappedEmotions.length} released
              {session.packageLabel ? ` · ${session.packageLabel}` : ""}
            </div>
            <div className="my-2 flex flex-wrap gap-2">
              {session.trappedEmotions.map((emotion) => (
                <span key={emotion} className="chip">
                  {emotion}
                </span>
              ))}
            </div>
            <p>{session.notes}</p>
          </article>
        ))}
      </section>

      <section className="card mb-5 grid gap-3 p-5">
        <h2 className="serif text-2xl">Balance & payments</h2>
        <div className="grid gap-2 md:grid-cols-[1fr_1fr_auto]">
          <input className="input" value={payment} onChange={(event) => setPayment(event.target.value)} />
          <input className="input" value={method} onChange={(event) => setMethod(event.target.value)} />
          <button
            className="btn btn-primary"
            onClick={async () => {
              await api("/api/practitioner", {
                method: "POST",
                body: JSON.stringify({
                  action: "recordPayment",
                  clientId: params.id,
                  amountCents: Math.round(Number(payment) * 100),
                  method,
                }),
              });
              load();
            }}
          >
            Record payment
          </button>
        </div>
        <div className="grid gap-2 md:grid-cols-[1fr_auto]">
          <input className="input" value={adjust} onChange={(event) => setAdjust(event.target.value)} placeholder="Adjustment in dollars, negative to credit" />
          <button
            className="btn btn-secondary"
            onClick={async () => {
              await api("/api/practitioner", {
                method: "POST",
                body: JSON.stringify({
                  action: "adjustBalance",
                  clientId: params.id,
                  amountCents: Math.round(Number(adjust) * 100),
                  description: "Balance adjustment",
                }),
              });
              load();
            }}
          >
            Adjust balance
          </button>
        </div>
        {data.ledger.map((entry) => (
          <div key={entry.id} className="flex justify-between text-sm">
            <span>
              {entry.description} · {entry.kind}
            </span>
            <span>{formatMoney(entry.amountCents)}</span>
          </div>
        ))}
      </section>

      <section className="card grid gap-3 p-5">
        <h2 className="serif text-2xl">Messages</h2>
        {data.messages.map((message) => (
          <div key={message.id} className={`rounded-2xl px-3 py-2 ${message.sender === "client" ? "bg-[var(--blush)]" : "bg-white"}`}>
            <div className="text-xs muted">{message.sender}</div>
            {message.body}
          </div>
        ))}
        <div className="flex gap-2">
          <input className="input" value={reply} onChange={(event) => setReply(event.target.value)} placeholder="Reply to this client" />
          <button
            className="btn btn-primary"
            onClick={async () => {
              await api("/api/practitioner", {
                method: "POST",
                body: JSON.stringify({ action: "sendMessage", clientId: params.id, body: reply }),
              });
              setReply("");
              load();
            }}
          >
            Send
          </button>
        </div>
      </section>

      <section className="card mt-5 grid gap-3 p-5">
        <h2 className="serif text-2xl">Delete client</h2>
        {confirmDelete ? (
          <div className="rounded-2xl bg-[var(--cream)] p-4">
            <p>
              Delete {data.client.name} and all their bookings, notes, and balance? This can&apos;t be undone.
            </p>
            <div className="mt-3 flex flex-wrap gap-2">
              <button
                className="btn btn-primary text-sm"
                type="button"
                onClick={async () => {
                  try {
                    await api("/api/practitioner", {
                      method: "POST",
                      body: JSON.stringify({ action: "deleteClient", clientId: data.client.id }),
                    });
                    router.push("/practitioner/clients");
                  } catch (err) {
                    setDeleteError(err instanceof Error ? err.message : "Could not delete that client.");
                  }
                }}
              >
                Delete client
              </button>
              <button className="btn btn-secondary text-sm" type="button" onClick={() => setConfirmDelete(false)}>
                Cancel
              </button>
            </div>
            {deleteError ? <p className="text-sm text-[var(--rose-deep)]">{deleteError}</p> : null}
          </div>
        ) : (
          <button className="btn btn-secondary w-fit" type="button" onClick={() => setConfirmDelete(true)}>
            Delete client
          </button>
        )}
      </section>
    </PractitionerShell>
  );
}
