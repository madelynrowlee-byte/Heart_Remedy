"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { PractitionerShell } from "@/components/PractitionerShell";
import { api } from "@/components/api";
import { AvailabilityOverride, WeeklyWindow } from "@/lib/types";

const days = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

type WindowDraft = { weekday: number; startTime: string; endTime: string };

export default function AvailabilityPage() {
  const [windows, setWindows] = useState<WindowDraft[]>([]);
  const [overrides, setOverrides] = useState<AvailabilityOverride[]>([]);
  const [cutoff, setCutoff] = useState("");
  const [date, setDate] = useState("");
  const [kind, setKind] = useState<"blocked" | "open">("blocked");
  const [startTime, setStartTime] = useState("10:00");
  const [endTime, setEndTime] = useState("14:00");
  const [note, setNote] = useState("");
  const [saved, setSaved] = useState("");

  const load = useCallback(() => {
    api<{ weekly: WeeklyWindow[]; overrides: AvailabilityOverride[]; cutoff: { message: string } }>(
      "/api/practitioner?view=availability",
    ).then((data) => {
      setWindows(data.weekly.map((item) => ({ weekday: item.weekday, startTime: item.startTime, endTime: item.endTime })));
      setOverrides(data.overrides);
      setCutoff(data.cutoff.message);
    });
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function saveWeekly(event: FormEvent) {
    event.preventDefault();
    await api("/api/practitioner", { method: "POST", body: JSON.stringify({ action: "saveWeekly", windows }) });
    setSaved("Weekly hours saved. Clients will see the update right away.");
    load();
  }

  return (
    <PractitionerShell>
      <h1 className="serif mb-2 text-4xl">Availability</h1>
      <div className="mb-4 rounded-2xl bg-[var(--cream)] p-4 text-sm">
        <strong>9:00 PM next-day cutoff.</strong> {cutoff} Clients cannot book tomorrow after 9:00 PM in your timezone.
      </div>

      <form className="card mb-5 grid gap-3 p-5" onSubmit={saveWeekly}>
        <h2 className="serif text-2xl">Weekly hours</h2>
        {windows.map((window, index) => (
          <div key={`${window.weekday}-${index}`} className="grid gap-2 md:grid-cols-[1fr_1fr_1fr_auto]">
            <select
              className="input"
              value={window.weekday}
              onChange={(event) => {
                const next = [...windows];
                next[index] = { ...window, weekday: Number(event.target.value) };
                setWindows(next);
              }}
            >
              {days.map((day, dayIndex) => (
                <option key={day} value={dayIndex}>
                  {day}
                </option>
              ))}
            </select>
            <input
              className="input"
              type="time"
              value={window.startTime}
              onChange={(event) => {
                const next = [...windows];
                next[index] = { ...window, startTime: event.target.value };
                setWindows(next);
              }}
            />
            <input
              className="input"
              type="time"
              value={window.endTime}
              onChange={(event) => {
                const next = [...windows];
                next[index] = { ...window, endTime: event.target.value };
                setWindows(next);
              }}
            />
            <button type="button" className="btn btn-secondary" onClick={() => setWindows(windows.filter((_, itemIndex) => itemIndex !== index))}>
              Remove
            </button>
          </div>
        ))}
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn btn-secondary" onClick={() => setWindows([...windows, { weekday: 1, startTime: "10:00", endTime: "16:00" }])}>
            Add window
          </button>
          <button className="btn btn-primary" type="submit">
            Save weekly hours
          </button>
        </div>
        {saved ? <p className="text-sm text-[var(--sage-deep)]">{saved}</p> : null}
      </form>

      <section className="card grid gap-3 p-5">
        <h2 className="serif text-2xl">Date overrides</h2>
        <div className="grid gap-2 md:grid-cols-2">
          <input className="input" type="date" value={date} onChange={(event) => setDate(event.target.value)} />
          <select className="input" value={kind} onChange={(event) => setKind(event.target.value as "blocked" | "open")}>
            <option value="blocked">Block this date or time</option>
            <option value="open">Open extra hours</option>
          </select>
          <input className="input" type="time" value={startTime} onChange={(event) => setStartTime(event.target.value)} />
          <input className="input" type="time" value={endTime} onChange={(event) => setEndTime(event.target.value)} />
          <input className="input md:col-span-2" placeholder="Optional note" value={note} onChange={(event) => setNote(event.target.value)} />
        </div>
        <button
          className="btn btn-primary"
          onClick={async () => {
            await api("/api/practitioner", {
              method: "POST",
              body: JSON.stringify({ action: "addOverride", date, kind, startTime, endTime, note }),
            });
            load();
          }}
        >
          Save override
        </button>
        <div className="grid gap-2">
          {overrides.map((item) => (
            <div key={item.id} className="flex items-center justify-between rounded-2xl bg-white/70 px-3 py-3 text-sm">
              <div>
                {item.date} · {item.kind} {item.startTime ? `${item.startTime}-${item.endTime}` : "all day"}
                {item.note ? ` · ${item.note}` : ""}
              </div>
              <button
                className="btn btn-secondary text-sm"
                onClick={async () => {
                  await api("/api/practitioner", { method: "POST", body: JSON.stringify({ action: "deleteOverride", id: item.id }) });
                  load();
                }}
              >
                Remove
              </button>
            </div>
          ))}
        </div>
      </section>
    </PractitionerShell>
  );
}
