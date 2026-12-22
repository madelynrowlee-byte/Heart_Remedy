"use client";

import { useEffect, useRef } from "react";

export function useLive(reload: () => void, intervalMs = 4000) {
  const revision = useRef<number | null>(null);

  useEffect(() => {
    let cancelled = false;
    const tick = async () => {
      try {
        const response = await fetch("/api/sync");
        const data = await response.json();
        if (cancelled) return;
        if (revision.current == null) {
          revision.current = data.revision;
          return;
        }
        if (data.revision !== revision.current) {
          revision.current = data.revision;
          reload();
        }
      } catch {
        // Keep the current screen if a poll misses.
      }
    };
    const id = window.setInterval(tick, intervalMs);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [reload, intervalMs]);
}
