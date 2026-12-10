-- Swapfume live update — 035 ask for a gift, and emails sent by the server
-- Same as supabase/migrations/035_gift_requests.sql.
-- Safe to run more than once. Run the files in this folder in number order.

-- =====================================================================
-- Swapfume — 035: ask for a gift
-- Run AFTER 034. Safe to run more than once.
--   A member can ask someone for one of their open-to-trade perfumes as a gift ("gift request").
--   It is its own thing, separate from matches (just suggestions) and swap proposals (two-way).
--   * The owner answers: Give it (a gift is made and accepted in one step, so only the asker's
--     address is shared and only the owner ships) or Not this time (the asker is NOT notified;
--     their request simply shows "Not this time").
--   * Limits against freeloading: at most 3 waiting requests per asker, one per listing, and
--     members can turn requests off (profiles.gift_requests_open).
--   * Notifications: 'gift_request' to the owner, 'gift_request_accepted' to the asker.
--     notifications.request_id links to the request.
-- =====================================================================

alter table public.profiles add column if not exists gift_requests_open boolean not null default true;
grant update (gift_requests_open) on public.profiles to authenticated;

create table if not exists public.gift_requests (
  id           bigint generated always as identity primary key,
  requester_id uuid not null references public.profiles(id) on delete cascade,   -- who asks
  owner_id     uuid not null references public.profiles(id) on delete cascade,   -- who would give
  item_id      bigint references public.collection_items(id) on delete set null,
  perfume_id   bigint not null references public.perfumes(id) on delete cascade,
  size         text not null default 'sample',
  volume_ml    numeric,
  quantity     int not null default 1 check (quantity between 1 and 20),
  message      text not null default '' check (char_length(message) <= 600),
  method       text not null default 'mail' check (method in ('mail', 'meetup')),
  status       text not null default 'waiting' check (status in ('waiting', 'accepted', 'declined', 'withdrawn')),
  swap_id      bigint references public.swaps(id) on delete set null,          -- the gift, once given
  created_at   timestamptz not null default now(),
  answered_at  timestamptz,
  check (requester_id <> owner_id)
);
create index if not exists gift_requests_owner_idx on public.gift_requests (owner_id, status, created_at desc);
create index if not exists gift_requests_requester_idx on public.gift_requests (requester_id, status, created_at desc);

alter table public.gift_requests enable row level security;
revoke all on public.gift_requests from anon, authenticated;
grant select on public.gift_requests to authenticated;
drop policy if exists "see own gift requests" on public.gift_requests;
create policy "see own gift requests" on public.gift_requests for select to authenticated
  using (auth.uid() in (requester_id, owner_id));

alter table public.notifications add column if not exists request_id bigint references public.gift_requests(id) on delete cascade;

alter table public.notifications drop constraint if exists notifications_kind_check;
alter table public.notifications add constraint notifications_kind_check check (kind in (
  'message', 'comment', 'also_commented', 'like', 'friend_request', 'friend_accept',
  'swap_proposal', 'gift', 'swap_accepted', 'swap_declined', 'swap_cancelled',
  'swap_shipped', 'swap_received', 'swap_completed', 'review',
  'meetup_join', 'meetup_comment', 'meetup_cancelled',
  'circle_join', 'circle_started', 'circle_turn', 'circle_moved', 'circle_won', 'circle_cancelled',
  'invite_joined', 'reply', 'mention', 'claim_opened', 'claim_resolved', 'wish_listed',
  'gift_request', 'gift_request_accepted'));

-- Internal: notify someone about a request (same rules as notify(): no self, no blocks).
create or replace function public.notify_request(p_user uuid, p_actor uuid, p_kind text, p_request bigint, p_swap bigint, p_detail text default '')
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.notify(p_user, p_actor, p_kind, null, p_swap, null, null, p_detail);
  update public.notifications set request_id = p_request
   where id = (select max(id) from public.notifications where user_id = p_user and kind = p_kind and request_id is null);
end; $$;
revoke execute on function public.notify_request(uuid, uuid, text, bigint, bigint, text) from public, anon, authenticated;

-- Ask for one listing as a gift.
create or replace function public.request_gift(p_item bigint, p_qty int, p_message text, p_method text)
returns bigint language plpgsql security definer set search_path = public as $$
declare
  ci public.collection_items;
  v_method text := coalesce(nullif(p_method, ''), 'mail');
  v_qty int := greatest(coalesce(p_qty, 1), 1);
  v_miles numeric;
  v_id bigint;
  v_name text;
