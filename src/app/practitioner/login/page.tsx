"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { api } from "@/components/api";
import { SealBadge } from "@/components/SealBadge";

export default function PractitionerLoginPage() {
  const router = useRouter();
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError("");
    try {
      const result = await api<{ pinMustChange?: boolean }>("/api/auth", {
        method: "POST",
        body: JSON.stringify({ role: "practitioner", pin }),
      });
      router.push(result.pinMustChange ? "/practitioner/settings" : "/practitioner");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not sign in.");
    }
  }

  return (
    <div className="page-shell flex min-h-screen items-center justify-center py-10">
      <section className="card w-full max-w-md p-6 text-center">
        <div className="mb-4 flex justify-center">
          <SealBadge size={110} />
        </div>
        <h1 className="serif text-4xl">Practitioner view</h1>
        <p className="mb-5 muted">Madelyn&apos;s studio for availability, clients, notes, and balances.</p>
        <form className="grid gap-4 text-left" onSubmit={onSubmit}>
          <label className="field">
            <span>Passcode</span>
            <input
              value={pin}
              onChange={(event) => setPin(event.target.value)}
              type="password"
              autoComplete="current-password"
            />
          </label>
          {error ? <p className="text-sm text-[var(--rose-deep)]">{error}</p> : null}
          <button className="btn btn-primary" type="submit">
            Open dashboard
          </button>
        </form>
        <Link href="/" className="mt-4 inline-block text-sm muted">
          Back to client view
        </Link>
      </section>
    </div>
  );
}
