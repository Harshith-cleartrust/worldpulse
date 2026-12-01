import { NextResponse, type NextRequest } from "next/server";

/** HTTP Basic auth for /admin (username "admin", password ADMIN_PASSWORD). Swap for real auth when user accounts land. */
export function middleware(req: NextRequest) {
  const pw = process.env.ADMIN_PASSWORD;
  if (!pw) return new NextResponse("Admin is disabled: set ADMIN_PASSWORD.", { status: 503 });
  const h = req.headers.get("authorization") ?? "";
  const [scheme, enc] = h.split(" ");
  if (scheme === "Basic" && enc) {
    const [u, p] = atob(enc).split(":");
    if (u === "admin" && p === pw) return NextResponse.next();
  }
  return new NextResponse("Authentication required", { status: 401, headers: { "WWW-Authenticate": 'Basic realm="World Pulse admin"' } });
}
export const config = { matcher: ["/admin/:path*"] };
