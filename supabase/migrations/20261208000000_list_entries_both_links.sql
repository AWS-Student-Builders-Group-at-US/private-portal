-- list_calendar_entries() must return both links: `meeting_url` (typed by an
-- organizer, from meeting_organizers) and `meet_url` (Google Meet, from
-- calendar_entries_meet). The Meet migration recreated the function from the
-- older definition and dropped `meeting_url`; this restores it.
--
-- Backward compatible: the function is dropped and recreated in this same
-- transaction; existing callers ignore the extra columns.

drop function if exists public.list_calendar_entries(timestamptz, timestamptz);

create function public.list_calendar_entries(p_from timestamptz, p_to timestamptz)
returns table (
  id uuid,
  member_email text,
  title text,
  notes text,
  starts_at timestamptz,
  ends_at timestamptz,
  visibility text,
  is_group_meeting boolean,
  is_own boolean,
  meeting_url text,
  meet_url text
)
language sql
stable
security definer
set search_path = ''
as $$
  with caller as (
    select lower(auth.jwt() ->> 'email') as email
  )
  select
    e.id,
    e.member_email,
    case when e.member_email = c.email or e.visibility = 'details' or e.is_group_meeting
      then e.title end,
    case when e.member_email = c.email or e.visibility = 'details' or e.is_group_meeting
      then e.notes end,
    e.starts_at,
    e.ends_at,
    e.visibility,
    e.is_group_meeting,
    coalesce(e.member_email = c.email, false),
    case when e.member_email = c.email or e.visibility = 'details' or e.is_group_meeting
      then e.meeting_url end,
    case when e.is_group_meeting then e.meet_url end
  from public.calendar_entries e
  cross join caller c
  where public.is_member()
    and p_to > p_from
    and p_to - p_from <= interval '62 days'
    and e.starts_at < p_to
    and e.ends_at > p_from
  order by e.starts_at, e.id;
$$;

revoke execute on function public.list_calendar_entries(timestamptz, timestamptz)
  from public, anon;
grant execute on function public.list_calendar_entries(timestamptz, timestamptz)
  to authenticated;
