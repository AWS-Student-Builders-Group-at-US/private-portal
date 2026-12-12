// Pure helpers that map a calendar entry to a Google Calendar event.

import { normalizeEmail } from "@/features/members/common-account-logic";

export const MEETING_TIME_ZONE = "Europe/Madrid";

export type MeetingInput = {
  title: string;
  notes: string | null;
  starts_at: string;
  ends_at: string;
};

export type Attendee = { email: string };

// Every member except the organizer (the common account), lowercased, unique.
export function buildAttendees(memberEmails: string[], commonEmail: string | null): Attendee[] {
  const common = normalizeEmail(commonEmail);
  const seen = new Set<string>();
  const attendees: Attendee[] = [];
  for (const raw of memberEmails) {
    const email = normalizeEmail(raw);
    if (!email || email === common || seen.has(email)) continue;
    seen.add(email);
    attendees.push({ email });
  }
  return attendees;
}

// `requestId` asks Google to attach a new Meet conference (create only).
export function buildEventBody(
  meeting: MeetingInput,
  attendees: Attendee[],
  options: { requestId?: string } = {},
) {
  return {
    summary: meeting.title,
    description: meeting.notes ?? "",
    start: { dateTime: meeting.starts_at, timeZone: MEETING_TIME_ZONE },
    end: { dateTime: meeting.ends_at, timeZone: MEETING_TIME_ZONE },
    attendees,
    ...(options.requestId
      ? {
          conferenceData: {
            createRequest: {
              requestId: options.requestId,
              conferenceSolutionKey: { type: "hangoutsMeet" },
            },
          },
        }
      : {}),
  };
}

export type SyncAction = "create" | "update" | "delete" | "none";

// What to do in Google given the entry's state after a save. A group meeting
// that sends invitations creates its event when it has none (new, switched on,
// or a previous Google failure) and updates it otherwise; switching
// invitations off, or turning the flag off, cancels the event.
export function planSync({
  isGroupMeeting,
  sendInvites,
  googleEventId,
}: {
  isGroupMeeting: boolean;
  sendInvites: boolean;
  googleEventId: string | null;
}): SyncAction {
  if (isGroupMeeting && sendInvites) return googleEventId ? "update" : "create";
  return googleEventId ? "delete" : "none";
}
