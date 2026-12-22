"use client";

import { FormEvent, useState } from "react";
import { useRouter } from "next/navigation";
import { ClientShell } from "@/components/ClientShell";
import { api } from "@/components/api";

export default function SignInPage() {
  const router = useRouter();
  const [identifier, setIdentifier] = useState("elena@example.com");
  const [accessCode, setAccessCode] = useState("1842");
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
        <p className="mb-5 muted">Use the email or phone Madelyn has for you, plus your access code.</p>
        <form className="grid gap-4" onSubmit={onSubmit}>
          <label className="field">
            <span>Email or phone</span>
            <input value={identifier} onChange={(event) => setIdentifier(event.target.value)} />
          </label>
          <label className="field">
            <span>Access code</span>
            <input value={accessCode} onChange={(event) => setAccessCode(event.target.value)} />
          </label>
          {error ? <p className="text-sm text-[var(--rose-deep)]">{error}</p> : null}
          <button className="btn btn-primary" type="submit">
            Open my sessions
          </button>
        </form>
        <div className="mt-5 rounded-2xl bg-[var(--cream)] p-4 text-sm">
          <strong>Demo clients</strong>
          <p className="mt-2 muted">Elena Vasquez · elena@example.com · 1842</p>
          <p className="muted">Jordan Hale · jordan@example.com · 3901</p>
          <p className="muted">Priya Shah · priya@example.com · 5520</p>
        </div>
      </section>
    </ClientShell>
  );
}
