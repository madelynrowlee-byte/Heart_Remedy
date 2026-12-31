"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ClientShell } from "@/components/ClientShell";
import { CalendarActions } from "@/components/CalendarActions";
import { api } from "@/components/api";
import { formatMoney } from "@/lib/money";
import { smsHref } from "@/lib/phone";
import { formatDisplayDate, formatDisplayTime, formatShortDate } from "@/lib/time";
import { nextOpenPackage, packageCoversService, packageRemainingLines, packageUseNotice } from "@/lib/packages";
import { venmoAppPayUrl, venmoPayUrl } from "@/lib/placeholders";
import { PackagePurchase, PaymentOption, Service, SessionFormat, Slot } from "@/lib/types";

type HomeData = {
  profile: { phone: string; practitionerName: string; paymentOptions?: PaymentOption[] };
  services: Service[];
  cutoff: { message: string; active: boolean };
};

function amountDue(service: Service | null, packages: PackagePurchase[], buyNewPackage: boolean) {
  if (!service) return 0;
  const credit = nextOpenPackage(packages);
  const usesExisting =
    Boolean(credit) &&
    !buyNewPackage &&
    (packageCoversService(service) || (service.kind === "package" && service.durationMinutes === 30));
  return usesExisting ? 0 : service.priceCents;
}

function paymentNote(service: Service, clientName: string, date: string, time: string, code: string) {
  const [, month, day] = date.split("-").map(Number);
  const monthName = new Intl.DateTimeFormat("en-US", { month: "short", timeZone: "UTC" }).format(
    new Date(Date.UTC(2026, month - 1, day)),
  );
  const label = service.kind === "package" ? `${service.sessionCount} Sessions package` : service.name;
  const when = service.kind === "package" ? "" : ` - ${monthName} ${day}, ${formatDisplayTime(time)}`;
  const note = `Heart Remedy - ${label} - ${clientName.trim()}${when} #${code}`;
  return note.slice(0, 280);
}

type DateInfo = { date: string; slotCount: number; lockedByCutoff: boolean };

