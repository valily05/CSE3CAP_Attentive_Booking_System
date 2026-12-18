import { NextResponse, type NextRequest } from "next/server";

// An optimistic check only: signed-out visitors go to sign in first.
// Real authorization happens in the API on every request.
export function proxy(request: NextRequest) {
  if (!request.cookies.has("cc_session") && !request.cookies.getAll().some(cookie => /^cc_session_t_[a-f0-9]{32}$/.test(cookie.name))) {
    const url = new URL("/signin", request.url);
    url.searchParams.set("next", request.nextUrl.pathname);
    return NextResponse.redirect(url);
  }
  return NextResponse.next();
}

export const config = {
  matcher: ["/schedule", "/hours", "/admin/:path*"],
};
