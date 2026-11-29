import { NextResponse } from "next/server";
import { runOutreachCycle } from "@/lib/scheduler";

export const maxDuration = 300;

/** Optional external trigger; the app also runs this cycle by itself every 10 minutes. */
export async function POST(req: Request) {
  const secret = process.env.OUTREACH_RUN_SECRET;
  if (!secret || req.headers.get("x-run-secret") !== secret) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }
  return NextResponse.json(await runOutreachCycle());
}
