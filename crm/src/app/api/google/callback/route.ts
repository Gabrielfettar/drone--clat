import { NextResponse } from "next/server";
import { google } from "googleapis";
import { auth } from "@/lib/auth";
import { getOAuth2Client } from "@/lib/google";
import { prisma } from "@/lib/db";

export async function GET(req: Request) {
  const appUrl = process.env.NEXTAUTH_URL ?? new URL(req.url).origin;
  const session = await auth();
  if (!session?.user)
    return NextResponse.redirect(new URL("/login", appUrl));

  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const error = url.searchParams.get("error");
  const state = url.searchParams.get("state");
  const cookieState = req.headers
    .get("cookie")
    ?.split("; ")
    .find((cookie) => cookie.startsWith("google_oauth_state="))
    ?.split("=")[1];
  const settingsUrl = new URL("/settings", appUrl);
  const redirect = (status: "connected" | "error") => {
    settingsUrl.searchParams.set("google", status);
    const response = NextResponse.redirect(settingsUrl);
    response.cookies.delete("google_oauth_state");
    return response;
  };

  if (error || !code || !state || state !== cookieState) return redirect("error");

  try {
    const oauth2 = getOAuth2Client();
    const { tokens } = await oauth2.getToken(code);
    oauth2.setCredentials(tokens);

    const oauth2Api = google.oauth2({ version: "v2", auth: oauth2 });
    const info = await oauth2Api.userinfo.get();

    await prisma.user.update({
      where: { id: session.user.id },
      data: {
        googleRefreshToken: tokens.refresh_token ?? undefined,
        googleAccessToken: tokens.access_token ?? null,
        googleTokenExpiry: tokens.expiry_date
          ? new Date(tokens.expiry_date)
          : null,
        googleEmail: info.data.email ?? null,
        googleScopes: tokens.scope ?? null,
      },
    });

    return redirect("connected");
  } catch {
    return redirect("error");
  }
}
