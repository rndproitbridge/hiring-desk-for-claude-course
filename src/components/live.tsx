"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { browserClient } from "@/lib/supabase/browser";

/**
 * Re-reads the page from the server when one of these tables changes. The server does all the
 * reading, so there is one place that decides what a person can see. RLS also filters the events.
 */
export function Live({ tables }: { tables: { table: string; filter?: string }[] }) {
  const router = useRouter();
  const key = JSON.stringify(tables);
  useEffect(() => {
    const supabase = browserClient();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => {
      clearTimeout(timer);
      timer = setTimeout(() => router.refresh(), 120);
    };
    const channel = supabase.channel(`live-${Math.random().toString(36).slice(2)}`);
    for (const t of JSON.parse(key) as { table: string; filter?: string }[]) {
      channel.on("postgres_changes", { event: "*", schema: "public", ...t }, refresh);
    }
    let closed = false;
    supabase.auth.getSession().then(async ({ data }) => {
      if (closed) return;
      if (data.session) await supabase.realtime.setAuth(data.session.access_token);
      // Catch anything that changed while we were connecting
      channel.subscribe((status) => status === "SUBSCRIBED" && refresh());
    });
    window.addEventListener("focus", refresh);
    return () => {
      closed = true;
      clearTimeout(timer);
      window.removeEventListener("focus", refresh);
      supabase.removeChannel(channel);
    };
  }, [key, router]);
  return null;
}
