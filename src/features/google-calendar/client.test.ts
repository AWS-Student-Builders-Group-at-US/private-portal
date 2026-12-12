import { describe, expect, it, vi } from "vitest";
import { createGoogleCalendarClient, GoogleCalendarError } from "./client";

const config = { clientId: "id", clientSecret: "secret", refreshToken: "refresh" };

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status });
}

function setup(...responses: Response[]) {
  const fetchMock = vi.fn();
  for (const r of responses) fetchMock.mockResolvedValueOnce(r);
  return { fetchMock, client: createGoogleCalendarClient(config, fetchMock as unknown as typeof fetch) };
}

describe("google calendar client", () => {
  it("exchanges the refresh token and creates the event with Meet", async () => {
    const { fetchMock, client } = setup(
      json({ access_token: "tok", expires_in: 3600 }),
      json({ id: "ev1", hangoutLink: "https://meet.google.com/abc-defg-hij" }),
    );
    const result = await client.createEvent({ summary: "x" });
    expect(result).toEqual({ eventId: "ev1", meetUrl: "https://meet.google.com/abc-defg-hij" });

    const [tokenUrl, tokenInit] = fetchMock.mock.calls[0];
    expect(tokenUrl).toBe("https://oauth2.googleapis.com/token");
    const form = new URLSearchParams(tokenInit.body as string);
    expect(form.get("grant_type")).toBe("refresh_token");
    expect(form.get("refresh_token")).toBe("refresh");

    const [url, init] = fetchMock.mock.calls[1];
    expect(url).toContain("/calendars/primary/events?");
    expect(url).toContain("conferenceDataVersion=1");
    expect(url).toContain("sendUpdates=all");
    expect(init.method).toBe("POST");
    expect(init.headers.authorization).toBe("Bearer tok");
  });

  it("falls back to the video entry point when hangoutLink is missing", async () => {
    const { client } = setup(
      json({ access_token: "tok", expires_in: 3600 }),
      json({
        id: "ev1",
        conferenceData: { entryPoints: [{ entryPointType: "video", uri: "https://meet.google.com/z" }] },
      }),
    );
    expect((await client.createEvent({})).meetUrl).toBe("https://meet.google.com/z");
  });

  it("patches an event with sendUpdates=all", async () => {
    const { fetchMock, client } = setup(
      json({ access_token: "tok", expires_in: 3600 }),
      json({ id: "ev1", hangoutLink: "https://meet.google.com/a" }),
    );
    await client.updateEvent("ev 1", { summary: "y" });
    const [url, init] = fetchMock.mock.calls[1];
    expect(url).toContain("/events/ev%201?");
    expect(url).toContain("sendUpdates=all");
    expect(init.method).toBe("PATCH");
  });

  it("treats a missing event as already deleted", async () => {
    const { client } = setup(
      json({ access_token: "tok", expires_in: 3600 }),
      new Response("", { status: 410 }),
    );
    await expect(client.deleteEvent("ev1")).resolves.toBeUndefined();
  });

  it("throws a sanitized error when Google rejects the call", async () => {
    const { client } = setup(
      json({ access_token: "tok", expires_in: 3600 }),
      json({ error: { message: "secret detail" } }, 403),
    );
    const error = await client.createEvent({}).catch((e) => e);
    expect(error).toBeInstanceOf(GoogleCalendarError);
    expect(error.status).toBe(403);
    expect(error.message).not.toContain("secret detail");
  });

  it("throws when the token exchange fails", async () => {
    const { client } = setup(json({ error: "invalid_grant" }, 400));
    await expect(client.deleteEvent("ev1")).rejects.toMatchObject({ name: "GoogleCalendarError" });
  });
});
