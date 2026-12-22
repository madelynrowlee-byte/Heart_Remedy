"use client";

import { useCallback, useEffect, useState } from "react";
import { PractitionerShell } from "@/components/PractitionerShell";
import { api } from "@/components/api";
import { NotificationItem, Settings } from "@/lib/types";

export default function NotificationsPage() {
  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [settings, setSettings] = useState<Settings | null>(null);

  const load = useCallback(() => {
    api<{ notifications: NotificationItem[]; settings: Settings }>("/api/practitioner?view=notifications").then((data) => {
      setNotifications(data.notifications);
      setSettings(data.settings);
    });
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!settings?.notifyBrowser || !("Notification" in window)) return;
    const unread = notifications.find((item) => !item.readAt);
    if (!unread) return;
    if (Notification.permission === "granted") {
      new Notification(unread.title, { body: unread.body });
    }
  }, [notifications, settings]);

  return (
    <PractitionerShell>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <h1 className="serif text-4xl">Notifications</h1>
        <div className="flex gap-2">
          <button
            className="btn btn-secondary"
            onClick={async () => {
              if ("Notification" in window) await Notification.requestPermission();
            }}
          >
            Enable browser alerts
          </button>
          <button
            className="btn btn-primary"
            onClick={async () => {
              await api("/api/practitioner", { method: "POST", body: JSON.stringify({ action: "markNotificationsRead" }) });
              load();
            }}
          >
            Mark all read
          </button>
        </div>
      </div>
      <p className="mb-4 muted">
        Browser and installed-app alerts can notify you when a client messages through Heart Remedy. An optional SMS webhook
        can be added later in Settings when you are ready to connect a texting provider.
      </p>
      <div className="grid gap-3">
        {notifications.map((item) => (
          <article key={item.id} className="card p-4">
            <div className="flex items-center justify-between gap-2">
              <strong>{item.title}</strong>
              {!item.readAt ? <span className="chip">New</span> : null}
            </div>
            <p className="mt-1 text-sm muted">{item.body}</p>
          </article>
        ))}
      </div>
    </PractitionerShell>
  );
}
