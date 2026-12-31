"use client";

import { FormEvent, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ClientShell } from "@/components/ClientShell";
import { api } from "@/components/api";
import { formatMoney } from "@/lib/money";
import { smsHref } from "@/lib/phone";
import { formatShortDate } from "@/lib/time";
import { nextOpenPackage, packageCoversService, packageRemainingLines, packageUseNotice } from "@/lib/packages";
import { venmoAppPayUrl, venmoPayUrl } from "@/lib/placeholders";
import { PackagePurchase, PaymentOption, Service, SessionFormat, Slot } from "@/lib/types";

type HomeData = {
  profile: { phone: string; practitionerName: string; paymentOptions?: PaymentOption[] };
  services: Service[];
  cutoff: { message: string; active: boolean };
};

type HeldBooking = {
  id: string;
  status: string;
  paymentSubmitted: boolean;
  format: SessionFormat;
  localDate: string;
  localTime: string;
  serviceName: string;
  amountDueCents: number;
  coveredByPackage: boolean;
};

type Step = 1 | 2 | 3 | "saved" | "processed";

const VENMO_LEFT_KEY = "hr_venmo_left";
const PAYMENT_NOTE = "Hr";

function amountDue(service: Service | null, packages: PackagePurchase[], buyNewPackage: boolean) {
  if (!service) return 0;
  const credit = nextOpenPackage(packages);
  const usesExisting =
    Boolean(credit) &&
    !buyNewPackage &&
    (packageCoversService(service) || (service.kind === "package" && service.durationMinutes === 30));
  return usesExisting ? 0 : service.priceCents;
}

type DateInfo = { date: string; slotCount: number; lockedByCutoff: boolean };

function StepIndicator({ step }: { step: Step }) {
  const current = step === "saved" ? 2 : step === "processed" ? 3 : step;
  const items = [
    { n: 1, label: "Account" },
    { n: 2, label: "Book" },
    { n: 3, label: "Payment" },
  ];
  return (
    <ol className="step-indicator mb-5" aria-label="Booking steps">
      {items.map((item) => {
        const state = item.n < current ? "done" : item.n === current ? "current" : "locked";
        return (
          <li key={item.n} className={`step-indicator-item step-indicator-${state}`}>
            <span className="step-indicator-num">{item.n}</span>
            <span>{item.label}</span>
          </li>
        );
      })}
    </ol>
  );
}

