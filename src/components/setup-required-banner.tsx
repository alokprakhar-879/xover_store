import { ShieldAlert, Database, Terminal } from "lucide-react";

export function SetupRequiredBanner({ title }: { title?: string }) {
  return (
    <div className="min-h-screen bg-[#f4f6fa] flex items-center justify-center p-4">
      <div className="max-w-xl w-full bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
        <div className="bg-[#0f2042] px-6 py-5 text-white flex items-center gap-3">
          <div className="h-10 w-10 rounded-xl bg-amber-500/20 border border-amber-400/30 flex items-center justify-center">
            <ShieldAlert className="h-5 w-5 text-amber-300" />
          </div>
          <div>
            <h1 className="font-bold text-base tracking-tight">
              {title || "XOVER UNIFORM STORE — Setup Required"}
            </h1>
            <p className="text-xs text-blue-200/90">
              Connect your Supabase PostgreSQL database to activate live operations.
            </p>
          </div>
        </div>
        <div className="p-6 space-y-4 text-sm text-slate-700">
          <div className="flex items-start gap-3 rounded-lg bg-slate-50 border border-slate-200 p-3.5">
            <Terminal className="h-4 w-4 text-blue-700 mt-0.5 shrink-0" />
            <div>
              <p className="font-semibold text-slate-900">1. Configure Environment Variables</p>
              <p className="text-xs text-slate-600 mt-1">
                Copy <code className="bg-slate-200/70 px-1.5 py-0.5 rounded font-mono text-[11px]">.env.example</code> to{" "}
                <code className="bg-slate-200/70 px-1.5 py-0.5 rounded font-mono text-[11px]">.env.local</code> and fill in{" "}
                <code className="font-mono text-[11px]">NEXT_PUBLIC_SUPABASE_URL</code>,{" "}
                <code className="font-mono text-[11px]">NEXT_PUBLIC_SUPABASE_ANON_KEY</code>,{" "}
                <code className="font-mono text-[11px]">SUPABASE_SERVICE_ROLE_KEY</code>, and{" "}
                <code className="font-mono text-[11px]">ADMIN_ALLOWED_EMAILS</code>.
              </p>
            </div>
          </div>

          <div className="flex items-start gap-3 rounded-lg bg-slate-50 border border-slate-200 p-3.5">
            <Database className="h-4 w-4 text-blue-700 mt-0.5 shrink-0" />
            <div>
              <p className="font-semibold text-slate-900">2. Run SQL Migrations & Seed</p>
              <p className="text-xs text-slate-600 mt-1">
                Execute in your Supabase SQL Editor in order:
              </p>
              <ul className="mt-1.5 space-y-1 font-mono text-[11px] text-slate-800 list-disc list-inside">
                <li>supabase/migrations/001_initial_schema.sql</li>
                <li>supabase/migrations/002_rls_policies.sql</li>
                <li>supabase/migrations/003_rpc_functions.sql</li>
                <li>supabase/seed.sql</li>
              </ul>
            </div>
          </div>

          <p className="text-xs text-slate-500">
            See <code className="font-mono text-[11px]">README.md</code> for Google OAuth callback setup and Vercel deployment steps.
          </p>
        </div>
      </div>
    </div>
  );
}
