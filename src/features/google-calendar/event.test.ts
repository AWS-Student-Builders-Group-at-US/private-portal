import { describe, expect, it } from "vitest";
import { buildAttendees, buildEventBody, planSync } from "./event";

const meeting = {
  title: "Weekly sync",
  notes: "Agenda",
  starts_at: "2026-12-14T17:00:00.000Z",
  ends_at: "2026-12-14T18:00:00.000Z",
};

describe("buildAttendees", () => {
  it("normalizes, dedupes and excludes the common account", () => {
    expect(
      buildAttendees(["A@x.com", " a@x.com", "b@x.com", "common@x.com", ""], "Common@x.com"),
    ).toEqual([{ email: "a@x.com" }, { email: "b@x.com" }]);
  });

  it("keeps everyone when the common account is unknown", () => {
    expect(buildAttendees(["a@x.com"], null)).toEqual([{ email: "a@x.com" }]);
  });
});

describe("buildEventBody", () => {
  it("maps the meeting and requests a Meet conference on create", () => {
    const body = buildEventBody(meeting, [{ email: "a@x.com" }], { requestId: "req-1" });
    expect(body).toMatchObject({
      summary: "Weekly sync",
      description: "Agenda",
      start: { dateTime: meeting.starts_at, timeZone: "Europe/Madrid" },
      end: { dateTime: meeting.ends_at, timeZone: "Europe/Madrid" },
      attendees: [{ email: "a@x.com" }],
      conferenceData: {
        createRequest: {
          requestId: "req-1",
          conferenceSolutionKey: { type: "hangoutsMeet" },
        },
      },
    });
  });

  it("omits conferenceData on update and clears empty notes", () => {
    const body = buildEventBody({ ...meeting, notes: null }, []);
    expect(body).not.toHaveProperty("conferenceData");
    expect(body.description).toBe("");
  });
});

describe("planSync", () => {
  it("creates when it is a group meeting without a Google event", () => {
    expect(planSync({ isGroupMeeting: true, sendInvites: true, googleEventId: null })).toBe("create");
  });
  it("updates when it is a group meeting with a Google event", () => {
    expect(planSync({ isGroupMeeting: true, sendInvites: true, googleEventId: "g1" })).toBe("update");
  });
  it("deletes when the flag is off but a Google event exists", () => {
    expect(planSync({ isGroupMeeting: false, sendInvites: true, googleEventId: "g1" })).toBe("delete");
  });
  it("does nothing for a plain entry", () => {
    expect(planSync({ isGroupMeeting: false, sendInvites: true, googleEventId: null })).toBe("none");
  });

  it("cancels or skips Google when invitations are switched off", () => {
    expect(planSync({ isGroupMeeting: true, sendInvites: false, googleEventId: "g1" })).toBe("delete");
    expect(planSync({ isGroupMeeting: true, sendInvites: false, googleEventId: null })).toBe("none");
  });
});
