"use client";

import { useEffect, useRef } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

/**
 * Subscribes to live Supabase Realtime Postgres changes on specified tables
 * so Admin and Shopkeeper dashboards update stock, sales, and payments instantly.
 */
export function useRealtimeTables(tables: string[], onChange: () => void) {
  const cbRef = useRef(onChange);
  cbRef.current = onChange;

  useEffect(() => {
    const supabase = createSupabaseBrowserClient();
    if (!supabase || tables.length === 0) return;

    const channelName = `xover-rt-${tables.join("-")}-${Math.random().toString(36).slice(2, 7)}`;
    let channel = supabase.channel(channelName);

    for (const table of tables) {
      channel = channel.on(
        "postgres_changes",
        { event: "*", schema: "public", table },
        () => {
          cbRef.current();
        }
      );
    }

    channel.subscribe();

    // Also refresh whenever user returns to this tab (recovers from sleeping mobile WebSockets)
    const onFocus = () => cbRef.current();
    const onVisible = () => {
      if (document.visibilityState === "visible") cbRef.current();
    };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisible);
      supabase.removeChannel(channel);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tables.join(",")]);
}
