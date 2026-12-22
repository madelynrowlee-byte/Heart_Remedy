"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { PractitionerShell } from "@/components/PractitionerShell";
import { api } from "@/components/api";
import { useLive } from "@/components/useLive";
import { ClientSummary, Message } from "@/lib/types";

export default function PractitionerMessagesPage() {
  const [threads, setThreads] = useState<{ client: ClientSummary; messages: Message[] }[]>([]);

  const load = useCallback(() => {
    api<{ threads: { client: ClientSummary; messages: Message[] }[] }>("/api/practitioner?view=messages").then((data) =>
      setThreads(data.threads),
    );
  }, []);

  useEffect(() => {
    load();
  }, [load]);
  useLive(load);

  return (
    <PractitionerShell>
      <h1 className="serif mb-2 text-4xl">Messages</h1>
      <p className="mb-5 muted">When a client writes through the app, it appears here and in your alerts.</p>
      <div className="grid gap-3">
        {threads.map((thread) => (
          <Link key={thread.client.id} href={`/practitioner/clients/${thread.client.id}`} className="card block p-4 no-underline">
            <div className="flex items-center justify-between gap-3">
              <div className="serif text-2xl">{thread.client.name}</div>
              {thread.client.unreadCount ? <span className="chip">{thread.client.unreadCount} new</span> : null}
            </div>
            <p className="mt-2 text-sm muted">{thread.messages.at(-1)?.body ?? "No messages yet."}</p>
          </Link>
        ))}
      </div>
    </PractitionerShell>
  );
}
