"use client";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useState } from "react";
import { PractitionerShell } from "@/components/PractitionerShell";
import { api } from "@/components/api";
import { useLive } from "@/components/useLive";
import { formatMoney } from "@/lib/money";
import { digitsOnly } from "@/lib/phone";
import { ClientSummary } from "@/lib/types";

export default function ClientsPage() {
  const [clients, setClients] = useState<ClientSummary[]>([]);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [query, setQuery] = useState("");

  const load = useCallback(() => {
    api<{ clients: ClientSummary[] }>("/api/practitioner?view=clients").then((data) => setClients(data.clients));
  }, []);

  useEffect(() => {
    load();
  }, [load]);
  useLive(load);

  const needle = query.trim().toLowerCase();
  const phoneNeedle = digitsOnly(query);
  const visible = clients.filter((client) => {
    if (!needle) return true;
    const nameMatch = client.name.toLowerCase().includes(needle);
    const emailMatch = client.email.toLowerCase().includes(needle);
    const phoneMatch = Boolean(phoneNeedle) && digitsOnly(client.phone).includes(phoneNeedle);
    return nameMatch || emailMatch || phoneMatch;
  });

  async function addClient(event: FormEvent) {
    event.preventDefault();
    await api("/api/practitioner", {
      method: "POST",
      body: JSON.stringify({ action: "saveClient", name, email, phone }),
    });
    setName("");
    setEmail("");
    setPhone("");
    load();
  }

  return (
    <PractitionerShell>
      <h1 className="serif mb-2 text-4xl">Clients</h1>
      <p className="mb-5 muted">Start dates, contact details, session counts, and balances stay in sync with the client view.</p>
      <label className="field mb-5">
        <span>Search clients</span>
        <div className="client-search">
          <input
            className="input"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Name, phone, or email"
            autoComplete="off"
            autoCapitalize="none"
            autoCorrect="off"
            spellCheck={false}
            inputMode="search"
            enterKeyHint="search"
          />
          {query ? (
            <button type="button" className="client-search-clear" aria-label="Clear search" onClick={() => setQuery("")}>
              ×
            </button>
          ) : null}
        </div>
      </label>
      <div className="mb-5 grid gap-3">
        {visible.map((client) => (
          <Link key={client.id} href={`/practitioner/clients/${client.id}`} className="card block p-4 no-underline">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="serif text-2xl">{client.name}</div>
                <div className="text-sm muted">
                  Started {client.startDate} · {client.phone || "No phone"} · {client.email || "No email"}
                </div>
                <div className="mt-2 text-sm">
                  {client.sessionsCompleted} sessions · {client.phoneSessions} phone · {client.inPersonSessions} in person
                </div>
                {client.packageLines?.length ? (
                  <div className="mt-1 text-sm">{client.packageLines.join(" · ")}</div>
                ) : null}
              </div>
              <div className="text-right">
                <div className={client.balanceCents > 0 ? "text-[var(--rose-deep)]" : "text-[var(--sage-deep)]"}>
                  {client.balanceCents > 0 ? `Owes ${formatMoney(client.balanceCents)}` : "Up to date"}
                </div>
                {client.unreadCount ? <div className="chip mt-2">{client.unreadCount} unread</div> : null}
              </div>
            </div>
          </Link>
        ))}
        {clients.length > 0 && visible.length === 0 ? <p className="muted">No clients match</p> : null}
      </div>
      <form className="card grid gap-3 p-5" onSubmit={addClient}>
        <h2 className="serif text-2xl">Add a client</h2>
        <input className="input" placeholder="Name" value={name} onChange={(event) => setName(event.target.value)} required />
        <input className="input" placeholder="Email" value={email} onChange={(event) => setEmail(event.target.value)} />
        <input className="input" placeholder="Phone" value={phone} onChange={(event) => setPhone(event.target.value)} />
        <button className="btn btn-primary" type="submit">
          Save client
        </button>
      </form>
    </PractitionerShell>
  );
}
