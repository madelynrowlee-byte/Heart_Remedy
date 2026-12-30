"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { ReactNode, useEffect, useState } from "react";
import { api } from "./api";

const links = [
  { href: "/practitioner", label: "Dashboard" },
  { href: "/practitioner/availability", label: "Availability" },
  { href: "/practitioner/services", label: "Services" },
  { href: "/practitioner/clients", label: "Clients" },
  { href: "/practitioner/messages", label: "Messages" },
  { href: "/practitioner/settings", label: "Settings" },
];

export function PractitionerShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [ready, setReady] = useState(false);
  const [unread, setUnread] = useState(0);

  useEffect(() => {
    api<{ practitioner: boolean; pinMustChange?: boolean }>("/api/auth")
      .then((data) => {
        if (!data.practitioner) router.replace("/practitioner/login");
        else if (data.pinMustChange && pathname !== "/practitioner/settings") router.replace("/practitioner/settings");
        else setReady(true);
      })
      .catch(() => router.replace("/practitioner/login"));
  }, [router, pathname]);

  useEffect(() => {
    if (!ready) return;
    api<{ unreadNotifications: number }>("/api/practitioner?view=dashboard")
      .then((data) => setUnread(data.unreadNotifications))
      .catch(() => undefined);
  }, [ready, pathname]);

  if (!ready) {
    return <div className="page-shell py-16 text-center muted">Opening Madelyn&apos;s studio...</div>;
  }

  return (
    <div className="min-h-screen">
      <header className="page-shell flex flex-wrap items-center justify-between gap-3 py-4">
        <div>
          <div className="serif text-3xl">Heart Remedy</div>
          <div className="text-sm muted">Practitioner view · Madelyn Rowley</div>
        </div>
        <div className="flex items-center gap-2">
          <Link href="/practitioner/notifications" className="btn btn-gold text-sm">
            Alerts{unread ? ` · ${unread}` : ""}
          </Link>
          <Link href="/" className="btn btn-secondary text-sm">
            Client view
          </Link>
          <button
            className="btn btn-secondary text-sm"
            onClick={async () => {
              await api("/api/auth", { method: "POST", body: JSON.stringify({ action: "logout", role: "practitioner" }) });
              router.replace("/practitioner/login");
            }}
          >
            Sign out
          </button>
        </div>
      </header>
      <div className="page-shell grid gap-5 pb-10 lg:grid-cols-[220px_1fr]">
        <aside className="card h-fit p-3">
          <nav className="grid gap-1">
            {links.map((link) => (
              <Link
                key={link.href}
                href={link.href}
                className={`rounded-2xl px-3 py-2 text-sm no-underline ${
                  pathname === link.href ? "bg-[var(--blush)] text-[var(--rose-deep)]" : "text-[var(--muted)]"
                }`}
              >
                {link.label}
              </Link>
            ))}
          </nav>
        </aside>
        <section>{children}</section>
      </div>
    </div>
  );
}
