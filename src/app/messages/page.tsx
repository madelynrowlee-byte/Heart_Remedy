"use client";

import Link from "next/link";
import { FormEvent, useCallback, useEffect, useState } from "react";
import { ClientShell } from "@/components/ClientShell";
import { api } from "@/components/api";
import { useLive } from "@/components/useLive";
import { Message } from "@/lib/types";

export default function MessagesPage() {
  const [messages, setMessages] = useState<Message[]>([]);
  const [body, setBody] = useState("");
  const [error, setError] = useState("");

  const load = useCallback(() => {
    api<{ messages: Message[] }>("/api/client")
      .then((data) => setMessages(data.messages))
      .catch((err) => setError(err instanceof Error ? err.message : "Please sign in."));
  }, []);

  useEffect(() => {
    load();
  }, [load]);
  useLive(load);

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    await api("/api/client", { method: "POST", body: JSON.stringify({ action: "sendMessage", body }) });
    setBody("");
    load();
  }

  if (error) {
    return (
      <ClientShell>
        <section className="card p-6">
          <h1 className="serif text-4xl">Messages</h1>
          <p className="my-3 muted">{error}</p>
          <Link href="/signin" className="btn btn-primary">
            Client sign in
          </Link>
        </section>
      </ClientShell>
    );
  }

  return (
    <ClientShell>
      <h1 className="serif mb-2 text-4xl">Messages</h1>
      <p className="mb-5 muted">Write Madelyn here. She also prefers a text for anything urgent.</p>
      <section className="card mb-4 grid max-h-[28rem] gap-3 overflow-y-auto p-5">
        {messages.map((message) => (
          <div
            key={message.id}
            className={`max-w-[85%] rounded-2xl px-4 py-3 ${
              message.sender === "client" ? "ml-auto bg-[var(--blush)]" : "bg-white"
            }`}
          >
            <div className="text-xs uppercase tracking-[0.14em] muted">{message.sender === "client" ? "You" : "Madelyn"}</div>
            <p>{message.body}</p>
          </div>
        ))}
        {!messages.length ? <p className="muted">No messages yet. Say hello whenever you like.</p> : null}
      </section>
      <form className="card flex flex-col gap-3 p-4 md:flex-row" onSubmit={onSubmit}>
        <input className="input flex-1" value={body} onChange={(event) => setBody(event.target.value)} placeholder="Write a note to Madelyn" />
        <button className="btn btn-primary" type="submit">
          Send
        </button>
      </form>
    </ClientShell>
  );
}
