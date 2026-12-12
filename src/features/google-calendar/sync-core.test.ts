import { describe, expect, it, vi } from "vitest";
import { syncEntry, type CalendarApi, type EntryRow, type SyncStore } from "./sync-core";

const base: EntryRow = {
  id: "e1",
  title: "Sync",
  notes: null,
  starts_at: "2026-12-14T17:00:00.000Z",
  ends_at: "2026-12-14T18:00:00.000Z",
  is_group_meeting: true,
  send_invites: true,
  google_event_id: null,
  meet_url: null,
};

function setup(entry: EntryRow | null) {
  const store: SyncStore = {
    getEntry: vi.fn().mockResolvedValue(entry),
    listMemberEmails: vi.fn().mockResolvedValue(["A@x.com", "common@x.com"]),
    saveGoogleLink: vi.fn().mockResolvedValue(undefined),
  };
  const api: CalendarApi = {
    createEvent: vi.fn().mockResolvedValue({ eventId: "g1", meetUrl: "https://meet.google.com/a" }),
    updateEvent: vi.fn().mockResolvedValue({ eventId: "g1", meetUrl: "https://meet.google.com/a" }),
    deleteEvent: vi.fn().mockResolvedValue(undefined),
  };
  const run = () =>
    syncEntry({ store, api, commonEmail: "common@x.com", entryId: "e1", requestId: "req" });
  return { store, api, run };
}

describe("syncEntry", () => {
  it("creates the event, invites members and stores the link", async () => {
    const { store, api, run } = setup(base);
    await run();
    const body = vi.mocked(api.createEvent).mock.calls[0][0] as { attendees: unknown };
    expect(body.attendees).toEqual([{ email: "a@x.com" }]);
    expect(store.saveGoogleLink).toHaveBeenCalledWith("e1", {
      eventId: "g1",
      meetUrl: "https://meet.google.com/a",
    });
  });

  it("updates an existing event and keeps the stored link when Google omits it", async () => {
    const { store, api, run } = setup({
      ...base,
      google_event_id: "g1",
      meet_url: "https://meet.google.com/old",
    });
    vi.mocked(api.updateEvent).mockResolvedValue({ eventId: "g1", meetUrl: null });
    await run();
    expect(api.createEvent).not.toHaveBeenCalled();
    expect(store.saveGoogleLink).toHaveBeenCalledWith("e1", {
      eventId: "g1",
      meetUrl: "https://meet.google.com/old",
    });
  });

  it("cancels the event and clears the link when the flag is turned off", async () => {
    const { store, api, run } = setup({ ...base, is_group_meeting: false, google_event_id: "g1" });
    await run();
    expect(api.deleteEvent).toHaveBeenCalledWith("g1");
    expect(store.saveGoogleLink).toHaveBeenCalledWith("e1", null);
  });

  it("does nothing for a plain entry or a missing row", async () => {
    const plain = setup({ ...base, is_group_meeting: false });
    await plain.run();
    const missing = setup(null);
    await missing.run();
    for (const s of [plain, missing]) {
      expect(s.api.createEvent).not.toHaveBeenCalled();
      expect(s.api.deleteEvent).not.toHaveBeenCalled();
      expect(s.store.saveGoogleLink).not.toHaveBeenCalled();
    }
  });

  it("propagates Google failures without storing anything", async () => {
    const { store, api, run } = setup(base);
    vi.mocked(api.createEvent).mockRejectedValue(new Error("boom"));
    await expect(run()).rejects.toThrow("boom");
    expect(store.saveGoogleLink).not.toHaveBeenCalled();
  });

  it("cancels the event when invitations are switched off", async () => {
    const { store, api, run } = setup({ ...base, send_invites: false, google_event_id: "g1" });
    await run();
    expect(api.deleteEvent).toHaveBeenCalledWith("g1");
    expect(store.saveGoogleLink).toHaveBeenCalledWith("e1", null);
  });
});
