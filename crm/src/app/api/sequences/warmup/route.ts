import { POST as runCycle } from "../run/route";

export const maxDuration = 300;

/** Kept for existing cron jobs: warm-up now runs inside the global outreach cycle. */
export const POST = runCycle;
