-- Run in Supabase SQL Editor. No Edge Function deployment is needed.
begin;
create table public.extra_credit_entries (
  id uuid primary key default gen_random_uuid(),
  owner_user_id uuid not null references auth.users(id),
  kind text not null check (kind in ('treadmill','repeat','opening','transfer')),
  kilometers numeric(12,3) not null check (kilometers > 0 and kilometers <= 1000000),
  occurred_on date not null,
  description text not null check (length(trim(description)) between 1 and 500),
  destination text check (destination in ('Voyager','Far Point Trail')),
  created_at timestamptz not null default now(),
  check ((kind = 'transfer') = (destination is not null))
);
alter table public.extra_credit_entries enable row level security;
create policy "Public credit history" on public.extra_credit_entries for select using (true);
grant select on public.extra_credit_entries to anon, authenticated;
revoke insert, update, delete on public.extra_credit_entries from anon, authenticated;

-- A single transaction serializes spending and corrections so balance cannot go negative.
create function public.pfp_record_extra_credit(
  p_kind text, p_kilometers numeric, p_occurred_on date,
  p_description text, p_destination text default null, p_id uuid default gen_random_uuid()
) returns uuid language plpgsql security definer set search_path = '' as $$
declare balance numeric; existing public.extra_credit_entries%rowtype;
begin
  if not exists (select 1 from auth.users where id = auth.uid()
    and lower(email) = 'rivermadsen23@gmail.com' and email_confirmed_at is not null) then
    raise exception 'Only the project owner can record Extra Credit.';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('pfp-extra-credit',0));
  select * into existing from public.extra_credit_entries where id = p_id;
  if found then
    if existing.owner_user_id = auth.uid() and existing.kind = p_kind
      and existing.kilometers = round(p_kilometers,3) and existing.occurred_on = p_occurred_on
      and existing.description = trim(p_description) and existing.destination is not distinct from p_destination then
      return p_id;
    end if;
    raise exception 'This entry identifier is already in use.';
  end if;
  select coalesce(sum(case when kind = 'transfer' then -kilometers else kilometers end),0)
    into balance from public.extra_credit_entries;
  if p_kind = 'transfer' and round(p_kilometers,3) > balance then
    raise exception 'Insufficient Extra Credit available.';
  end if;
  insert into public.extra_credit_entries(id,owner_user_id,kind,kilometers,occurred_on,description,destination)
    values (p_id,auth.uid(),p_kind,round(p_kilometers,3),p_occurred_on,trim(p_description),p_destination);
  return p_id;
end;
$$;
create function public.pfp_remove_extra_credit(p_id uuid)
returns void language plpgsql security definer set search_path = '' as $$
declare entry public.extra_credit_entries%rowtype; balance numeric;
begin
  if not exists (select 1 from auth.users where id = auth.uid()
    and lower(email) = 'rivermadsen23@gmail.com' and email_confirmed_at is not null) then
    raise exception 'Only the project owner can correct Extra Credit.';
  end if;
  perform pg_advisory_xact_lock(hashtextextended('pfp-extra-credit',0));
  select * into entry from public.extra_credit_entries where id = p_id and owner_user_id = auth.uid();
  if not found then return; end if;
  select coalesce(sum(case when kind = 'transfer' then -kilometers else kilometers end),0)
    into balance from public.extra_credit_entries;
  if entry.kind <> 'transfer' and balance < entry.kilometers then
    raise exception 'Remove the related transfers before removing this earned distance.';
  end if;
  delete from public.extra_credit_entries where id = p_id;
end;
$$;
revoke all on function public.pfp_record_extra_credit(text,numeric,date,text,text,uuid) from public, anon;
revoke all on function public.pfp_remove_extra_credit(uuid) from public, anon;
grant execute on function public.pfp_record_extra_credit(text,numeric,date,text,text,uuid) to authenticated;
grant execute on function public.pfp_remove_extra_credit(uuid) to authenticated;
commit;
