"use client";

import { useEffect, useState } from "react";
import { AddToHomeScreen } from "@/components/AddToHomeScreen";
import { ClientShell } from "@/components/ClientShell";
import { SealBadge } from "@/components/SealBadge";
import { api } from "@/components/api";
import { smsHref, telHref } from "@/lib/phone";

type HomeData = {
  profile: {
    practitionerName: string;
    phone: string;
    email: string;
    serviceArea: string;
    sealPath: string;
  };
};

export default function ContactPage() {
  const [data, setData] = useState<HomeData | null>(null);

  useEffect(() => {
    api<HomeData>("/api/public?view=home").then(setData).catch(() => undefined);
  }, []);

  const phone = data?.profile.phone ?? "";
  const email = data?.profile.email ?? "";

  return (
    <ClientShell>
      <section className="card mx-auto max-w-2xl p-6 md:p-8">
        <div className="mb-5 flex items-center gap-4">
          <SealBadge src={data?.profile.sealPath} size={88} />
          <div>
            <p className="text-xs uppercase tracking-[0.18em] text-[var(--gold-deep)]">Contact</p>
            <h1 className="serif text-4xl">{data?.profile.practitionerName ?? "Madelyn Rowley"}</h1>
            <p className="muted">Heart Remedy · Emotion Code</p>
          </div>
        </div>
        <div className="mb-5 rounded-2xl bg-[var(--blush)]/50 p-4">
          <strong>Text preferred for questions or problems.</strong>
          <p className="mt-1 text-sm muted">A text is the easiest way to reach Madelyn about scheduling, travel, or anything that comes up.</p>
        </div>
        <div className="mb-5 grid gap-2 text-sm">
          <div>Phone: {phone || "Madelyn will add her phone number here."}</div>
          <div>
            Email:{" "}
            {email ? (
              <a className="underline" href={`mailto:${email}`}>
                {email}
              </a>
            ) : (
              "Madelyn will add her email here."
            )}
          </div>
          <div>Area: {data?.profile.serviceArea}</div>
        </div>
        <div className="flex flex-wrap gap-2">
          {phone ? (
            <>
              <a className="btn btn-primary" href={smsHref(phone, "Hi Madelyn, I have a question about Heart Remedy.")}>
                Text Madelyn
              </a>
              <a className="btn btn-secondary" href={telHref(phone)}>
                Call
              </a>
            </>
          ) : null}
          <a className="btn btn-gold" href="/api/vcard">
            Download My Contact
          </a>
        </div>
      </section>
      <div className="mx-auto mt-5 max-w-2xl">
        <AddToHomeScreen />
      </div>
    </ClientShell>
  );
}
