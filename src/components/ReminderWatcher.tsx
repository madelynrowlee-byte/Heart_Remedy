"use client";

import { useEffect } from "react";

type Booking = {
  id: string;
  startsAt: string;
  status: string;
  reminderOffsets: number[];
  localDate: string;
  localTime: string;
};

export function ReminderWatcher({ bookings }: { bookings: Booking[] }) {
  useEffect(() => {
    if (!("Notification" in window)) return;
    const timers: number[] = [];

    const schedule = async () => {
      if (Notification.permission === "default") {
        await Notification.requestPermission().catch(() => undefined);
      }
      if (Notification.permission !== "granted") return;

      const now = Date.now();
      for (const booking of bookings.filter((item) => item.status === "scheduled")) {
        for (const minutes of booking.reminderOffsets) {
          const fireAt = new Date(booking.startsAt).getTime() - minutes * 60 * 1000;
          const delay = fireAt - now;
          if (delay <= 0 || delay > 1000 * 60 * 60 * 36) continue;
          const key = `hr-reminder-${booking.id}-${minutes}`;
          if (sessionStorage.getItem(key)) continue;
          const timer = window.setTimeout(() => {
            sessionStorage.setItem(key, "1");
            const title = "Heart Remedy reminder";
            const body =
              minutes >= 1440
                ? "Your Emotion Code session is tomorrow."
                : minutes >= 60
                  ? "Your Emotion Code session begins in about an hour."
                  : "Your Emotion Code session begins in 15 minutes.";
            if (navigator.serviceWorker?.controller) {
              navigator.serviceWorker.ready.then((registration) => {
                registration.showNotification(title, { body, data: { url: "/history" } });
              });
            } else {
              new Notification(title, { body });
            }
          }, delay);
          timers.push(timer);
        }
      }
    };

    void schedule();
    return () => timers.forEach((timer) => window.clearTimeout(timer));
  }, [bookings]);

  return null;
}