begin
  if not public.is_active_member() then raise exception 'Your account cannot do this right now.'; end if;
  if v_method not in ('mail', 'meetup') then raise exception 'Choose mail or meeting in person.'; end if;
  select * into ci from public.collection_items where id = p_item;
  if not found or not ci.tradeable or ci.is_hidden then raise exception 'This perfume is not available right now.'; end if;
  if ci.owner_id = auth.uid() then raise exception 'This is your own perfume.'; end if;
  if exists (select 1 from public.profiles where id = ci.owner_id and (is_banned or not gift_requests_open))
     or public.is_blocked_with(ci.owner_id) then
    raise exception 'This member is not taking gift requests.';
  end if;
  if v_qty > coalesce(ci.quantity, 1) then raise exception 'They only have % of these.', coalesce(ci.quantity, 1); end if;
  if v_method = 'mail' and not exists (select 1 from public.private_addresses where user_id = auth.uid()) then
    raise exception 'Add your shipping address under Me first. It is only shared if they say yes.';
  end if;
  if v_method = 'meetup' then
    v_miles := public.distance_to(ci.owner_id);
    if v_miles is null then raise exception 'Meeting in person needs both of you to add a ZIP code under Me.'; end if;
    if v_miles > 20 then raise exception 'Meeting in person is for members 20 miles or less apart.'; end if;
  end if;
  if exists (select 1 from public.gift_requests where requester_id = auth.uid() and item_id = p_item and status = 'waiting') then
    raise exception 'You already asked for this one. Wait for their answer.';
  end if;
  if (select count(*) from public.gift_requests where requester_id = auth.uid() and status = 'waiting') >= 3 then
    raise exception 'You have 3 gift requests waiting for an answer. Wait for those first, or withdraw one.';
  end if;

  insert into public.gift_requests (requester_id, owner_id, item_id, perfume_id, size, volume_ml, quantity, message, method)
  values (auth.uid(), ci.owner_id, ci.id, ci.perfume_id, ci.size, ci.volume_ml, v_qty, left(coalesce(p_message, ''), 600), v_method)
  returning id into v_id;

  select brand || ' ' || name into v_name from public.perfumes where id = ci.perfume_id;
  perform public.notify_request(ci.owner_id, auth.uid(), 'gift_request', v_id, null, coalesce(v_name, ''));
  return v_id;
end; $$;
revoke execute on function public.request_gift(bigint, int, text, text) from public, anon;
grant execute on function public.request_gift(bigint, int, text, text) to authenticated;

-- The owner says yes: a gift is created and accepted at once (only the owner ships).
create or replace function public.accept_gift_request(p_request bigint)
returns bigint language plpgsql security definer set search_path = public as $$
declare r public.gift_requests; v_swap bigint;
begin
  select * into r from public.gift_requests where id = p_request for update;
  if not found or r.owner_id is distinct from auth.uid() then raise exception 'Only the owner can answer this request.'; end if;
  if r.status <> 'waiting' then raise exception 'This request has already been answered.'; end if;
  if r.item_id is null then raise exception 'That listing no longer exists.'; end if;
  if exists (select 1 from public.profiles where id = r.requester_id and is_banned) or public.is_blocked_with(r.requester_id) then
    raise exception 'This member is not available.';
  end if;
  if r.method = 'mail' and not exists (select 1 from public.private_addresses where user_id = r.requester_id) then
    raise exception 'They removed their shipping address. Send them a message to sort it out.';
  end if;

  v_swap := public.offer_gift_qty(r.requester_id, array[r.item_id], r.message, r.method, array[r.quantity]);
  update public.swaps set status = 'accepted', notified_at = now(), updated_at = now() where id = v_swap;
  -- The two automatic notices ("offered you a gift", "accepted your swap") would confuse the asker:
  -- replace them with one clear one.
  delete from public.notifications where swap_id = v_swap and kind in ('gift', 'swap_accepted');
  update public.gift_requests set status = 'accepted', swap_id = v_swap, answered_at = now() where id = p_request;
  perform public.notify_request(r.requester_id, auth.uid(), 'gift_request_accepted', p_request, v_swap,
    coalesce((select brand || ' ' || name from public.perfumes where id = r.perfume_id), ''));
  return v_swap;
end; $$;
revoke execute on function public.accept_gift_request(bigint) from public, anon;
grant execute on function public.accept_gift_request(bigint) to authenticated;

-- The owner says no. The asker is not notified; their request shows "Not this time".
create or replace function public.decline_gift_request(p_request bigint)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.gift_requests set status = 'declined', answered_at = now()
   where id = p_request and owner_id = auth.uid() and status = 'waiting';
  if not found then raise exception 'This request has already been answered.'; end if;
  delete from public.notifications where request_id = p_request and kind = 'gift_request';
end; $$;
revoke execute on function public.decline_gift_request(bigint) from public, anon;
grant execute on function public.decline_gift_request(bigint) to authenticated;

