"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { ClientShell } from "@/components/ClientShell";
import { api } from "@/components/api";

export default function SignInPage() {
  const router = useRouter();
  const [identifier, setIdentifier] = useState("");
  const [accessCode, setAccessCode] = useState("");
  const [error, setError] = useState("");

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError("");
    try {
      await api("/api/auth", {
        method: "POST",
        body: JSON.stringify({ role: "client", identifier, accessCode }),
      });
      router.push("/history");
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not sign in.");
    }
  }

  return (
    <ClientShell>
      <section className="card mx-auto max-w-lg p-6">
        <h1 className="serif mb-2 text-4xl">Client sign in</h1>
        <p className="mb-5 muted">Use the email or phone Madelyn has for you, plus the access code from your booking.</p>
        <form className="grid gap-4" onSubmit={onSubmit}>
          <label className="field">
            <span>Email or phone</span>
            <input value={identifier} onChange={(event) => setIdentifier(event.target.value)} autoComplete="username" />
          </label>
          <label className="field">
            <span>Access code</span>
            <input value={accessCode} onChange={(event) => setAccessCode(event.target.value)} autoComplete="one-time-code" />
          </label>
          {error ? <p className="text-sm text-[var(--rose-deep)]">{error}</p> : null}
          <button className="btn btn-primary" type="submit">
            Open my sessions
          </button>
        </form>
      </section>
    </ClientShell>
  );
}