export default function BookPage() {
  const [home, setHome] = useState<HomeData | null>(null);
  const [step, setStep] = useState<Step>(1);
  const [ready, setReady] = useState(false);
  const [serviceId, setServiceId] = useState("");
  const [format, setFormat] = useState<SessionFormat | "">("");
  const [dates, setDates] = useState<DateInfo[]>([]);
  const [date, setDate] = useState("");
  const [slots, setSlots] = useState<Slot[]>([]);
  const [time, setTime] = useState("");
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [buyNewPackage, setBuyNewPackage] = useState(false);
  const [packages, setPackages] = useState<PackagePurchase[]>([]);
  const [held, setHeld] = useState<HeldBooking | null>(null);
  const [error, setError] = useState("");
  const [slotsLoading, setSlotsLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const leftForVenmo = useRef(false);
  const submittingPayment = useRef(false);
  const heldRef = useRef<HeldBooking | null>(null);
  heldRef.current = held;

  const service = useMemo(() => home?.services.find((item) => item.id === serviceId) ?? null, [home, serviceId]);
  const packageLines = packageRemainingLines(packages);
  const packageNotice = packageUseNotice(packages);
  const coveredByPackage = Boolean(packageNotice) && service?.kind === "individual" && service.durationMinutes === 30;
  const packageChoiceUsesExisting = Boolean(packageNotice) && service?.kind === "package" && !buyNewPackage;
  const dueCents = held?.amountDueCents ?? amountDue(service, packages, buyNewPackage);
  const venmo = home?.profile.paymentOptions?.find((option) => option.id === "venmo");
  const venmoHandle = venmo?.handle || "@Madelyn-Rowley-1";
  const payUrl = venmoPayUrl(venmoHandle, dueCents, PAYMENT_NOTE);

  async function loadBookingState() {
    const state = await api<{
      client: { name: string; phone: string } | null;
      packages?: PackagePurchase[];
      booking: HeldBooking | null;
    }>("/api/public?view=bookingState");
    if (!state.client) {
      setStep(1);
      setHeld(null);
      setPackages([]);
      return;
    }
    setName(state.client.name);
    setPhone(state.client.phone);
    setPackages(state.packages ?? []);
    if (state.booking?.paymentSubmitted) {
      setHeld(state.booking);
      setStep("processed");
      return;
    }
    if (state.booking) {
      setHeld(state.booking);
      setStep("saved");
      return;
    }
    setHeld(null);
    setStep(2);
  }

  useEffect(() => {
    api<HomeData>("/api/public?view=home").then(setHome);
    loadBookingState()
      .catch(() => setStep(1))
      .finally(() => setReady(true));
  }, []);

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

  async function finalizePayment() {
    const current = heldRef.current;
    if (!current || submittingPayment.current) return;
    submittingPayment.current = true;
    try {
      await api("/api/public", {
        method: "POST",
        body: JSON.stringify({ action: "paymentSubmitted", bookingId: current.id }),
      });
      sessionStorage.removeItem(VENMO_LEFT_KEY);
      localStorage.removeItem(VENMO_LEFT_KEY);
      setHeld(null);
      setServiceId("");
      setFormat("");
      setDate("");
      setTime("");
      setStep("processed");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save that payment.");
      submittingPayment.current = false;
    }
  }

  useEffect(() => {
    if (step !== 3 || !held) return;
    const bookingId = held.id;
    function markedLeft() {
      return sessionStorage.getItem(VENMO_LEFT_KEY) === bookingId || localStorage.getItem(VENMO_LEFT_KEY) === bookingId;
    }
    function onLeave() {
      if (markedLeft()) leftForVenmo.current = true;
    }
    function onReturn() {
      if (!markedLeft() || !leftForVenmo.current) return;
      if (document.visibilityState === "hidden") return;
      void finalizePayment();
    }
    function onVisibility() {
      if (document.visibilityState === "hidden") onLeave();
      else onReturn();
    }
    if (markedLeft()) {
      leftForVenmo.current = true;
      void finalizePayment();
    }
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pagehide", onLeave);
    window.addEventListener("focus", onReturn);
    window.addEventListener("pageshow", onReturn);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pagehide", onLeave);
      window.removeEventListener("focus", onReturn);
      window.removeEventListener("pageshow", onReturn);
    };
  }, [step, held]);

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

  async function onCreateAccount(event: FormEvent) {
    event.preventDefault();
    setError("");
    try {
      await api("/api/public", {
        method: "POST",
        body: JSON.stringify({ action: "createAccount", name, phone }),
      });
      await loadBookingState();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save your account.");
    }
  }

  const canSave = Boolean(serviceId && format && date && time);

  async function onSaveSpot(event: FormEvent) {
    event.preventDefault();
    setError("");
    if (!serviceId || !format || !date || !time) {
      setError("Please choose a session, how to meet, a day, and a time.");
      return;
    }
    setSaving(true);
    try {
      const booked = await api<{
        bookingId: string;
        chargeCents: number;
        paymentSubmitted?: boolean;
        coveredByPackage?: boolean;
      }>("/api/public", {
        method: "POST",
        body: JSON.stringify({ serviceId, date, time, format, buyNewPackage }),
      });
      if (booked.paymentSubmitted || booked.coveredByPackage || booked.chargeCents <= 0) {
        setHeld(null);
        setStep("processed");
        return;
      }
      await loadBookingState();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not save that time.");
    } finally {
      setSaving(false);
    }
  }

  function markVenmoLeave() {
    if (!held) return;
    sessionStorage.setItem(VENMO_LEFT_KEY, held.id);
    localStorage.setItem(VENMO_LEFT_KEY, held.id);
  }

  if (!ready) {
    return (
      <ClientShell>
        <p className="muted">Loading booking...</p>
      </ClientShell>
    );
  }

  if (step === "processed") {
    return (
      <ClientShell>
        <StepIndicator step="processed" />
        <section className="card mx-auto max-w-2xl p-6 text-center">
          <div className="processed-check mx-auto mb-4" aria-hidden="true">
            ✓
          </div>
          <p className="text-lg leading-8">
            Your payment is being processed. You&apos;ll receive a text confirmation once your session time and payment
            have been approved by Madelyn. Thank you!
          </p>
        </section>
      </ClientShell>
    );
  }

  return (
    <ClientShell>
      <StepIndicator step={step} />
      <section className="mb-5">
        <h1 className="serif text-4xl">
          {step === 1 ? "Set up an account" : step === 3 ? "Payment" : "Book a session"}
        </h1>
        {step === 2 ? (
          <>
            <p className="muted">{"Tomorrow's booking becomes unavailable to clients at 9:00 PM Mountain Time."}</p>
            {home?.cutoff.active ? <p className="muted">Tomorrow is now closed for new bookings.</p> : null}
          </>
        ) : null}
        {step === 2 && packageLines.length ? (
          <div className="mt-4 rounded-2xl bg-[var(--cream)] p-4 text-sm leading-6">
            {packageLines.map((line) => (
              <p key={line}>{line}</p>
            ))}
          </div>
        ) : null}
      </section>

      {step === 1 ? (
        <form className="card mx-auto grid max-w-lg gap-4 p-5" onSubmit={onCreateAccount}>
          <label className="field">
            <span>Full name</span>
            <input value={name} onChange={(event) => setName(event.target.value)} autoComplete="name" required />
          </label>
          <label className="field">
            <span>Phone number</span>
            <input
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
              autoComplete="tel"
              inputMode="tel"
              required
            />
            <p className="text-sm leading-6 muted">This will be the phone number used for your session.</p>
          </label>
          {error ? <p className="text-sm text-[var(--rose-deep)]">{error}</p> : null}
          <button className="btn btn-primary" type="submit">
            Continue
          </button>
        </form>
      ) : null}

      {step === 2 ? (
        <form className="grid min-w-0 gap-4" onSubmit={onSaveSpot}>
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
                    <span className="book-amount text-base text-[var(--sage-deep)]">
                      Save {formatMoney(item.compareAtCents - item.priceCents)}
                    </span>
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
            <div className="card grid gap-4 p-5">
              {coveredByPackage ? (
                <p className="rounded-2xl bg-[var(--cream)] p-4 text-sm leading-6">{packageNotice}</p>
              ) : null}
              {packageNotice && service?.kind === "individual" && service.durationMinutes !== 30 ? (
                <p className="text-sm muted">This check-in is not covered by a package and is charged normally.</p>
              ) : null}
              {service?.kind === "package" && packageNotice ? (
                <div className="rounded-2xl bg-[var(--cream)] p-4 text-sm leading-6">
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
                <p className="text-sm muted">
                  This package reserves your first session now. Remaining sessions can be booked later from your account.
                </p>
              ) : null}
              {error ? <p className="text-sm text-[var(--rose-deep)]">{error}</p> : null}
              <button className="btn btn-primary" type="submit" disabled={!canSave || saving}>
                {dueCents > 0 ? "Save this time" : "Reserve this time"}
              </button>
            </div>
          ) : (
            <p className="text-sm muted">Choose a session to continue.</p>
          )}
        </form>
      ) : null}

      {step === "saved" && held ? (
        <section className="card mx-auto max-w-lg p-6">
          <p className="mb-4 text-lg">Your spot&apos;s been saved. Move on to payment</p>
          <button className="btn btn-primary" type="button" onClick={() => setStep(3)}>
            Continue to payment
          </button>
        </section>
      ) : null}

      {step === 3 && held ? (
        <section className="card mx-auto grid max-w-lg gap-4 p-5">
          <div>
            <div className="label">Amount due</div>
            <div className="book-amount text-2xl text-[var(--ink)]">{formatMoney(held.amountDueCents)}</div>
          </div>
          <p>Add amount for &quot;Hr&quot; on your description.</p>
          <figure className="m-0">
            <img
              src="/payment/venmo-hr-example.jpg"
              alt="Example Venmo payment to Madelyn Rowley for Hr"
              className="payment-example"
            />
            <figcaption className="mt-2 text-sm muted">Example</figcaption>
          </figure>
          <a
            className="btn btn-primary w-full text-base"
            href={payUrl}
            onClick={(event) => {
              markVenmoLeave();
              if (!/Android|iPhone|iPad|iPod/i.test(navigator.userAgent)) return;
              event.preventDefault();
              const fallback = window.setTimeout(() => {
                window.location.href = payUrl;
              }, 900);
              const clear = () => window.clearTimeout(fallback);
              window.addEventListener("pagehide", clear, { once: true });
              window.location.href = venmoAppPayUrl(venmoHandle, held.amountDueCents, PAYMENT_NOTE);
            }}
          >
            Venmo payment
          </a>
          <p className="text-sm leading-6">Once your payment has been made return to this page to finalize your appointment.</p>
          <button className="text-sm muted underline" type="button" onClick={() => void finalizePayment()}>
            I&apos;ve paid
          </button>
          {error ? <p className="text-sm text-[var(--rose-deep)]">{error}</p> : null}
        </section>
      ) : null}

      {step === 2 ? (
        <section className="card mt-5 p-5">
          <p className="text-sm leading-6 muted">
            {"If you have any additional questions about meeting or need to request a time slot that's unavailable, feel free to contact Madelyn."}
          </p>
          <Link href="/contact" className="btn btn-secondary mt-3 text-sm">
            Contact Madelyn
          </Link>
        </section>
      ) : null}
    </ClientShell>
  );
}
