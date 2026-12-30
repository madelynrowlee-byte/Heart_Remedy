"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { AddToHomeScreen } from "@/components/AddToHomeScreen";
import { ClientShell } from "@/components/ClientShell";
import { SealBadge } from "@/components/SealBadge";
import { api } from "@/components/api";
import { formatMoney } from "@/lib/money";
import { Service } from "@/lib/types";

type HomeData = {
  profile: {
    practitionerName: string;
    tagline: string;
    description: string;
    sealPath: string;
    photoPath: string;
    phone: string;
    serviceArea: string;
  };
  services: Service[];
  cutoff: { message: string; active: boolean };
};

const NOTE_FROM_MADELYN =
  "The first time I experienced the Emotion Code, I was a sophomore in high school. My grandma had recently become a practitioner and offered to help me. Her session helped me heal in ways I hadn't been able to before, and I've kept going to her since. After serving a full-time mission for The Church of Jesus Christ of Latter-day Saints, I knew I wanted to become a practitioner myself. Since taking the course and getting certified, I've loved being part of others' healing journeys. I hope anyone looking for more peace, clarity, and love in their life experiences the same hope and healing I have.";

export default function HomePage() {
  const [data, setData] = useState<HomeData | null>(null);

  useEffect(() => {
    api<HomeData>("/api/public?view=home").then(setData).catch(() => undefined);
  }, []);

  return (
    <ClientShell>
      <section className="heart-cover mb-6 flex flex-col justify-end p-6 md:p-10">
        <div className="max-w-xl rounded-[1.6rem] bg-[rgba(255,250,245,0.78)] p-5 backdrop-blur-md md:p-7">
          <h1 className="serif mb-3 text-5xl leading-none md:text-6xl">Heart Remedy</h1>
          <p className="mb-5 text-lg text-[var(--muted)]">
            {data?.profile.tagline ?? "Emotion Code healing"}
          </p>
          <div className="flex flex-wrap gap-3">
            <Link href="/book" className="btn btn-primary">
              Book a session
            </Link>
            <Link href="/contact" className="btn btn-secondary">
              Text Madelyn
            </Link>
          </div>
        </div>
      </section>

      <section className="card mb-6 flex flex-col items-center justify-center gap-3 p-6 text-center">
        <SealBadge src={data?.profile.sealPath} size={168} />
        <div className="serif text-2xl">{data?.profile.practitionerName ?? "Madelyn Rowley"}</div>
        <p className="text-sm muted">Official Emotion Code Practitioner</p>
      </section>

      <section className="mb-6 grid gap-4 md:grid-cols-3">
        {(data?.services ?? []).map((service) => (
          <article key={service.id} className="card p-5">
            <div className="mb-2 flex items-center justify-between gap-2">
              <h3 className="serif text-2xl">{service.name}</h3>
              {service.kind === "package" ? <span className="chip chip-gold">Package</span> : <span className="chip">Session</span>}
            </div>
            <p className="mb-4 text-sm leading-6 muted">{service.description}</p>
            <div className="mb-4 flex items-end gap-2">
              <span className="serif text-3xl">{formatMoney(service.priceCents)}</span>
              {service.compareAtCents ? (
                <span className="text-sm muted line-through">{formatMoney(service.compareAtCents)}</span>
              ) : null}
            </div>
            {service.compareAtCents ? (
              <p className="mb-4 text-sm text-[var(--sage-deep)]">
                Save {formatMoney(service.compareAtCents - service.priceCents)}
              </p>
            ) : null}
            <Link href="/book" className="btn btn-secondary w-full">
              Choose this
            </Link>
          </article>
        ))}
      </section>

      <section className="card mb-6 flex flex-wrap items-center justify-between gap-4 p-5">
        <div>
          <h2 className="serif text-2xl">Already working with Madelyn?</h2>
          <p className="muted">Sign in to see session receipts, your balance, and messages.</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <Link href="/signin" className="btn btn-primary">
            Client sign in
          </Link>
          <Link href="/history" className="btn btn-secondary">
            My sessions
          </Link>
        </div>
      </section>

      <section className="card mb-6 p-6">
        <img
          src={data?.profile.photoPath || "/profile/madelyn-profile.jpg"}
          alt="Madelyn Rowley"
          className="mx-auto mb-4 h-auto w-48 max-w-full rounded-2xl shadow-md"
        />
        <h2 className="serif mb-3 text-3xl">Note from Madelyn</h2>
        <p className="leading-7 text-[var(--muted)]">{NOTE_FROM_MADELYN}</p>
      </section>

      <AddToHomeScreen />
    </ClientShell>
  );
}
