import { NextResponse } from "next/server";
import { z } from "zod";
import { ADMIN_EXPECTED_EMAIL_COOKIE } from "@/lib/admin-otp";
import { getAllowedAdminEmails, isSupabaseConfigured } from "@/lib/env";
import { isEmailInAdminAllowlist } from "@/lib/admin-otp";

const schema = z.object({
  email: z.string().trim().email("Enter a valid Google email address"),
});

export async function POST(request: Request) {
  if (!isSupabaseConfigured()) {
    return NextResponse.json(
      { error: "Supabase is not configured. Check environment variables and redeploy." },
      { status: 503 }
    );
  }

  const parsed = schema.safeParse(await request.json());
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message || "Invalid email address." },
      { status: 400 }
    );
  }

  const email = parsed.data.email.toLowerCase();
  const allowed = await isEmailInAdminAllowlist(email, getAllowedAdminEmails());
  if (!allowed) {
    return NextResponse.json(
      { error: "This email address is not authorized for Admin Portal access." },
      { status: 403 }
    );
  }

  const res = NextResponse.json({ ok: true, email });
  res.cookies.set(ADMIN_EXPECTED_EMAIL_COOKIE, email, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 600, // 10 minutes
  });
  return res;
}
