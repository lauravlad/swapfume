-- Swapfume live update — 036 iPhone push notifications, and people to meet
-- Same as supabase/migrations/036_push_suggestions.sql.
-- Safe to run more than once. Run the files in this folder in number order.

-- =====================================================================
-- Swapfume — 036: iPhone push notifications, and people to meet
-- Run AFTER 035. Safe to run more than once.
--   * push_tokens: each iPhone's push address (APNs device token), saved by the app after the
--     member allows notifications. The notify-email Edge Function sends the pushes. Nobody can
--     read the table directly; only the server uses it.
--   * profiles.push_enabled: members can turn pushes off under Me (on by default).
--   * suggest_members(): up to N members in your country worth meeting, for new members with
--     few friends: shared taste first (what you want / have in common), then the most active.
-- =====================================================================

alter table public.profiles add column if not exists push_enabled boolean not null default true;
grant update (push_enabled) on public.profiles to authenticated;

create table if not exists public.push_tokens (
  token        text primary key check (token ~ '^[0-9a-fA-F]{32,200}$'),
  user_id      uuid not null references public.profiles(id) on delete cascade,
  platform     text not null default 'ios' check (platform in ('ios')),
  created_at   timestamptz not null default now(),
  last_seen_at timestamptz not null default now()
);
create index if not exists push_tokens_user_idx on public.push_tokens (user_id);
alter table public.push_tokens enable row level security;
revoke all on public.push_tokens from anon, authenticated;

-- Save this phone for the signed-in member. A phone that signs in to another account moves to it.
create or replace function public.register_push_token(p_token text)
returns void language plpgsql security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Please sign in first.'; end if;
  if p_token is null or p_token !~ '^[0-9a-fA-F]{32,200}$' then raise exception 'Not a valid device token.'; end if;
  insert into public.push_tokens (token, user_id) values (lower(p_token), auth.uid())
  on conflict (token) do update set user_id = auth.uid(), last_seen_at = now();
  -- keep at most 5 phones per member (the newest)
  delete from public.push_tokens where user_id = auth.uid() and token not in
    (select token from public.push_tokens where user_id = auth.uid() order by last_seen_at desc limit 5);
end; $$;
revoke execute on function public.register_push_token(text) from public, anon;
grant execute on function public.register_push_token(text) to authenticated;

-- Forget this phone (on sign-out).
create or replace function public.unregister_push_token(p_token text)
returns void language sql security definer set search_path = public as $$
  delete from public.push_tokens where token = lower(p_token) and user_id = auth.uid();
$$;
revoke execute on function public.unregister_push_token(text) from public, anon;
grant execute on function public.unregister_push_token(text) to authenticated;

-- People to meet: same country, not you, not friends or already asked, not blocked, active members.
create or replace function public.suggest_members(p_limit int default 6)
returns table (user_id uuid, shared int, swaps int, posts int)
language sql stable security definer set search_path = public as $$
  with me as (select id, coalesce(country_code, 'US') as cc from public.profiles where id = auth.uid()),
  my_want as (select perfume_id from public.wishlist_items where user_id = auth.uid()),
  my_have as (select perfume_id from public.collection_items where owner_id = auth.uid()),
  cand as (
    select p.id from public.profiles p, me
     where p.id <> me.id and coalesce(p.country_code, 'US') = me.cc
       and not p.is_banned and p.adult_confirmed_at is not null
       and not public.is_blocked_with(p.id)
       and not exists (select 1 from public.friendships f
                        where f.user_a = least(p.id, me.id) and f.user_b = greatest(p.id, me.id))
  )
  select c.id,
    ( (select count(distinct ci.perfume_id) from public.collection_items ci
        where ci.owner_id = c.id and ci.tradeable and not ci.is_hidden and ci.perfume_id in (select perfume_id from my_want))
    + (select count(distinct w.perfume_id) from public.wishlist_items w
        where w.user_id = c.id and w.perfume_id in (select perfume_id from my_have))
    + (select count(distinct ci.perfume_id) from public.collection_items ci
        where ci.owner_id = c.id and ci.perfume_id in (select perfume_id from my_have)) )::int as shared,
    (select count(*) from public.swaps s where s.status = 'completed' and c.id in (s.proposer_id, s.recipient_id))::int as swaps,
    (select count(*) from public.posts po where po.author_id = c.id and po.created_at > now() - interval '30 days')::int as posts
  from cand c
  order by 2 desc, 4 desc, 3 desc
  limit greatest(1, least(coalesce(p_limit, 6), 12));
$$;
revoke execute on function public.suggest_members(int) from public, anon;
grant execute on function public.suggest_members(int) to authenticated;
