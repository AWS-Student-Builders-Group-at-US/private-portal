-- How a group meeting reaches people: a Google invitation by email
-- (`send_invites`) and/or the shared iCal calendar (`in_shared_calendar`).
-- At least one must be on. Existing meetings keep both (the old behaviour).
--
-- Backward compatible: new columns with defaults; list_calendar_entries() is
-- dropped and recreated in this same transaction with two more columns.

alter table public.calendar_entries
  add column if not exists send_invites boolean not null default true,
  add column if not exists in_shared_calendar boolean not null default true,
  add constraint calendar_entries_group_meeting_delivery
    check (not is_group_meeting or send_invites or in_shared_calendar);

grant update (send_invites, in_shared_calendar) on public.calendar_entries to authenticated;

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
  meet_url text,
  send_invites boolean,
  in_shared_calendar boolean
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
    case when e.is_group_meeting then e.meet_url end,
    e.send_invites,
    e.in_shared_calendar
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
