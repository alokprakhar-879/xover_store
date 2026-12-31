import { NextResponse } from "next/server";
import { getSessionUser } from "@/lib/auth";
import { isSupabaseConfigured } from "@/lib/env";

export async function GET() {
  if (!isSupabaseConfigured()) {
    return NextResponse.json({ configured: false, user: null });
  }
  const user = await getSessionUser();
  return NextResponse.json({ configured: true, user });
}
