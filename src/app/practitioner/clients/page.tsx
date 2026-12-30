"use client";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useState } from "react";
import { PractitionerShell } from "@/components/PractitionerShell";
import { api } from "@/components/api";
import { useLive } from "@/components/useLive";
import { formatMoney } from "@/lib/money";
import { ClientSummary } from "@/lib/types";

export default function ClientsPage() {
  const [clients, setClients] = useState<ClientSummary[]>([]);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");

  const load = useCallback(() => {
    api<{ clients: ClientSummary[] }>("/api/practitioner?view=clients").then((data) => setClients(data.clients));
  }, []);

  useEffect(() => {
    load();
  }, [load]);
  useLive(load);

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
      <div className="mb-5 grid gap-3">
        {clients.map((client) => (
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
