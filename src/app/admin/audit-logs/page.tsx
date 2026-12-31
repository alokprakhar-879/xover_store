"use client";

import React, { useEffect, useState } from "react";
import { ShieldCheck, RefreshCw } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { useRealtimeTables } from "@/lib/use-realtime";
import { formatDateTimeIN } from "@/lib/utils";

interface AuditRow {
  id: string;
  actor_name: string;
  actor_role: string;
  action_type: string;
  entity_type: string;
  entity_id: string | null;
  reason: string | null;
  new_value: Record<string, unknown> | null;
  created_at: string;
}

export default function AdminAuditLogsPage() {
  const [logs, setLogs] = useState<AuditRow[]>([]);

  const load = async () => {
    const res = await fetch("/api/audit-logs", { cache: "no-store" });
    if (res.ok) setLogs((await res.json()).logs ?? []);
  };

  useEffect(() => {
    load();
  }, []);

  useRealtimeTables(["audit_logs"], load);

  return (
    <div className="space-y-5">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#0f2042] flex items-center gap-2">
            <ShieldCheck className="h-6 w-6 text-blue-700" />
            Immutable Audit Logs
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Append-only log of stock movements, price updates, sales, UPI verifications, cancellations, and user changes.
          </p>
        </div>
        <Button size="sm" variant="outline" onClick={load}>
          <RefreshCw className="h-3.5 w-3.5" />
          Refresh
        </Button>
      </div>

      <Card>
        <CardContent className="p-0">
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 uppercase tracking-wider">
                <tr>
                  <th className="text-left px-4 py-3 font-semibold">Timestamp (IST)</th>
                  <th className="text-left px-3 py-3 font-semibold">User</th>
                  <th className="text-left px-3 py-3 font-semibold">Action</th>
                  <th className="text-left px-3 py-3 font-semibold">Entity</th>
                  <th className="text-left px-4 py-3 font-semibold">Details / Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {logs.length === 0 ? (
                  <tr><td colSpan={5} className="px-4 py-10 text-center text-slate-400">No audit records yet.</td></tr>
                ) : (
                  logs.map((l) => (
                    <tr key={l.id} className="hover:bg-slate-50/70">
                      <td className="px-4 py-2.5 text-slate-500 tabular-nums whitespace-nowrap">
                        {formatDateTimeIN(l.created_at)}
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="font-semibold text-slate-900">{l.actor_name}</div>
                        <div className="text-[10px] uppercase text-slate-500">{l.actor_role}</div>
                      </td>
                      <td className="px-3 py-2.5">
                        <Badge variant="navy">{l.action_type}</Badge>
                      </td>
                      <td className="px-3 py-2.5 font-mono text-[11px] text-slate-600">{l.entity_type}</td>
                      <td className="px-4 py-2.5 text-slate-600 max-w-md truncate">
                        {l.reason || (l.new_value ? JSON.stringify(l.new_value) : "—")}
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}
