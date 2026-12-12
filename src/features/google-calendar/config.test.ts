import { describe, expect, it } from "vitest";
import { readGoogleCalendarConfig } from "./config";

const full = {
  GOOGLE_OAUTH_CLIENT_ID: " id ",
  GOOGLE_OAUTH_CLIENT_SECRET: "secret",
  GOOGLE_CALENDAR_REFRESH_TOKEN: "refresh",
};

describe("readGoogleCalendarConfig", () => {
  it("returns the trimmed config when all three variables are set", () => {
    expect(readGoogleCalendarConfig(full)).toEqual({
      clientId: "id",
      clientSecret: "secret",
      refreshToken: "refresh",
    });
  });

  it("returns null when any variable is missing or blank", () => {
    expect(readGoogleCalendarConfig({})).toBeNull();
    expect(readGoogleCalendarConfig({ ...full, GOOGLE_CALENDAR_REFRESH_TOKEN: "  " })).toBeNull();
    expect(readGoogleCalendarConfig({ ...full, GOOGLE_OAUTH_CLIENT_SECRET: undefined })).toBeNull();
  });
});
