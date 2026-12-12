import { describe, expect, it } from "vitest";
import { entryFormSchema } from "./schema";

const base = {
  title: " Dentista ",
  date: "2026-11-16",
  start_time: "10:00",
  end_time: "11:30",
  notes: "",
  visibility: "details",
};

describe("entryFormSchema", () => {
  it("turns Madrid date and times into UTC instants", () => {
    const parsed = entryFormSchema.parse(base);
    expect(parsed).toEqual({
      title: "Dentista",
      notes: null,
      starts_at: "2026-11-16T09:00:00.000Z",
      ends_at: "2026-11-16T10:30:00.000Z",
      visibility: "details",
      is_group_meeting: false,
    });
  });

  it("forces 'details' on group meetings", () => {
    const parsed = entryFormSchema.parse({ ...base, visibility: "busy", is_group_meeting: "on", send_invites: "on" });
    expect(parsed.is_group_meeting).toBe(true);
    expect(parsed.visibility).toBe("details");
  });

  it("keeps the meeting link of group meetings only", () => {
    const url = "https://meet.example.com/abc-defg-hij";
    const meeting = entryFormSchema.parse({ ...base, is_group_meeting: "on", send_invites: "on", meeting_url: ` ${url} ` });
    expect(meeting.meeting_url).toBe(url);
    const empty = entryFormSchema.parse({ ...base, is_group_meeting: "on", send_invites: "on", meeting_url: "" });
    expect(empty.meeting_url).toBeNull();
    const personal = entryFormSchema.parse({ ...base, meeting_url: url });
    expect("meeting_url" in personal).toBe(false);
  });

  it("rejects meeting links that are not http(s)", () => {
    for (const meeting_url of ["javascript:alert(1)", "meet.example.com/abc", "ftp://x.y"]) {
      expect(
        entryFormSchema.safeParse({ ...base, is_group_meeting: "on", send_invites: "on", meeting_url }).success,
      ).toBe(false);
    }
  });

  it("keeps busy-only visibility and notes", () => {
    const parsed = entryFormSchema.parse({ ...base, visibility: "busy", notes: " Privado " });
    expect(parsed.visibility).toBe("busy");
    expect(parsed.notes).toBe("Privado");
  });

  it("rejects an end before the start, bad dates and empty titles", () => {
    expect(entryFormSchema.safeParse({ ...base, end_time: "09:00" }).success).toBe(false);
    expect(entryFormSchema.safeParse({ ...base, date: "2026-02-30" }).success).toBe(false);
    expect(entryFormSchema.safeParse({ ...base, start_time: "25:00" }).success).toBe(false);
    expect(entryFormSchema.safeParse({ ...base, title: "  " }).success).toBe(false);
    expect(entryFormSchema.safeParse({ ...base, visibility: "public" }).success).toBe(false);
  });

  it("stores the delivery choices of group meetings only", () => {
    const both = entryFormSchema.parse({
      ...base,
      is_group_meeting: "on",
      send_invites: "on",
      in_shared_calendar: "on",
    });
    expect(both).toMatchObject({ send_invites: true, in_shared_calendar: true });
    const mailOnly = entryFormSchema.parse({ ...base, is_group_meeting: "on", send_invites: "on" });
    expect(mailOnly).toMatchObject({ send_invites: true, in_shared_calendar: false });
    const feedOnly = entryFormSchema.parse({ ...base, is_group_meeting: "on", in_shared_calendar: "on" });
    expect(feedOnly).toMatchObject({ send_invites: false, in_shared_calendar: true });
    const personal = entryFormSchema.parse(base);
    expect("send_invites" in personal).toBe(false);
  });

  it("requires at least one delivery choice for a group meeting", () => {
    const result = entryFormSchema.safeParse({ ...base, is_group_meeting: "on" });
    expect(result.success).toBe(false);
    expect(JSON.stringify(result.error?.issues)).toContain("send_invites");
  });
});
