"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { ClientShell } from "@/components/ClientShell";
import { api } from "@/components/api";
import { useLive } from "@/components/useLive";
import { formatMoney } from "@/lib/money";
import { LedgerEntry, PaymentOption } from "@/lib/types";

type ClientData = {
  balanceCents: number;
  ledger: LedgerEntry[];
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

  return (
    <ClientShell>
      <section className="card mb-5 p-6">
        <h1 className="serif text-4xl">{owed > 0 ? `You owe ${formatMoney(owed)}` : "You're all caught up!"}</h1>
        <p className="mt-2 muted">
          {owed > 0
            ? "Choose a payment option below. After you send it, tap the confirmation so Madelyn knows."
            : "Thank you. Your Heart Remedy balance is current."}
        </p>
      </section>

      {(data?.settings.paymentOptions ?? []).length === 0 ? (
        <section className="card mb-5 p-5">
          <p className="muted">Madelyn will add payment options here. You can still message her from the Messages page.</p>
        </section>
      ) : null}

      <section className="mb-5 grid gap-3 md:grid-cols-2">
        {(data?.settings.paymentOptions ?? []).map((option) => (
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
