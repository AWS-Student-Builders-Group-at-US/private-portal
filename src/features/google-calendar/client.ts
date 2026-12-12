import type { GoogleCalendarConfig } from "./config";

// Google Calendar v3 REST client for the common account's primary calendar,
// authenticated with an OAuth refresh token. Plain fetch, no googleapis.
// Server-only by use (imported only from sync.ts); never put tokens or
// response bodies in error messages.

const TOKEN_URL = "https://oauth2.googleapis.com/token";
const EVENTS_URL = "https://www.googleapis.com/calendar/v3/calendars/primary/events";
const TIMEOUT_MS = 10_000;

export class GoogleCalendarError extends Error {
  override name = "GoogleCalendarError";
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
  }
}

export type CreatedEvent = { eventId: string; meetUrl: string | null };

type EventResponse = {
  id?: string;
  hangoutLink?: string;
  conferenceData?: { entryPoints?: { entryPointType?: string; uri?: string }[] };
};

function meetUrlOf(event: EventResponse): string | null {
  if (event.hangoutLink) return event.hangoutLink;
  const video = event.conferenceData?.entryPoints?.find((p) => p.entryPointType === "video");
  return video?.uri ?? null;
}

export function createGoogleCalendarClient(
  config: GoogleCalendarConfig,
  fetchImpl: typeof fetch = fetch,
) {
  let token: { value: string; expiresAt: number } | null = null;

  async function call(url: string, init: RequestInit): Promise<Response> {
    try {
      return await fetchImpl(url, { ...init, signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch {
      throw new GoogleCalendarError("Google Calendar request failed (network or timeout).");
    }
  }

  async function accessToken(): Promise<string> {
    if (token && token.expiresAt - 60_000 > Date.now()) return token.value;
    const response = await call(TOKEN_URL, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "refresh_token",
        client_id: config.clientId,
        client_secret: config.clientSecret,
        refresh_token: config.refreshToken,
      }).toString(),
    });
    if (!response.ok) {
      throw new GoogleCalendarError(
        `Google rejected the refresh token (${response.status}).`,
        response.status,
      );
    }
    const data = (await response.json()) as { access_token?: string; expires_in?: number };
    if (!data.access_token) throw new GoogleCalendarError("Google returned no access token.");
    token = {
      value: data.access_token,
      expiresAt: Date.now() + (data.expires_in ?? 3600) * 1000,
    };
    return token.value;
  }

  async function request(url: string, method: string, body?: unknown): Promise<Response> {
    const bearer = await accessToken();
    return call(url, {
      method,
      headers: {
        authorization: `Bearer ${bearer}`,
        ...(body === undefined ? {} : { "content-type": "application/json" }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  }

  function fail(action: string, response: Response): never {
    throw new GoogleCalendarError(
      `Google Calendar ${action} failed (${response.status}).`,
      response.status,
    );
  }

  return {
    // Creates the event with a Meet conference and emails the invitations.
    async createEvent(body: unknown): Promise<CreatedEvent> {
      const response = await request(
        `${EVENTS_URL}?conferenceDataVersion=1&sendUpdates=all`,
        "POST",
        body,
      );
      if (!response.ok) fail("create", response);
      const event = (await response.json()) as EventResponse;
      if (!event.id) throw new GoogleCalendarError("Google returned no event id.");
      return { eventId: event.id, meetUrl: meetUrlOf(event) };
    },
    async updateEvent(eventId: string, body: unknown): Promise<CreatedEvent> {
      const response = await request(
        `${EVENTS_URL}/${encodeURIComponent(eventId)}?conferenceDataVersion=1&sendUpdates=all`,
        "PATCH",
        body,
      );
      if (!response.ok) fail("update", response);
      const event = (await response.json()) as EventResponse;
      return { eventId, meetUrl: meetUrlOf(event) };
    },
    // Cancels the event (attendees are notified). Already gone counts as done.
    async deleteEvent(eventId: string): Promise<void> {
      const response = await request(
        `${EVENTS_URL}/${encodeURIComponent(eventId)}?sendUpdates=all`,
        "DELETE",
      );
      if (response.status === 404 || response.status === 410) return;
      if (!response.ok) fail("delete", response);
    },
  };
}
