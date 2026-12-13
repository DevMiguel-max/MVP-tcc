"use client";

import { useEffect, useState } from "react";

/** Uma requisição por vez. Cancela respostas pendentes ao trocar a origem ou ocultar a aba. */
export function usePolling<T>(url: string, intervalMs = 2000) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState(false);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    let request: AbortController | undefined;

    async function tick() {
      clearTimeout(timer);
      request?.abort();
      if (document.hidden) return;
      const current = new AbortController();
      request = current;
      const timeout = setTimeout(() => current.abort(), 8000);
      try {
        const res = await fetch(url, { cache: "no-store", signal: current.signal });
        if (!res.ok) throw new Error(String(res.status));
        const json = await res.json();
        if (request === current) {
          setData(json);
          setError(false);
        }
      } catch {
        if (request === current) setError(true);
      } finally {
        clearTimeout(timeout);
        if (request === current && !document.hidden) timer = setTimeout(tick, intervalMs);
      }
    }
    tick();
    document.addEventListener("visibilitychange", tick);
    return () => {
      document.removeEventListener("visibilitychange", tick);
      clearTimeout(timer);
      request?.abort();
      request = undefined;
    };
  }, [url, intervalMs]);

  return { data, error };
}
