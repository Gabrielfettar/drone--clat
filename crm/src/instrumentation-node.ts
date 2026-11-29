import { startOutreachScheduler } from "./lib/scheduler";

// Built-in outreach scheduler (inbox sync, warm-up, campaigns) for the production server.
if (process.env.NODE_ENV === "production" && process.env.OUTREACH_SCHEDULER !== "off") {
  startOutreachScheduler();
}
