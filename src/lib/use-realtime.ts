"use client";

import { useEffect, useRef } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

const LOCAL_SYNC_EVENT = "xover:data-changed";

/**
 * Fires an immediate same-tab sync notification for the given table names.
 * Combined with Supabase Realtime, mutations reflect in <50ms locally and live across devices.
 */
export function emitDataChanged(tables: string[]) {
  if (typeof window === "undefined") return;
  window.dispatchEvent(new CustomEvent(LOCAL_SYNC_EVENT, { detail: { tables } }));
}

/**
 * Subscribes to live Supabase Realtime Postgres changes (with 80ms debounce),
 * reconnect catch-up refetch, same-tab custom events, and tab focus/visibility refresh.
 */
export function useRealtimeTables(tables: string[], onChange: () => void) {
  const cbRef = useRef(onChange);
  cbRef.current = onChange;

  const tablesKey = tables.slice().sort().join(",");

  useEffect(() => {
    const tableSet = new Set(tablesKey ? tablesKey.split(",") : []);
    if (tableSet.size === 0) return;

    let timer: ReturnType<typeof setTimeout> | null = null;
    const schedule = () => {
      if (timer) clearTimeout(timer);
      timer = setTimeout(() => {
        cbRef.current();
      }, 80);
    };

    const supabase = createSupabaseBrowserClient();
    let channel: ReturnType<NonNullable<typeof supabase>["channel"]> | null = null;
    let firstSubscribe = true;

    if (supabase) {
      const channelName = `xover-rt-${Math.random().toString(36).slice(2, 9)}`;
      channel = supabase.channel(channelName);

      for (const table of tableSet) {
        channel = channel.on(
          "postgres_changes",
          { event: "*", schema: "public", table },
          schedule
        );
      }

      channel.subscribe((status: string) => {
        if (status === "SUBSCRIBED") {
          // Catch up any missed updates after a reconnect
          if (firstSubscribe) {
            firstSubscribe = false;
          } else {
            schedule();
          }
        }
      });
    }

    const onLocalSync = (e: Event) => {
      const detail = (e as CustomEvent<{ tables?: string[] }>).detail;
      if (!detail?.tables || detail.tables.some((t) => tableSet.has(t))) {
        schedule();
      }
    };

    const onFocus = () => schedule();
    const onVisible = () => {
      if (document.visibilityState === "visible") schedule();
    };

    window.addEventListener(LOCAL_SYNC_EVENT, onLocalSync);
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      if (timer) clearTimeout(timer);
      window.removeEventListener(LOCAL_SYNC_EVENT, onLocalSync);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisible);
      if (supabase && channel) {
        supabase.removeChannel(channel);
      }
    };
  }, [tablesKey]);
}
