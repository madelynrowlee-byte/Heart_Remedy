"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { PractitionerShell } from "@/components/PractitionerShell";
import { SealBadge } from "@/components/SealBadge";
import { api } from "@/components/api";
import { PaymentOption, Settings } from "@/lib/types";

export default function SettingsPage() {
  const [settings, setSettings] = useState<Settings | null>(null);
  const [pin, setPin] = useState("");
  const [saved, setSaved] = useState("");
  const [pinMustChange, setPinMustChange] = useState(false);
  const [storage, setStorage] = useState<{ engine: string; durable: boolean } | null>(null);

  const load = useCallback(() => {
    api<{ settings: Settings; pinMustChange?: boolean; storage?: { engine: string; durable: boolean } }>(
      "/api/practitioner?view=settings",
    ).then((data) => {
      setSettings(data.settings);
      setPinMustChange(Boolean(data.pinMustChange || data.settings.pinMustChange));
      setStorage(data.storage ?? null);
    });
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!settings) return;
    if ((pinMustChange || pin) && pin.trim().length < 6) {
      setSaved("Choose a new passcode with at least 6 characters.");
      return;
    }
    await api("/api/practitioner", {
      method: "POST",
      body: JSON.stringify({ action: "saveSettings", ...settings, pin }),
    });
    setPin("");
    setSaved("Settings saved.");
    load();
  }

  if (!settings) {
    return (
      <PractitionerShell>
        <p className="muted">Loading settings...</p>
      </PractitionerShell>
    );
  }

  function updateOption(index: number, patch: Partial<PaymentOption>) {
    const paymentOptions = settings!.paymentOptions.map((option, optionIndex) =>
      optionIndex === index ? { ...option, ...patch } : option,
    );
    setSettings({ ...settings!, paymentOptions });
  }

  return (
    <PractitionerShell>
      <h1 className="serif mb-4 text-4xl">Settings</h1>
      {pinMustChange ? (
        <section className="card mb-5 p-5">
          <h2 className="serif text-2xl">Change your passcode</h2>
          <p className="mt-2 muted">
            The starter passcode cannot stay in place. Enter a new passcode with at least 6 characters, then save settings.
          </p>
        </section>
      ) : null}
      {storage && !storage.durable ? (
        <section className="card mb-5 p-5">
          <h2 className="serif text-2xl">Connect durable storage</h2>
          <p className="mt-2 muted">
            Bookings, notes, and settings are not permanently saved yet. Connect a Neon Postgres database in Vercel and set
            DATABASE_URL before sharing Heart Remedy with clients.
          </p>
        </section>
      ) : null}
      {storage?.durable ? (
        <p className="mb-4 text-sm muted">Bookings, settings, and uploaded photos are saved to the hosted database.</p>
      ) : null}
      <form className="card mb-5 grid gap-3 p-5" onSubmit={save}>
        <div className="flex items-center gap-4">
          <SealBadge src={settings.sealPath} size={96} />
          <div className="grid gap-2">
            <label className="btn btn-secondary text-sm">
              Upload official seal
              <input
                type="file"
                accept="image/*"
                hidden
                onChange={async (event) => {
                  const file = event.target.files?.[0];
                  if (!file) return;
                  const form = new FormData();
                  form.append("seal", file);
                  await api("/api/practitioner", { method: "POST", body: form });
                  load();
                }}
              />
            </label>
            <button
              type="button"
              className="btn btn-secondary text-sm"
              onClick={async () => {
                await api("/api/practitioner", { method: "POST", body: JSON.stringify({ action: "resetSeal" }) });
                load();
              }}
            >
              Use official seal
            </button>
          </div>
        </div>
        <div className="flex items-center gap-4">
          <img
            src={settings.photoPath || "/profile/madelyn-profile.jpg"}
            alt="Madelyn Rowley"
            className="h-auto w-24 rounded-2xl shadow-md"
          />
          <div className="grid gap-2">
            <label className="btn btn-secondary text-sm">
              Upload profile photo
              <input
                type="file"
                accept="image/*"
                hidden
                onChange={async (event) => {
                  const file = event.target.files?.[0];
                  if (!file) return;
                  const form = new FormData();
                  form.append("photo", file);
                  await api("/api/practitioner", { method: "POST", body: form });
                  load();
                }}
              />
            </label>
            <button
              type="button"
              className="btn btn-secondary text-sm"
              onClick={async () => {
                await api("/api/practitioner", { method: "POST", body: JSON.stringify({ action: "resetPhoto" }) });
                load();
              }}
            >
              Use default photo
            </button>
          </div>
        </div>
        <label className="field">
          <span>Practitioner name</span>
          <input value={settings.practitionerName} onChange={(event) => setSettings({ ...settings, practitionerName: event.target.value })} />
        </label>
        <label className="field">
          <span>Tagline</span>
          <input value={settings.tagline} onChange={(event) => setSettings({ ...settings, tagline: event.target.value })} />
        </label>
        <label className="field">
          <span>Description</span>
          <textarea value={settings.description} onChange={(event) => setSettings({ ...settings, description: event.target.value })} />
        </label>
        <label className="field">
          <span>Phone · text preferred</span>
          <input
            value={settings.phone}
            onChange={(event) => setSettings({ ...settings, phone: event.target.value })}
            placeholder="Your real phone number"
          />
        </label>
        <label className="field">
          <span>Email</span>
          <input
            value={settings.email}
            onChange={(event) => setSettings({ ...settings, email: event.target.value })}
            placeholder="Your real email"
          />
        </label>
        <p className="text-sm muted">
          Phone, email, and service area start with Madelyn&apos;s contact details and stay editable. Placeholder or sample values are replaced by those defaults. Venmo starts with @Madelyn-Rowley-1 and stays editable. Other payment handles stay hidden until you add them.
        </p>
        <label className="field">
          <span>Service area</span>
          <input value={settings.serviceArea} onChange={(event) => setSettings({ ...settings, serviceArea: event.target.value })} />
        </label>
        <label className="field">
          <span>Timezone</span>
          <input value={settings.timezone} onChange={(event) => setSettings({ ...settings, timezone: event.target.value })} />
        </label>
        <label className="field">
          <span>{pinMustChange ? "New passcode · required" : "New passcode"}</span>
          <input
            value={pin}
            onChange={(event) => setPin(event.target.value)}
            type="password"
            autoComplete="new-password"
            placeholder={pinMustChange ? "At least 6 characters" : "Leave blank to keep the current passcode"}
          />
        </label>
        <label className="field">
          <span>Docket key SHA-256</span>
          <input
            value={settings.docketKeySha256}
            onChange={(event) => setSettings({ ...settings, docketKeySha256: event.target.value.trim() })}
            placeholder="64-character hex digest from Docket"
            autoComplete="off"
            spellCheck={false}
          />
          <span className="normal-case tracking-normal">
            Paste only the SHA-256 digest Docket gives you. Heart Remedy never stores the Docket key itself. Leave blank to turn the appointments API off, unless DOCKET_KEY_SHA256 is set on the server.
          </span>
        </label>
        <label className="field">
          <span>Optional SMS / webhook URL</span>
          <input
            value={settings.smsWebhookUrl}
            onChange={(event) => setSettings({ ...settings, smsWebhookUrl: event.target.value })}
            placeholder="https://your-sms-provider.example/webhook"
          />
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={settings.notifyBrowser}
            onChange={(event) => setSettings({ ...settings, notifyBrowser: event.target.checked })}
          />
          Browser and app notifications for client messages
        </label>
        <h2 className="serif mt-2 text-2xl">Payment options</h2>
        {settings.paymentOptions.map((option, index) => (
          <div key={option.id} className="grid gap-2 rounded-2xl bg-white/70 p-3 md:grid-cols-2">
            <input className="input" value={option.label} onChange={(event) => updateOption(index, { label: event.target.value })} />
            <input className="input" value={option.handle} onChange={(event) => updateOption(index, { handle: event.target.value })} />
            <input className="input" value={option.url} onChange={(event) => updateOption(index, { url: event.target.value })} />
            <input className="input" value={option.instructions} onChange={(event) => updateOption(index, { instructions: event.target.value })} />
          </div>
        ))}
        <button className="btn btn-primary" type="submit">
          Save settings
        </button>
        {saved ? <p className="text-sm text-[var(--sage-deep)]">{saved}</p> : null}
      </form>

      <section className="card grid gap-3 p-5">
        <h2 className="serif text-2xl">Sample data</h2>
        <p className="muted">Clear the demo clients when you are ready to use Heart Remedy with real bookings, or restore the sample set to explore again.</p>
        <div className="flex flex-wrap gap-2">
          <button
            className="btn btn-secondary"
            onClick={async () => {
              await api("/api/practitioner", { method: "POST", body: JSON.stringify({ action: "clearSampleData" }) });
              setSaved("Sample clients cleared.");
            }}
          >
            Clear all sample data
          </button>
          <button
            className="btn btn-gold"
            onClick={async () => {
              await api("/api/practitioner", { method: "POST", body: JSON.stringify({ action: "restoreSampleData" }) });
              setSaved("Sample data restored. Your passcode and contact settings were kept.");
            }}
          >
            Restore sample data
          </button>
        </div>
      </section>
    </PractitionerShell>
  );
}
