-- Google Meet link and Google Calendar event id for group meetings.
--
-- Both columns are written only by the server with the secret key after it
-- creates the Google Calendar event (members have no UPDATE grant on them, so
-- they cannot forge a link). `google_event_id` is not returned by the function (the owner can still
-- read it on their own row through the existing select policy);
-- `meet_url` is returned by public.list_calendar_entries().
--
-- Backward compatible: nullable columns, and the function gains one trailing
-- column (old code ignores it). The function is dropped and recreated in the
-- same transaction because its return type changes.

alter table public.calendar_entries
  add column if not exists meet_url text
    check (meet_url is null or char_length(meet_url) <= 500),
  add column if not exists google_event_id text
    check (google_event_id is null or char_length(google_event_id) <= 200);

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
