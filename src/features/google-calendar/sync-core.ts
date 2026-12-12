import type { CreatedEvent } from "./client";
import { buildAttendees, buildEventBody, planSync } from "./event";

// Orchestration of one entry <-> Google event sync, with its storage and the
// Calendar API injected so it can be tested without Supabase or Google.

export type EntryRow = {
  id: string;
  title: string;
  notes: string | null;
  starts_at: string;
  ends_at: string;
  is_group_meeting: boolean;
  send_invites: boolean;
  google_event_id: string | null;
  meet_url: string | null;
};

export type SyncStore = {
  getEntry(id: string): Promise<EntryRow | null>;
  listMemberEmails(): Promise<string[]>;
  // null clears both columns.
  saveGoogleLink(id: string, link: { eventId: string; meetUrl: string | null } | null): Promise<void>;
};

export type CalendarApi = {
  createEvent(body: unknown): Promise<CreatedEvent>;
  updateEvent(eventId: string, body: unknown): Promise<CreatedEvent>;
  deleteEvent(eventId: string): Promise<void>;
};

// Brings the Google event in line with the saved entry. Throws when Google or
// storage fails; the caller decides how to report it.
export async function syncEntry({
  store,
  api,
  commonEmail,
  entryId,
  requestId,
}: {
  store: SyncStore;
  api: CalendarApi;
  commonEmail: string | null;
  entryId: string;
  requestId: string;
}): Promise<void> {
  const entry = await store.getEntry(entryId);
  if (!entry) return;
  const action = planSync({
    isGroupMeeting: entry.is_group_meeting,
    sendInvites: entry.send_invites,
    googleEventId: entry.google_event_id,
  });
  if (action === "none") return;

  if (action === "delete") {
    await api.deleteEvent(entry.google_event_id as string);
    await store.saveGoogleLink(entry.id, null);
    return;
  }

  const attendees = buildAttendees(await store.listMemberEmails(), commonEmail);
  if (action === "create") {
    const created = await api.createEvent(buildEventBody(entry, attendees, { requestId }));
    await store.saveGoogleLink(entry.id, created);
    return;
  }
  const updated = await api.updateEvent(
    entry.google_event_id as string,
    buildEventBody(entry, attendees),
  );
  await store.saveGoogleLink(entry.id, {
    eventId: updated.eventId,
    meetUrl: updated.meetUrl ?? entry.meet_url,
  });
}
