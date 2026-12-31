import { NextResponse } from "next/server";
import { dbClientForUser, requireAuth } from "@/lib/auth";

export async function GET(request: Request) {
  const { user, response } = await requireAuth(["admin"]);
  if (response || !user) return response!;

  const { searchParams } = new URL(request.url);
  const action = searchParams.get("action");

  const db = dbClientForUser();
  let query = db
    .from("audit_logs")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(200);

  if (action) query = query.eq("action_type", action);

  const { data, error } = await query;
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  return NextResponse.json({ logs: data ?? [] });
}
