import { google, calendar_v3 } from "googleapis";
import { prisma } from "@/lib/db";

export const GOOGLE_SCOPES = {
  drive: "https://www.googleapis.com/auth/drive", // lire le Google Sheet des demandes du site + archiver les comptes rendus d'appel
} as const;

const SCOPES = [
  "https://www.googleapis.com/auth/calendar.events",
  "https://www.googleapis.com/auth/calendar.readonly",
  "https://www.googleapis.com/auth/userinfo.email",
  // Google Sheet des demandes de devis et archivage Drive des appels
  GOOGLE_SCOPES.drive,
];

export const hasGoogleScope = (granted: string | null | undefined, scope: string) => Boolean(granted?.split(/\s+/).includes(scope));

function baseUrl() {
  return process.env.NEXTAUTH_URL ?? "http://localhost:3000";
}

export function getOAuth2Client() {
  return new google.auth.OAuth2(
    process.env.GOOGLE_CLIENT_ID,
    process.env.GOOGLE_CLIENT_SECRET,
    `${baseUrl()}/api/google/callback`
  );
}

export function getAuthUrl(state: string) {
  return getOAuth2Client().generateAuthUrl({
    access_type: "offline",
    prompt: "consent",
    scope: SCOPES,
    state,
  });
}

export async function getCalendarClientForUser(userId: string) {
  const oauth2 = await getGoogleAuthForUser(userId);
  return oauth2 ? google.calendar({ version: "v3", auth: oauth2 }) : null;
}

/** OAuth client of a user, refreshing and persisting tokens automatically. */
export async function getGoogleAuthForUser(userId: string) {
  const user = await prisma.user.findUnique({ where: { id: userId } });
  if (!user?.googleRefreshToken) return null;

  const oauth2 = getOAuth2Client();
  oauth2.setCredentials({
    refresh_token: user.googleRefreshToken,
    access_token: user.googleAccessToken ?? undefined,
    expiry_date: user.googleTokenExpiry?.getTime(),
  });

  // Persist refreshed tokens
  oauth2.on("tokens", async (tokens) => {
    await prisma.user.update({
      where: { id: userId },
      data: {
        googleAccessToken: tokens.access_token ?? undefined,
        googleTokenExpiry: tokens.expiry_date
          ? new Date(tokens.expiry_date)
          : undefined,
        ...(tokens.refresh_token
          ? { googleRefreshToken: tokens.refresh_token }
          : {}),
      },
    });
  });

  return oauth2;
}

export async function createMeetEvent(
  calendar: calendar_v3.Calendar,
  params: {
    title: string;
    description?: string;
    startsAt: Date;
    durationMin: number;
    attendeeEmail?: string;
    attendeeName?: string;
  }
) {
  const end = new Date(params.startsAt.getTime() + params.durationMin * 60_000);

  const res = await calendar.events.insert({
    calendarId: "primary",
    conferenceDataVersion: 1,
    sendUpdates: "all",
    requestBody: {
      summary: params.title,
      description: params.description,
      start: { dateTime: params.startsAt.toISOString(), timeZone: "Europe/Paris" },
      end: { dateTime: end.toISOString(), timeZone: "Europe/Paris" },
      attendees: params.attendeeEmail
        ? [
            {
              email: params.attendeeEmail,
              displayName: params.attendeeName,
            },
          ]
        : [],
      conferenceData: {
        createRequest: {
          requestId: `drone-eclat-${Date.now()}-${Math.random().toString(36).slice(2)}`,
          conferenceSolutionKey: { type: "hangoutsMeet" },
        },
      },
      reminders: {
        useDefault: false,
        overrides: [
          { method: "email", minutes: 24 * 60 },
          { method: "popup", minutes: 30 },
        ],
      },
    },
  });

  return {
    eventId: res.data.id ?? null,
    meetLink: res.data.hangoutLink ?? null,
    htmlLink: res.data.htmlLink ?? null,
  };
}

export async function cancelMeetEvent(
  calendar: calendar_v3.Calendar,
  eventId: string
) {
  await calendar.events.delete({
    calendarId: "primary",
    eventId,
    sendUpdates: "all",
  });
}
