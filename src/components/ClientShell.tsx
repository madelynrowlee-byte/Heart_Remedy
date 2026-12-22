"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { ReactNode, useEffect, useState } from "react";
import { api } from "./api";

const links = [
  { href: "/", label: "Home" },
  { href: "/book", label: "Book" },
  { href: "/history", label: "History" },
  { href: "/balance", label: "Balance" },
  { href: "/messages", label: "Messages" },
];

export function ClientShell({ children }: { children: ReactNode }) {
  const pathname = usePathname();
  const [name, setName] = useState<string | null>(null);

  useEffect(() => {
    api<{ client: { name: string } | null }>("/api/auth")
      .then((data) => setName(data.client?.name ?? null))
      .catch(() => setName(null));
  }, [pathname]);

  return (
    <div className="min-h-screen pb-4">
      <header className="page-shell flex items-center justify-between gap-3 py-4">
        <Link href="/" className="flex items-center gap-3 no-underline">
          <img src="/icons/icon-192.png" alt="" className="h-11 w-11 rounded-[0.9rem] object-cover" />
          <div>
            <div className="serif text-2xl leading-none">Heart Remedy</div>
            <div className="text-xs tracking-[0.16em] uppercase text-[var(--muted)]">Emotion Code</div>
          </div>
        </Link>
        <nav className="hidden items-center gap-4 md:flex">
          {links.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              className={`text-sm no-underline ${pathname === link.href ? "text-[var(--rose-deep)]" : "text-[var(--muted)]"}`}
            >
              {link.label}
            </Link>
          ))}
          <Link href="/contact" className="text-sm text-[var(--muted)] no-underline">
            Contact
          </Link>
          <Link href={name ? "/history" : "/signin"} className="btn btn-secondary text-sm">
            {name ? name.split(" ")[0] : "Client sign in"}
          </Link>
          <Link href="/practitioner/login" className="text-xs text-[var(--muted)] no-underline">
            Practitioner
          </Link>
        </nav>
      </header>
      <main className="page-shell pb-24 md:pb-12">{children}</main>
      <nav className="bottom-nav md:hidden">
        {links.map((link) => (
          <Link key={link.href} href={link.href} className={pathname === link.href ? "active" : ""}>
            {link.label}
          </Link>
        ))}
      </nav>
    </div>
  );
}
