"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ClientShell } from "@/components/ClientShell";
import { api } from "@/components/api";
import { useLive } from "@/components/useLive";
import { formatMoney } from "@/lib/money";
import { packageRemainingLines } from "@/lib/packages";
import { LedgerEntry, PackagePurchase, PaymentOption } from "@/lib/types";

type ClientData = {
  balanceCents: number;
  ledger: LedgerEntry[];
  packages: PackagePurchase[];
  settings: { paymentOptions: PaymentOption[] };
};

export default function BalancePage() {
  const [data, setData] = useState<ClientData | null>(null);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState("");
  const [sent, setSent] = useState(false);

  const load = useCallback(() => {
    api<ClientData>("/api/client")
      .then(setData)
      .catch((err) => setError(err instanceof Error ? err.message : "Please sign in."));
  }, []);

  useEffect(() => {
    load();
  }, [load]);
  useLive(load);

  if (error) {
    return (
      <ClientShell>
        <section className="card p-6">
          <h1 className="serif text-4xl">Your balance</h1>
          <p className="my-3 muted">{error}</p>
          <Link href="/signin" className="btn btn-primary">
            Client sign in
          </Link>
        </section>
      </ClientShell>
    );
  }

  const owed = data?.balanceCents ?? 0;
  const options = data?.settings.paymentOptions ?? [];
  const venmo = options.find((option) => option.id === "venmo");
  const otherOptions = options.filter((option) => option.id !== "venmo");

  return (
    <ClientShell>
      <section className="card mb-5 p-6">
        <h1 className="serif text-4xl">{owed > 0 ? `You owe ${formatMoney(owed)}` : "You're all caught up!"}</h1>
        <p className="mt-2 muted">
          {owed > 0
            ? "Pay with Venmo, then tap the confirmation so Madelyn knows."
            : "Thank you. Your Heart Remedy balance is current."}
        </p>
        {owed > 0 && venmo ? (
          <div className="mt-5 rounded-2xl bg-[var(--cream)] p-4">
            <div className="book-amount text-2xl text-[var(--ink)]">{formatMoney(owed)}</div>
            <p className="mt-1 text-sm muted">Venmo {venmo.handle}</p>
            {venmo.url ? (
              <a className="btn btn-primary mt-4 w-full text-base" href={venmo.url}>
                Pay with Venmo
              </a>
            ) : null}
          </div>
        ) : null}
      </section>

      {packageRemainingLines(data?.packages ?? []).length ? (
        <section className="card mb-5 p-5">
          <h2 className="serif mb-2 text-2xl">Package sessions</h2>
          {packageRemainingLines(data?.packages ?? []).map((line) => (
            <p key={line}>{line}</p>
          ))}
        </section>
      ) : null}

      {options.length === 0 ? (
        <section className="card mb-5 p-5">
          <p className="muted">Madelyn will add payment options here. You can still message her from the Messages page.</p>
        </section>
      ) : null}

      {otherOptions.length ? (
        <section className="mb-5 grid gap-3 md:grid-cols-2">
          {otherOptions.map((option) => (
            <article key={option.id} className="card p-5">
              <h2 className="serif text-2xl">{option.label}</h2>
              <p className="my-2 text-sm muted">{option.instructions}</p>
              <div className="mb-3 font-medium">{option.handle}</div>
              <div className="flex flex-wrap gap-2">
                {option.url ? (
                  <a className="btn btn-primary text-sm" href={option.url} target="_blank" rel="noreferrer">
                    Open {option.label}
                  </a>
                ) : null}
                <button
                  className="btn btn-secondary text-sm"
                  onClick={async () => {
                    await navigator.clipboard.writeText(option.handle);
                    setCopied(option.id);
                  }}
                >
                  {copied === option.id ? "Copied" : "Copy handle"}
                </button>
              </div>
            </article>
          ))}
        </section>
      ) : null}

      <button
        className="btn btn-gold mb-6"
        onClick={async () => {
          await api("/api/client", { method: "POST", body: JSON.stringify({ action: "paymentSent" }) });
          setSent(true);
        }}
      >
        {sent ? "Madelyn has been notified" : "I've sent payment"}
      </button>

      <section className="card p-5">
        <h2 className="serif mb-3 text-2xl">Balance details</h2>
        <div className="grid gap-2">
          {(data?.ledger ?? []).map((entry) => (
            <div key={entry.id} className="flex items-center justify-between gap-3 border-b border-[var(--line)] py-2 text-sm">
              <div>
                <div>{entry.description}</div>
                <div className="muted">{entry.kind}{entry.method ? ` · ${entry.method}` : ""}</div>
              </div>
              <div>{entry.kind === "payment" ? "-" : ""}{formatMoney(entry.amountCents)}</div>
            </div>
          ))}
        </div>
      </section>
    </ClientShell>
  );
}
