"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { PractitionerShell } from "@/components/PractitionerShell";
import { api } from "@/components/api";
import { formatMoney } from "@/lib/money";
import { Service } from "@/lib/types";

const empty = {
  id: "",
  name: "",
  description: "",
  kind: "individual" as Service["kind"],
  durationMinutes: 30,
  priceCents: 40,
  sessionCount: 1,
  compareAtCents: "" as string | number,
  allowPhone: true,
  allowInPerson: true,
  enabled: true,
};

export default function ServicesPage() {
  const [services, setServices] = useState<Service[]>([]);
  const [draft, setDraft] = useState(empty);

  const load = useCallback(() => {
    api<{ services: Service[] }>("/api/practitioner?view=services").then((data) => setServices(data.services));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function save(event: FormEvent) {
    event.preventDefault();
    await api("/api/practitioner", {
      method: "POST",
      body: JSON.stringify({
        action: "saveService",
        ...draft,
        priceCents: Math.round(Number(draft.priceCents) * 100),
        compareAtCents: draft.compareAtCents === "" ? null : Math.round(Number(draft.compareAtCents) * 100),
      }),
    });
    setDraft(empty);
    load();
  }

  async function move(index: number, direction: -1 | 1) {
    const next = [...services];
    const target = index + direction;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    await api("/api/practitioner", { method: "POST", body: JSON.stringify({ action: "reorderServices", ids: next.map((item) => item.id) }) });
    load();
  }

  return (
    <PractitionerShell>
      <h1 className="serif mb-2 text-4xl">Pieces & service options</h1>
      <p className="mb-5 muted">Update prices and packages here. Package prices are tentative and can be changed anytime. Client booking uses this list immediately.</p>

      <div className="mb-5 grid gap-3">
        {services.map((service, index) => (
          <article key={service.id} className="card p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <div className="serif text-2xl">{service.name}</div>
                {service.description ? <p className="text-sm muted">{service.description}</p> : null}
                <div className="mt-2 text-sm">
                  {formatMoney(service.priceCents)} · {service.durationMinutes} min · {service.kind}
                  {service.enabled ? "" : " · hidden"}
                </div>
              </div>
              <div className="flex flex-wrap gap-2">
                <button className="btn btn-secondary text-sm" onClick={() => move(index, -1)}>
                  Up
                </button>
                <button className="btn btn-secondary text-sm" onClick={() => move(index, 1)}>
                  Down
                </button>
                <button
                  className="btn btn-secondary text-sm"
                  onClick={() =>
                    setDraft({
                      ...service,
                      priceCents: service.priceCents / 100,
                      compareAtCents: service.compareAtCents == null ? "" : service.compareAtCents / 100,
                    })
                  }
                >
                  Edit
                </button>
                <button
                  className="btn btn-secondary text-sm"
                  onClick={async () => {
                    await api("/api/practitioner", {
                      method: "POST",
                      body: JSON.stringify({ action: "saveService", ...service, enabled: !service.enabled }),
                    });
                    load();
                  }}
                >
                  {service.enabled ? "Disable" : "Enable"}
                </button>
              </div>
            </div>
          </article>
        ))}
      </div>

      <form className="card grid gap-3 p-5" onSubmit={save}>
        <h2 className="serif text-2xl">{draft.id ? "Edit service" : "Add a service"}</h2>
        <input className="input" placeholder="Name" value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} required />
        <textarea className="input" placeholder="Description" value={draft.description} onChange={(event) => setDraft({ ...draft, description: event.target.value })} />
        <div className="grid gap-2 md:grid-cols-3">
          <select className="input" value={draft.kind} onChange={(event) => setDraft({ ...draft, kind: event.target.value as Service["kind"] })}>
            <option value="individual">Individual session</option>
            <option value="package">Package</option>
          </select>
          <input className="input" type="number" value={draft.durationMinutes} onChange={(event) => setDraft({ ...draft, durationMinutes: Number(event.target.value) })} />
          <input className="input" type="number" value={draft.sessionCount} onChange={(event) => setDraft({ ...draft, sessionCount: Number(event.target.value) })} />
          <input className="input" type="number" step="0.01" placeholder="Price in dollars" value={draft.priceCents} onChange={(event) => setDraft({ ...draft, priceCents: Number(event.target.value) })} />
          <input
            className="input"
            type="number"
            step="0.01"
            placeholder="Compare-at dollars"
            value={draft.compareAtCents}
            onChange={(event) => setDraft({ ...draft, compareAtCents: event.target.value })}
          />
        </div>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={draft.allowPhone} onChange={(event) => setDraft({ ...draft, allowPhone: event.target.checked })} />
          Over the phone
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={draft.allowInPerson} onChange={(event) => setDraft({ ...draft, allowInPerson: event.target.checked })} />
          In person
        </label>
        <button className="btn btn-primary" type="submit">
          Save service
        </button>
      </form>
    </PractitionerShell>
  );
}
