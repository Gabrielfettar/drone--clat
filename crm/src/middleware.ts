import { NextResponse } from "next/server";
import { auth } from "@/lib/auth";

const PUBLIC_PATHS = ["/login", "/api/auth", "/api/health", "/api/email-open/",  "/api/sequences/run", "/api/sequences/warmup", "/api/dialer/webhook", "/api/inbound/", "/api/voice/twiml", "/api/voice/dial-done", "/devis/", "/api/public/quotes/", "/_next", "/favicon.ico"];

const FIELD_PATHS = ["/mes-chantiers", "/process-intervention", "/api/my", "/logout"];

export default auth((req) => {
  const { nextUrl } = req;
  const isPublic = PUBLIC_PATHS.some((p) => nextUrl.pathname.startsWith(p));

  if (isPublic) return NextResponse.next();

  if (!req.auth) {
    const url = new URL("/login", nextUrl.origin);
    url.searchParams.set("from", nextUrl.pathname);
    return NextResponse.redirect(url);
  }

  // Équipes terrain / prestataires : uniquement leur espace « Mes chantiers »
  const role = (req.auth.user as { role?: string } | undefined)?.role;
  if (role === "FIELD" && !FIELD_PATHS.some((p) => nextUrl.pathname === p || nextUrl.pathname.startsWith(`${p}/`))) {
    if (nextUrl.pathname.startsWith("/api/")) return NextResponse.json({ error: "Accès refusé" }, { status: 403 });
    return NextResponse.redirect(new URL("/mes-chantiers", nextUrl.origin));
  }

  return NextResponse.next();
});

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)).*)"],
};
