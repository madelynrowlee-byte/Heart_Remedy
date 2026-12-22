"use client";

import { useEffect, useState } from "react";
import { api } from "./api";

export function CalendarActions({ bookingId }: { bookingId: string }) {
  const [links, setLinks] = useState<{ google: string; outlook: string; ics: string } | null>(null);

  useEffect(() => {
    api<{ google: string; outlook: string; ics: string }>(`/api/calendar/${bookingId}?links=1`)
      .then(setLinks)
      .catch(() => setLinks(null));
  }, [bookingId]);

  if (!links) return null;

  return (
    <div className="flex flex-wrap gap-2">
      <a className="btn btn-secondary text-sm" href={links.ics}>
        Apple / iCal
      </a>
      <a className="btn btn-secondary text-sm" href={links.google} target="_blank" rel="noreferrer">
        Google Calendar
      </a>
      <a className="btn btn-secondary text-sm" href={links.outlook} target="_blank" rel="noreferrer">
        Outlook
      </a>
    </div>
  );
}