export default function BookPage() {
  const [home, setHome] = useState<HomeData | null>(null);
  const [serviceId, setServiceId] = useState("");
  const [format, setFormat] = useState<SessionFormat | "">("");
  const [dates, setDates] = useState<DateInfo[]>([]);
  const [date, setDate] = useState("");
  const [slots, setSlots] = useState<Slot[]>([]);
  const [time, setTime] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [buyNewPackage, setBuyNewPackage] = useState(false);
  const [packages, setPackages] = useState<PackagePurchase[]>([]);
  const [signedIn, setSignedIn] = useState(false);
  const [error, setError] = useState("");
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [paymentCode, setPaymentCode] = useState("");
  const [result, setResult] = useState<{
    bookingId: string;
    accessCode: string;
    clientName: string;
    usedExistingPackage?: boolean;
    boughtPackage?: boolean;
    pending?: boolean;
  } | null>(null);

  const service = useMemo(() => home?.services.find((item) => item.id === serviceId) ?? null, [home, serviceId]);
  const packageLines = packageRemainingLines(packages);
  const packageNotice = packageUseNotice(packages);
  const coveredByPackage = Boolean(packageNotice) && service?.kind === "individual" && service.durationMinutes === 30;
  const packageChoiceUsesExisting = Boolean(packageNotice) && service?.kind === "package" && !buyNewPackage;
  const dueCents = amountDue(service, packages, buyNewPackage);
  const venmo = home?.profile.paymentOptions?.find((option) => option.id === "venmo");
  const venmoHandle = venmo?.handle || "@Madelyn-Rowley-1";
  const payNote =
    service && date && time && name.trim() && paymentCode
      ? paymentNote(service, name, date, time, paymentCode)
      : "";
  const payUrl = payNote ? venmoPayUrl(venmoHandle, dueCents, payNote) : "https://venmo.com/u/Madelyn-Rowley-1";

  useEffect(() => {
    api<HomeData>("/api/public?view=home").then((data) => {
      setHome(data);
    });
    api<{
      client: { name: string; email: string; phone: string } | null;
      packages?: PackagePurchase[];
    }>("/api/auth").then((auth) => {
      if (auth.client) {
        setSignedIn(true);
        setName(auth.client.name);
        setEmail(auth.client.email);
        setPhone(auth.client.phone);
        setPackages(auth.packages ?? []);
      }
    });
  }, []);

  useEffect(() => {
    if (signedIn) return;
    if (!email.trim() && !phone.trim()) {
      setPackages([]);
      return;
    }
    const handle = window.setTimeout(() => {
      const params = new URLSearchParams({ view: "packageBalance", email, phone });
      api<{ packages: PackagePurchase[] }>(`/api/public?${params.toString()}`)
        .then((data) => setPackages(data.packages ?? []))
        .catch(() => setPackages([]));
    }, 250);
    return () => window.clearTimeout(handle);
  }, [email, phone, signedIn]);

  useEffect(() => {
    function resetChoices() {
      setServiceId("");
      setFormat("");
      setDates([]);
      setDate("");
      setSlots([]);
      setTime("");
      setBuyNewPackage(false);
    }
    function onPageShow(event: PageTransitionEvent) {
      if (event.persisted) resetChoices();
    }
    window.addEventListener("pageshow", onPageShow);
    return () => window.removeEventListener("pageshow", onPageShow);
  }, []);

  useEffect(() => {
    if (!serviceId) {
      setDates([]);
      setDate("");
      setSlots([]);
      setTime("");
      return;
    }
    let cancelled = false;
    setDate("");
    setTime("");
    setSlots([]);
    api<{ dates: DateInfo[] }>(`/api/public?view=availability&serviceId=${serviceId}`).then((data) => {
      if (cancelled) return;
      setDates(data.dates);
    });
    return () => {
      cancelled = true;
    };
  }, [serviceId]);

  useEffect(() => {
    if (dueCents <= 0 || !name.trim()) {
      setPaymentCode("");
      return;
    }
    let cancelled = false;
    api<{ code: string }>("/api/public?view=paymentCode")
      .then((data) => {
        if (!cancelled) setPaymentCode(data.code);
      })
      .catch(() => {
        if (!cancelled) setPaymentCode("");
      });
    return () => {
      cancelled = true;
    };
  }, [dueCents, name, serviceId, date, time]);

  useEffect(() => {
    if (!serviceId || !date) {
      setSlots([]);
      setTime("");
      setSlotsLoading(false);
      return;
    }
    let cancelled = false;
    setSlotsLoading(true);
    api<{ slots: Slot[] }>(`/api/public?view=availability&serviceId=${serviceId}&date=${date}`)
      .then((data) => {
        if (cancelled) return;
        setSlots(data.slots);
        setTime("");
      })
      .finally(() => {
        if (!cancelled) setSlotsLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [serviceId, date]);

  function chooseService(nextId: string) {
    if (serviceId === nextId) {
      setServiceId("");
      setBuyNewPackage(false);
      return;
    }
    setServiceId(nextId);
    setBuyNewPackage(false);
  }

  function chooseFormat(next: SessionFormat) {
    setFormat((current) => (current === next ? "" : next));
  }

  function chooseDate(next: string) {
    if (date === next) {
      setDate("");
      setTime("");
      setSlots([]);
      return;
    }
    setDate(next);
  }

  function chooseTime(next: string) {
    setTime((current) => (current === next ? "" : next));
  }

  const canSubmit = Boolean(serviceId && format && date && time && name.trim() && (dueCents <= 0 || paymentCode));

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError("");
    if (!serviceId || !format || !date || !time) {
      setError("Please choose a session, how to meet, a day, and a time.");
      return;
    }
    try {
      const booked = await api<{
        bookingId: string;
        accessCode: string;
        clientName: string;
        usedExistingPackage?: boolean;
        boughtPackage?: boolean;
        pending?: boolean;
      }>("/api/public", {
        method: "POST",
        body: JSON.stringify({ serviceId, date, time, format, name, email, phone, buyNewPackage, paymentCode }),
      });
      setResult(booked);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not book that time.");
    }
  }

  if (result) {
    return (
      <ClientShell>
        <section className="card mx-auto max-w-2xl p-6">
          <h1 className="serif mb-2 text-4xl">
            {result.pending ? "Your time is held" : `You are booked, ${result.clientName.split(" ")[0]}`}
          </h1>
          {result.pending ? (
            <p className="mb-4">Your time is held. Madelyn will confirm once your Venmo payment comes through.</p>
          ) : null}
          <p className="mb-4 muted">
            Your session is saved. Keep this access code so you can return to your receipts and balance:{" "}
            <strong>{result.accessCode}</strong>
          </p>
          {result.usedExistingPackage ? (
            <p className="mb-4 text-sm">This visit used a package session. No charge.</p>
          ) : null}
          {result.pending ? null : <CalendarActions bookingId={result.bookingId} />}
          {format === "in_person" && home?.profile.phone ? (
            <a
              className="btn btn-primary mt-4"
              href={smsHref(
                home.profile.phone,
                `Hi Madelyn, I just booked an in-person Emotion Code session for ${formatDisplayDate(date)} at ${time}. I would like to work out the details with you.`,
              )}
              onClick={() => {
                void api("/api/client", {
                  method: "POST",
                  body: JSON.stringify({ action: "saveReachedOut", bookingId: result.bookingId, reachedOut: true }),
                });
              }}
            >
              Text Madelyn about in-person details
            </a>
          ) : null}
        </section>
      </ClientShell>
    );
  }

  return (
    <ClientShell>
      <section className="mb-5">
        <h1 className="serif text-4xl">Book with Madelyn</h1>
        <p className="muted">{"Tomorrow's booking becomes unavailable to clients at 9:00 PM Mountain Time."}</p>
        {home?.cutoff.active ? <p className="muted">Tomorrow is now closed for new bookings.</p> : null}
        {packageLines.length ? (
          <div className="mt-4 rounded-2xl bg-[var(--cream)] p-4 text-sm leading-6">
            {packageLines.map((line) => (
              <p key={line}>{line}</p>
            ))}
          </div>
        ) : null}
      </section>

      <form className="grid min-w-0 gap-4" onSubmit={onSubmit}>
        <div className="grid min-w-0 gap-3 md:grid-cols-2">
          {(home?.services ?? []).map((item) => (
            <button
              type="button"
              key={item.id}
              onClick={() => chooseService(item.id)}
              aria-pressed={serviceId === item.id}
              className={`card choice-card min-w-0 p-4 text-left ${serviceId === item.id ? "choice-card-selected" : ""}`}
            >
              <div className="flex items-start justify-between gap-3">
                <div className="book-title">{item.name}</div>
                {serviceId === item.id ? (
                  <span className="choice-check" aria-hidden="true">
                    ✓
                  </span>
                ) : null}
              </div>
              <div className="book-price mt-3 text-[1.65rem]">{formatMoney(item.priceCents)}</div>
              {item.compareAtCents && item.compareAtCents > item.priceCents ? (
                <div className="mt-1 flex flex-wrap items-baseline gap-2">
                  <span className="book-price text-base line-through">{formatMoney(item.compareAtCents)}</span>
                  <span className="book-amount text-base text-[var(--sage-deep)]">Save {formatMoney(item.compareAtCents - item.priceCents)}</span>
                </div>
              ) : null}
              {item.description ? <p className="mt-2 text-sm leading-6 muted">{item.description}</p> : null}
            </button>
          ))}
        </div>

        {service ? (
        <div className="card p-5">
          <h2 className="serif mb-3 text-2xl">How would you like to meet?</h2>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              aria-pressed={format === "phone"}
              className={`btn ${format === "phone" ? "btn-primary" : "btn-secondary"}`}
              onClick={() => chooseFormat("phone")}
            >
              {format === "phone" ? "✓ " : ""}Over the Phone
            </button>
            <button
              type="button"
              aria-pressed={format === "in_person"}
              className={`btn ${format === "in_person" ? "btn-primary" : "btn-secondary"}`}
              onClick={() => chooseFormat("in_person")}
            >
              {format === "in_person" ? "✓ " : ""}In Person
            </button>
          </div>
          {format === "in_person" ? (
            <div className="mt-4 max-w-full rounded-2xl bg-[var(--cream)] p-4 text-sm leading-6 break-words">
              Based on distance, in-person sessions may not be possible or may include an additional travel charge.
              Text Madelyn to work out the details — if you are nearby, it will work. You can still reserve this time
              now, even if you have not heard back yet.
              {home?.profile.phone ? (
                <div className="mt-3">
                  <a
                    className="btn btn-gold text-sm"
                    href={smsHref(
                      home.profile.phone,
                      "Hi Madelyn, I would like to book an in-person Emotion Code session and work out the details with you.",
                    )}
                  >
                    Text Madelyn
                  </a>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>
        ) : null}

        {service ? (
        <div className="card min-w-0 overflow-hidden p-5">
          <h2 className="serif mb-3 text-2xl">Choose a day</h2>
          <div className="flex max-w-full gap-2 overflow-x-auto pb-2">
            {dates.map((item) => (
              <button
                type="button"
                key={item.date}
                disabled={item.slotCount === 0}
                onClick={() => chooseDate(item.date)}
                aria-pressed={date === item.date}
                className={`choice-card min-w-[7.6rem] rounded-2xl border px-3 py-3 ${
                  date === item.date ? "choice-card-selected" : "border-[var(--line)] bg-white/70"
                } ${item.slotCount === 0 ? "opacity-45" : ""}`}
              >
                <div className="book-amount whitespace-nowrap text-base">{formatShortDate(item.date)}</div>
                <div className="book-amount mt-1 whitespace-nowrap text-sm text-[var(--ink)]">
                  {item.lockedByCutoff ? "Closed after 9 PM" : item.slotCount ? `${item.slotCount} times` : "Unavailable"}
                </div>
              </button>
            ))}
          </div>
          <div className="mt-4 flex flex-wrap gap-2">
            {slots.map((slot) => (
              <button
                type="button"
                key={slot.time}
                onClick={() => chooseTime(slot.time)}
                aria-pressed={time === slot.time}
                className={`btn book-amount text-base ${time === slot.time ? "btn-primary" : "btn-secondary"}`}
              >
                {time === slot.time ? "✓ " : ""}
                {slot.label}
              </button>
            ))}
            {slotsLoading ? <p className="muted">Loading open times...</p> : null}
            {!date && !slotsLoading ? <p className="muted">Choose a day to see open times.</p> : null}
            {date && !slotsLoading && !slots.length ? <p className="muted">No open times on this day.</p> : null}
          </div>
        </div>
        ) : null}

        {service ? (
        <div className="card grid gap-4 p-5 md:grid-cols-2">
          <label className="field">
            <span>Your name</span>
            <input value={name} onChange={(event) => setName(event.target.value)} required />
          </label>
          <label className="field">
            <span>Phone</span>
            <input value={phone} onChange={(event) => setPhone(event.target.value)} />
          </label>
          <label className="field md:col-span-2">
            <span>Email</span>
            <input type="email" value={email} onChange={(event) => setEmail(event.target.value)} />
          </label>
          {coveredByPackage ? (
            <p className="rounded-2xl bg-[var(--cream)] p-4 text-sm leading-6 md:col-span-2">{packageNotice}</p>
          ) : null}
          {packageNotice && service?.kind === "individual" && service.durationMinutes !== 30 ? (
            <p className="text-sm muted md:col-span-2">This check-in is not covered by a package and is charged normally.</p>
          ) : null}
          {service?.kind === "package" && packageNotice ? (
            <div className="rounded-2xl bg-[var(--cream)] p-4 text-sm leading-6 md:col-span-2">
              <p>
                You still have {packageLines.join(" and ")}. This booking will use one of those sessions, with no extra
                charge, unless you buy a new package instead.
              </p>
              <label className="mt-3 flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={buyNewPackage}
                  onChange={(event) => setBuyNewPackage(event.target.checked)}
                />
                Buy a new package instead
              </label>
            </div>
          ) : null}
          {service?.kind === "package" && !packageChoiceUsesExisting ? (
            <p className="text-sm muted md:col-span-2">
              This package reserves your first session now. Remaining sessions can be booked later from your account.
            </p>
          ) : null}
          {error ? <p className="text-sm text-[var(--rose-deep)] md:col-span-2">{error}</p> : null}
          {dueCents > 0 ? (
            <div className="grid gap-3 md:col-span-2">
              <div className="rounded-2xl bg-[var(--cream)] p-4">
                <div className="label">Amount due</div>
                <div className="book-amount text-2xl text-[var(--ink)]">{formatMoney(dueCents)}</div>
                <p className="mt-1 text-sm muted">Venmo {venmoHandle}</p>
                {paymentCode ? <p className="mt-1 text-sm">Payment code #{paymentCode}</p> : null}
                {payNote ? <p className="mt-1 text-sm muted">{payNote}</p> : null}
              </div>
              <a
                className="btn btn-primary w-full text-base"
                href={payUrl}
                onClick={(event) => {
                  if (!payNote || !/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)) return;
                  event.preventDefault();
                  const fallback = window.setTimeout(() => {
                    window.location.href = payUrl;
                  }, 900);
                  const clear = () => window.clearTimeout(fallback);
                  window.addEventListener("pagehide", clear, { once: true });
                  window.location.href = venmoAppPayUrl(venmoHandle, dueCents, payNote);
                }}
              >
                Pay {formatMoney(dueCents)} on Venmo
              </a>
              <button className="btn btn-gold w-full" type="submit" disabled={!canSubmit}>
                I&apos;ve sent payment
              </button>
            </div>
          ) : (
            <button className="btn btn-primary md:col-span-2" type="submit" disabled={!canSubmit}>
              Reserve this time
            </button>
          )}
        </div>
        ) : (
          <p className="text-sm muted">Choose a session to continue.</p>
        )}
      </form>

      <section className="card mt-5 p-5">
        <p className="text-sm leading-6 muted">
          {"If you have any additional questions about meeting or need to request a time slot that's unavailable, feel free to contact Madelyn."}
        </p>
        <Link href="/contact" className="btn btn-secondary mt-3 text-sm">
          Contact Madelyn
        </Link>
      </section>
    </ClientShell>
  );
}
