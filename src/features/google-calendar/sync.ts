import "server-only";
import { randomUUID } from "node:crypto";
import { getCommonAccountEmail } from "@/features/members/common-account";
import { createAdminClient } from "@/lib/supabase/admin";
import { createGoogleCalendarClient } from "./client";
import { readGoogleCalendarConfig } from "./config";
import { syncEntry, type EntryRow, type SyncStore } from "./sync-core";

// Creates, updates or cancels the Google Calendar event (with a Meet link) of
// a group meeting, as the common account. The secret key is used only to read
// the members' emails and the entry's Google columns, and to write those two
// columns back (members cannot write them). Callers must have already proven
// ownership with the user's session (RLS) before calling.
//
// Never throws: a missing config is a silent no-op (returns null) and any
// failure is logged without credentials, emails or response bodies and comes
// back as a user-facing warning.

export const MEET_WARNING =
  "La reunión se guardó, pero no se pudo crear o actualizar la videollamada de Google Meet.";

function adminStore(): SyncStore {
  const admin = createAdminClient();
  return {
    async getEntry(id) {
      const { data, error } = await admin
        .from("calendar_entries")
        .select("id, title, notes, starts_at, ends_at, is_group_meeting, send_invites, google_event_id, meet_url")
        .eq("id", id)
        .maybeSingle();
      if (error) throw new Error("Could not read the calendar entry.");
      return (data as EntryRow | null) ?? null;
    },
    async listMemberEmails() {
      const { data, error } = await admin.from("members").select("email");
      if (error) throw new Error("Could not read the members.");
      return (data ?? []).map((row: { email: string }) => row.email);
    },
    async saveGoogleLink(id, link) {
      const { error } = await admin
        .from("calendar_entries")
        .update({ google_event_id: link?.eventId ?? null, meet_url: link?.meetUrl ?? null })
        .eq("id", id);
      if (error) throw new Error("Could not store the Google link.");
    },
  };
}

function logFailure(error: unknown) {
  const status = (error as { status?: number }).status;
  console.error("[google-calendar] sync failed", {
    name: error instanceof Error ? error.name : "unknown",
    status,
  });
}

// After inserting or updating an entry (and for the on/off toggle).
export async function syncMeetingEvent(entryId: string): Promise<string | null> {
  const config = readGoogleCalendarConfig(process.env);
  if (!config) return null;
  try {
    await syncEntry({
      store: adminStore(),
      api: createGoogleCalendarClient(config),
      commonEmail: getCommonAccountEmail(),
      entryId,
      requestId: randomUUID(),
    });
    return null;
  } catch (error) {
    logFailure(error);
    return MEET_WARNING;
  }
}

// Cancels the Google event of an entry that was just deleted.
export async function cancelMeetingEvent(googleEventId: string | null): Promise<void> {
  const config = readGoogleCalendarConfig(process.env);
  if (!config || !googleEventId) return;
  try {
    await createGoogleCalendarClient(config).deleteEvent(googleEventId);
  } catch (error) {
    logFailure(error);
  }
}
