import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import {
  ADMIN_EXPECTED_EMAIL_COOKIE,
  ADMIN_OTP_SESSION_COOKIE,
  revokeCurrentAdminVerifiedSession,
} from "@/lib/admin-otp";

export async function POST() {
  await revokeCurrentAdminVerifiedSession();

  const supabase = await createSupabaseServerClient();
  if (supabase) {
    await supabase.auth.signOut();
  }

  const res = NextResponse.json({ ok: true });
  res.cookies.delete(ADMIN_OTP_SESSION_COOKIE);
  res.cookies.delete(ADMIN_EXPECTED_EMAIL_COOKIE);
  return res;
}