-- The asker changes their mind.
create or replace function public.withdraw_gift_request(p_request bigint)
returns void language plpgsql security definer set search_path = public as $$
begin
  update public.gift_requests set status = 'withdrawn', answered_at = now()
   where id = p_request and requester_id = auth.uid() and status = 'waiting';
  if not found then raise exception 'This request can no longer be withdrawn.'; end if;
  delete from public.notifications where request_id = p_request and kind = 'gift_request';
end; $$;
revoke execute on function public.withdraw_gift_request(bigint) from public, anon;
grant execute on function public.withdraw_gift_request(bigint) to authenticated;

-- A listing that stops being available (traded away, hidden, deleted) closes its waiting requests.
create or replace function public.trg_close_gift_requests() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' or not new.tradeable or new.is_hidden or new.quantity <= 0 then
    update public.gift_requests set status = 'declined', answered_at = now()
     where item_id = (case when tg_op = 'DELETE' then old.id else new.id end) and status = 'waiting';
  end if;
  return null;
end; $$;
drop trigger if exists close_gift_requests on public.collection_items;
create trigger close_gift_requests after update or delete on public.collection_items
  for each row execute function public.trg_close_gift_requests();

-- Server-sent emails (supabase/functions/notify-email, called by a Database Webhook on every new
-- notification). These claim each email so nothing is emailed twice, even while members' browsers
-- still call the older swap-email / activity-email functions too.
--
-- Proposals, gifts and gift requests are emailed at once (if the member keeps email_notifications on).
-- Returns the recipient's id when this call may send, else null.
create or replace function public.claim_instant_email(p_id bigint)
returns uuid language plpgsql security definer set search_path = public as $$
declare n public.notifications;
begin
  update public.notifications set emailed_at = now()
   where id = p_id and emailed_at is null and read_at is null
     and kind in ('swap_proposal', 'gift', 'gift_request', 'gift_request_accepted')
  returning * into n;
  if not found then return null; end if;
  if n.kind in ('swap_proposal', 'gift') then
    -- the proposer's browser may already have sent it through swap-email (migration 022)
    update public.swaps set notified_at = now() where id = n.swap_id and notified_at is null;
    if not found then return null; end if;
  end if;
  if not exists (select 1 from public.profiles where id = n.user_id and email_notifications and not coalesce(is_banned, false)) then
    return null;
  end if;
  return n.user_id;
end; $$;
revoke execute on function public.claim_instant_email(bigint) from public, anon, authenticated;
grant execute on function public.claim_instant_email(bigint) to service_role;

-- Everything else (messages, comments, swap updates...) goes out as one "New on Swapfume" email,
-- at most every 30 minutes, only for things not seen yet, if the member keeps email_activity on.
-- Returns true when this call may send the digest to p_user (and marks those notices emailed).
create or replace function public.claim_activity_digest(p_user uuid)
returns boolean language plpgsql security definer set search_path = public as $$
begin
  update public.profiles set activity_emailed_at = now()
   where id = p_user and email_activity and not coalesce(is_banned, false)
     and (activity_emailed_at is null or activity_emailed_at < now() - interval '30 minutes')
     and exists (select 1 from public.notifications where user_id = p_user and read_at is null and emailed_at is null
                   and kind not in ('like', 'swap_proposal', 'gift', 'gift_request', 'gift_request_accepted'));
  if not found then return false; end if;
  update public.notifications set emailed_at = now()
   where user_id = p_user and read_at is null and emailed_at is null
     and kind not in ('like', 'swap_proposal', 'gift', 'gift_request', 'gift_request_accepted');
  return true;
end; $$;
revoke execute on function public.claim_activity_digest(uuid) from public, anon, authenticated;
grant execute on function public.claim_activity_digest(uuid) to service_role;

-- The older browser-called activity-email (migration 027) must leave the instant kinds alone.
create or replace function public.claim_activity_emails()
returns setof uuid language plpgsql security definer set search_path = public as $$
declare r record;
begin
  for r in
    select distinct n.user_id from public.notifications n
    join public.profiles p on p.id = n.user_id
    where n.actor_id = auth.uid() and n.created_at > now() - interval '15 minutes'
      and n.read_at is null and n.emailed_at is null
      and n.kind not in ('like', 'swap_proposal', 'gift', 'gift_request', 'gift_request_accepted')
      and p.email_activity and not coalesce(p.is_banned, false)
      and (p.activity_emailed_at is null or p.activity_emailed_at < now() - interval '30 minutes')
  loop
    update public.profiles set activity_emailed_at = now() where id = r.user_id;
    update public.notifications set emailed_at = now()
      where user_id = r.user_id and read_at is null and emailed_at is null
        and kind not in ('like', 'swap_proposal', 'gift', 'gift_request', 'gift_request_accepted');
    return next r.user_id;
  end loop;
end; $$;
revoke execute on function public.claim_activity_emails() from public, anon;
grant execute on function public.claim_activity_emails() to authenticated;
