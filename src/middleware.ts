import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

export async function middleware(request: NextRequest) {
  let response = NextResponse.next({ request });

  const url = (process.env.NEXT_PUBLIC_SUPABASE_URL ?? "").trim().replace(/\/+$/, "");
  const anon = (process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ?? "").trim();
  const configured = Boolean(
    url &&
      anon &&
      url.startsWith("https://") &&
      !url.includes("YOUR_PROJECT_REF") &&
      !url.includes("supabase.com/dashboard") &&
      !anon.includes("YOUR_SUPABASE_ANON_KEY")
  );

  if (!configured) {
    return response;
  }

  const supabase = createServerClient(url, anon, {
    cookies: {
      getAll() {
        return request.cookies.getAll();
      },
      setAll(cookiesToSet: Array<{ name: string; value: string; options?: Record<string, unknown> }>) {
        cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
        response = NextResponse.next({ request });
        cookiesToSet.forEach(({ name, value, options }) =>
          response.cookies.set(name, value, options)
        );
      },
    },
  });

  const {
    data: { user },
  } = await supabase.auth.getUser();

  const pathname = request.nextUrl.pathname;

  // Protect Admin Dashboard routes strictly (redirect to /admin-access)
  if ((pathname === "/admin" || pathname.startsWith("/admin/")) && !user) {
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = "/admin-access";
    return NextResponse.redirect(redirectUrl);
  }

  // Protect OTP verification screen (must have Google OAuth session)
  if (pathname === "/admin-access/verify-otp" && !user) {
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = "/admin-access";
    return NextResponse.redirect(redirectUrl);
  }

  // Protect Shopkeeper routes strictly (redirect to / Shopkeeper login)
  if ((pathname === "/shopkeeper" || pathname.startsWith("/shopkeeper/")) && !user) {
    const redirectUrl = request.nextUrl.clone();
    redirectUrl.pathname = "/";
    return NextResponse.redirect(redirectUrl);
  }

  return response;
}

export const config = {
  matcher: ["/admin/:path*", "/admin-access/verify-otp", "/shopkeeper/:path*", "/login/:path*"],
};
