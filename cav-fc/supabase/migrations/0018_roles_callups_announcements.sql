-- 0018 · Sistema dei ruoli: richieste/approvazioni, convocazioni, comunicazioni
-- Matrice (vedi docs/14): tifoso=nessun ruolo; giocatore=record collegato; captain, coach, admin = core.user_roles.

-- ---------- helper di autorizzazione ----------
create or replace function core.is_staff()
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from core.user_roles
                 where user_id = (select auth.uid()) and role in ('coach','admin'));
$$;

create or replace function core.is_captain()
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from core.user_roles
                 where user_id = (select auth.uid()) and role = 'captain');
$$;

-- chi può convocare e comunicare alla squadra
create or replace function core.can_call_up()
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from core.user_roles
                 where user_id = (select auth.uid()) and role in ('captain','coach','admin'));
$$;

-- ---------- richieste di ruolo ----------
create type core.role_request_status as enum ('pending','approved','rejected','withdrawn','revoked');

create table core.role_requests (
  id            uuid primary key default gen_random_uuid(),
  user_id       uuid not null references core.profiles(id) on delete cascade,
  role          core.app_role not null check (role in ('captain','coach')),
  motivation    text not null check (char_length(motivation) between 10 and 500),
  status        core.role_request_status not null default 'pending',
  requested_at  timestamptz not null default now(),
  decided_at    timestamptz,
  decided_by    uuid,
  decision_note text check (decision_note is null or char_length(decision_note) <= 500)
);
create unique index role_requests_one_pending on core.role_requests (user_id, role) where status = 'pending';
create index role_requests_status_idx on core.role_requests (status, requested_at);
alter table core.role_requests enable row level security;
revoke all on core.role_requests from anon, authenticated;
grant select on core.role_requests to authenticated;
create policy role_requests_read_own on core.role_requests
  for select to authenticated using (user_id = (select auth.uid()));
create policy role_requests_read_admin on core.role_requests
  for select to authenticated using ((select core.has_role('admin')));

-- validazione comune: vale per richiesta, approvazione e assegnazione diretta
create or replace function core.assert_role_eligible(p_user uuid, p_role core.app_role)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not exists (select 1 from core.profiles where id = p_user and account_status = 'active') then
    raise exception 'Account non attivo' using errcode = '22023';
  end if;
  if p_role = 'captain' then
    if not exists (select 1 from football.players where user_id = p_user and is_active) then
      raise exception 'Il capitano deve essere un giocatore riconosciuto dallo staff' using errcode = '22023';
    end if;
    if exists (select 1 from core.user_roles where user_id = p_user and role = 'coach') then
      raise exception 'Capitano e coach sono ruoli incompatibili' using errcode = '22023';
    end if;
  elsif p_role = 'coach' then
    if exists (select 1 from core.user_roles where user_id = p_user and role = 'captain') then
      raise exception 'Capitano e coach sono ruoli incompatibili' using errcode = '22023';
    end if;
  end if;
end;
$$;

create or replace function core.request_role(p_role core.app_role, p_motivation text)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_id uuid;
begin
  if v_uid is null then raise exception 'Non autenticato' using errcode = '42501'; end if;
  if p_role not in ('captain','coach') then
    raise exception 'Ruolo non richiedibile' using errcode = '22023';
  end if;
  if char_length(btrim(coalesce(p_motivation,''))) < 10 then
    raise exception 'Scrivi una motivazione di almeno 10 caratteri' using errcode = '22023';
  end if;
  if exists (select 1 from core.user_roles where user_id = v_uid and role = p_role) then
    raise exception 'Hai già questo ruolo' using errcode = '22023';
  end if;
  if (select count(*) from core.role_requests
       where user_id = v_uid and requested_at > now() - interval '24 hours') >= 5 then
    raise exception 'Troppe richieste: riprova domani' using errcode = '54000';
  end if;
  perform core.assert_role_eligible(v_uid, p_role);

  insert into core.role_requests (user_id, role, motivation)
  values (v_uid, p_role, btrim(p_motivation))
  returning id into v_id;

  perform security.log_event('role.requested', 'user', v_uid::text, jsonb_build_object('role', p_role::text));
  return v_id;
exception when unique_violation then
  raise exception 'Hai già una richiesta in attesa per questo ruolo' using errcode = '23505';
end;
$$;

create or replace function core.withdraw_role_request(p_request uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare v_uid uuid := (select auth.uid());
begin
  if v_uid is null then raise exception 'Non autenticato' using errcode = '42501'; end if;
  update core.role_requests set status = 'withdrawn', decided_at = now()
   where id = p_request and user_id = v_uid and status = 'pending';
  if not found then raise exception 'Richiesta non trovata o già decisa' using errcode = 'P0002'; end if;
  perform security.log_event('role.request_withdrawn', 'user', v_uid::text, jsonb_build_object('request', p_request));
end;
$$;

create or replace function core.my_role_requests()
returns table (id uuid, role text, status text, motivation text, requested_at timestamptz,
               decided_at timestamptz, decision_note text)
language sql stable security definer set search_path = ''
as $$
  select r.id, r.role::text, r.status::text, r.motivation, r.requested_at, r.decided_at, r.decision_note
  from core.role_requests r
  where r.user_id = (select auth.uid())
  order by r.requested_at desc
  limit 20;
$$;

create or replace function core.admin_list_role_requests(p_status text)
returns table (id uuid, user_id uuid, nickname text, class_year smallint, class_section character,
               role text, motivation text, status text, requested_at timestamptz,
               decided_at timestamptz, decision_note text, is_player boolean)
language plpgsql stable security definer set search_path = ''
as $$
begin
  perform core.require_admin_mfa();
  return query
  select r.id, r.user_id, p.nickname, p.class_year, p.class_section, r.role::text, r.motivation,
         r.status::text, r.requested_at, r.decided_at, r.decision_note,
         exists (select 1 from football.players fp where fp.user_id = r.user_id and fp.is_active)
  from core.role_requests r
  join core.profiles p on p.id = r.user_id
  where r.status::text = p_status
  order by r.requested_at desc
  limit 100;
end;
$$;

create or replace function core.admin_decide_role_request(p_request uuid, p_approve boolean, p_note text)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_req core.role_requests;
  v_uid uuid := (select auth.uid());
begin
  perform core.require_admin_mfa();
  if char_length(btrim(coalesce(p_note,''))) < 3 then
    raise exception 'Motivazione obbligatoria (almeno 3 caratteri)' using errcode = '22023';
  end if;
  select * into v_req from core.role_requests where id = p_request for update;
  if not found or v_req.status <> 'pending' then
    raise exception 'Richiesta non trovata o già decisa' using errcode = 'P0002';
  end if;

  if p_approve then
    perform core.assert_role_eligible(v_req.user_id, v_req.role);
    insert into core.user_roles (user_id, role, granted_by)
    values (v_req.user_id, v_req.role, v_uid) on conflict do nothing;
  end if;

  update core.role_requests
     set status = case when p_approve then 'approved'::core.role_request_status else 'rejected'::core.role_request_status end,
         decided_at = now(), decided_by = v_uid, decision_note = btrim(p_note)
   where id = p_request;

  perform security.log_event(case when p_approve then 'role.request_approved' else 'role.request_rejected' end,
    'user', v_req.user_id::text, jsonb_build_object('role', v_req.role::text, 'request', p_request));
end;
$$;

-- assegnazione/revoca diretta da parte dell'admin (sostituisce la versione di 0011)
create or replace function core.admin_set_role(p_user uuid, p_role core.app_role, p_grant boolean)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  perform core.require_admin_mfa();
  if p_role not in ('captain','coach','admin') then
    raise exception 'Ruolo non assegnabile' using errcode = '22023';
  end if;
  if not exists (select 1 from core.profiles where id = p_user) then
    raise exception 'Utente inesistente' using errcode = 'P0002';
  end if;

  if p_grant then
    perform core.assert_role_eligible(p_user, p_role);
    insert into core.user_roles (user_id, role, granted_by)
    values (p_user, p_role, (select auth.uid())) on conflict do nothing;
  else
    if p_role = 'admin' and p_user = (select auth.uid()) then
      raise exception 'Non puoi rimuovere il tuo ruolo di amministratore' using errcode = '42501';
    end if;
    if p_role = 'admin' and (select count(*) from core.user_roles where role = 'admin') <= 1 then
      raise exception 'Deve restare almeno un amministratore' using errcode = '42501';
    end if;
    delete from core.user_roles where user_id = p_user and role = p_role;
    update core.role_requests set status = 'revoked', decided_at = now(), decided_by = (select auth.uid())
     where user_id = p_user and role = p_role and status = 'approved';
  end if;

  perform security.log_event(
    case when p_grant then 'role.granted' else 'role.revoked' end,
    'user', p_user::text, jsonb_build_object('role', p_role::text));
end;
$$;

-- il capitano perde il ruolo se il collegamento al record sportivo cade
create or replace function football.drop_captain_on_unlink()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  if old.user_id is not null and (new.user_id is distinct from old.user_id or not new.is_active) then
    if exists (select 1 from core.user_roles where user_id = old.user_id and role = 'captain') then
      delete from core.user_roles where user_id = old.user_id and role = 'captain';
      update core.role_requests set status = 'revoked', decided_at = now(), decision_note = 'Collegamento giocatore rimosso'
       where user_id = old.user_id and role = 'captain' and status = 'approved';
      perform security.log_event('role.revoked', 'user', old.user_id::text,
        jsonb_build_object('role', 'captain', 'reason', 'player_unlinked'));
    end if;
  end if;
  return new;
end;
$$;
create trigger players_drop_captain after update of user_id, is_active on football.players
  for each row execute function football.drop_captain_on_unlink();

-- ---------- convocazioni ----------
create type football.callup_status as enum ('called','confirmed','declined');
create table football.callups (
  match_id     uuid not null references football.matches(id) on delete cascade,
  player_id    uuid not null references football.players(id) on delete cascade,
  status       football.callup_status not null default 'called',
  called_by    uuid,
  called_at    timestamptz not null default now(),
  responded_at timestamptz,
  primary key (match_id, player_id)
);
alter table football.callups enable row level security;
revoke all on football.callups from anon, authenticated;

create or replace function football.callup_roster()
returns table (player_id uuid, display_name text, shirt_number smallint, role text)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not core.can_call_up() then raise exception 'Operazione riservata a capitano e staff' using errcode = '42501'; end if;
  return query
  select p.id, p.display_name, p.shirt_number, p.role from football.players p
  where p.is_active order by p.shirt_number nulls last, p.display_name;
end;
$$;

create or replace function football.set_callups(p_match uuid, p_players uuid[])
returns void language plpgsql security definer set search_path = ''
as $$
declare v_count integer := coalesce(cardinality(p_players), 0);
begin
  if not core.can_call_up() then raise exception 'Operazione riservata a capitano e staff' using errcode = '42501'; end if;
  if not exists (select 1 from football.matches where id = p_match and status in ('scheduled','predictions_open','postponed')) then
    raise exception 'Le convocazioni si possono modificare solo prima della partita' using errcode = 'P0002';
  end if;
  if v_count > 40 then raise exception 'Troppi giocatori' using errcode = '22023'; end if;
  if v_count <> (select count(distinct x) from unnest(coalesce(p_players,'{}'::uuid[])) x) then
    raise exception 'Giocatori duplicati' using errcode = '22023';
  end if;
  if exists (select 1 from unnest(coalesce(p_players,'{}'::uuid[])) x
             where not exists (select 1 from football.players p where p.id = x and p.is_active)) then
    raise exception 'Giocatore non valido' using errcode = '22023';
  end if;

  delete from football.callups where match_id = p_match and not (player_id = any (coalesce(p_players,'{}'::uuid[])));
  insert into football.callups (match_id, player_id, called_by)
  select p_match, x, (select auth.uid()) from unnest(coalesce(p_players,'{}'::uuid[])) x
  on conflict do nothing;

  perform security.log_event('callups.set', 'match', p_match::text, jsonb_build_object('count', v_count));
end;
$$;

create or replace function football.list_callups(p_match uuid)
returns table (player_id uuid, display_name text, shirt_number smallint, status text, responded_at timestamptz)
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not core.can_call_up() then raise exception 'Operazione riservata a capitano e staff' using errcode = '42501'; end if;
  return query
  select c.player_id, p.display_name, p.shirt_number, c.status::text, c.responded_at
  from football.callups c join football.players p on p.id = c.player_id
  where c.match_id = p_match
  order by p.shirt_number nulls last, p.display_name;
end;
$$;

create or replace function football.my_callups()
returns table (match_id uuid, kickoff_at timestamptz, competition text, venue text,
               home_name text, away_name text, status text, responded_at timestamptz)
language sql stable security definer set search_path = ''
as $$
  select m.id, m.kickoff_at, m.competition, m.venue, th.name, ta.name, c.status::text, c.responded_at
  from football.callups c
  join football.players p on p.id = c.player_id and p.user_id = (select auth.uid()) and p.is_active
  join football.matches m on m.id = c.match_id and m.status <> 'cancelled'
  join football.teams th on th.id = m.home_team_id
  join football.teams ta on ta.id = m.away_team_id
  where m.kickoff_at >= now() - interval '3 hours'
  order by m.kickoff_at;
$$;

create or replace function football.respond_callup(p_match uuid, p_accept boolean)
returns void language plpgsql security definer set search_path = ''
as $$
declare v_pid uuid;
begin
  select p.id into v_pid from football.players p where p.user_id = (select auth.uid()) and p.is_active;
  if v_pid is null then raise exception 'Non sei collegato a un record sportivo' using errcode = '42501'; end if;
  update football.callups c
     set status = case when p_accept then 'confirmed'::football.callup_status else 'declined'::football.callup_status end,
         responded_at = now()
   where c.match_id = p_match and c.player_id = v_pid
     and exists (select 1 from football.matches m where m.id = p_match and m.kickoff_at > now() and m.status <> 'cancelled');
  if not found then raise exception 'Convocazione non trovata o partita già iniziata' using errcode = 'P0002'; end if;
end;
$$;

-- ---------- comunicazioni ----------
create table community.announcements (
  id         uuid primary key default gen_random_uuid(),
  author_id  uuid not null,
  author_role text not null check (author_role in ('captain','coach','admin')),
  audience   text not null check (audience in ('team','all')),
  title      text not null check (char_length(title) between 3 and 80),
  body       text not null check (char_length(body) between 3 and 1000),
  created_at timestamptz not null default now(),
  deleted_at timestamptz
);
create index announcements_created_idx on community.announcements (created_at desc) where deleted_at is null;
alter table community.announcements enable row level security;
revoke all on community.announcements from anon, authenticated;

create or replace function community.post_announcement(p_title text, p_body text, p_audience text)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_role text; v_id uuid;
begin
  if not core.can_call_up() then raise exception 'Operazione riservata a capitano e staff' using errcode = '42501'; end if;
  if p_audience not in ('team','all') then raise exception 'Destinatari non validi' using errcode = '22023'; end if;
  if p_audience = 'all' and not core.is_staff() then
    raise exception 'Solo coach e amministratori scrivono a tutti' using errcode = '42501';
  end if;
  if (select count(*) from community.announcements where author_id = v_uid and created_at > now() - interval '24 hours') >= 10 then
    raise exception 'Limite giornaliero di comunicazioni raggiunto' using errcode = '54000';
  end if;
  v_role := case when core.has_role('admin') then 'admin' when core.has_role('coach') then 'coach' else 'captain' end;
  insert into community.announcements (author_id, author_role, audience, title, body)
  values (v_uid, v_role, p_audience, btrim(p_title), btrim(p_body)) returning id into v_id;
  perform security.log_event('announcement.posted', 'announcement', v_id::text, jsonb_build_object('audience', p_audience));
  return v_id;
end;
$$;

create or replace function community.list_announcements(p_limit integer)
returns table (id uuid, title text, body text, author_nickname text, author_role text,
               audience text, created_at timestamptz, can_delete boolean)
language sql stable security definer set search_path = ''
as $$
  select a.id, a.title, a.body, p.nickname, a.author_role, a.audience, a.created_at,
         (a.author_id = (select auth.uid()) or core.is_staff())
  from community.announcements a
  left join core.profiles p on p.id = a.author_id
  where a.deleted_at is null
    and (select auth.uid()) is not null
    and (a.audience = 'all'
         or core.can_call_up()
         or exists (select 1 from football.players fp where fp.user_id = (select auth.uid()) and fp.is_active))
  order by a.created_at desc
  limit least(greatest(coalesce(p_limit, 20), 1), 50);
$$;

create or replace function community.delete_announcement(p_id uuid)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  update community.announcements set deleted_at = now()
   where id = p_id and deleted_at is null
     and (author_id = (select auth.uid()) or core.is_staff());
  if not found then raise exception 'Comunicazione non trovata o non eliminabile' using errcode = 'P0002'; end if;
  perform security.log_event('announcement.deleted', 'announcement', p_id::text, '{}'::jsonb);
end;
$$;

-- ---------- wrapper pubblici (API) ----------
create or replace function public.request_role(p_role text, p_motivation text) returns uuid
language sql set search_path = '' as $$ select core.request_role(p_role::core.app_role, p_motivation); $$;
create or replace function public.withdraw_role_request(p_request uuid) returns void
language sql set search_path = '' as $$ select core.withdraw_role_request(p_request); $$;
create or replace function public.my_role_requests()
returns table (id uuid, role text, status text, motivation text, requested_at timestamptz, decided_at timestamptz, decision_note text)
language sql stable set search_path = '' as $$ select * from core.my_role_requests(); $$;
create or replace function public.admin_list_role_requests(p_status text)
returns table (id uuid, user_id uuid, nickname text, class_year smallint, class_section character, role text, motivation text,
               status text, requested_at timestamptz, decided_at timestamptz, decision_note text, is_player boolean)
language sql stable set search_path = '' as $$ select * from core.admin_list_role_requests(p_status); $$;
create or replace function public.admin_decide_role_request(p_request uuid, p_approve boolean, p_note text) returns void
language sql set search_path = '' as $$ select core.admin_decide_role_request(p_request, p_approve, p_note); $$;

create or replace function public.callup_roster()
returns table (player_id uuid, display_name text, shirt_number smallint, role text)
language sql stable set search_path = '' as $$ select * from football.callup_roster(); $$;
create or replace function public.set_callups(p_match uuid, p_players uuid[]) returns void
language sql set search_path = '' as $$ select football.set_callups(p_match, p_players); $$;
create or replace function public.list_callups(p_match uuid)
returns table (player_id uuid, display_name text, shirt_number smallint, status text, responded_at timestamptz)
language sql stable set search_path = '' as $$ select * from football.list_callups(p_match); $$;
create or replace function public.my_callups()
returns table (match_id uuid, kickoff_at timestamptz, competition text, venue text, home_name text, away_name text, status text, responded_at timestamptz)
language sql stable set search_path = '' as $$ select * from football.my_callups(); $$;
create or replace function public.respond_callup(p_match uuid, p_accept boolean) returns void
language sql set search_path = '' as $$ select football.respond_callup(p_match, p_accept); $$;

create or replace function public.post_announcement(p_title text, p_body text, p_audience text) returns uuid
language sql set search_path = '' as $$ select community.post_announcement(p_title, p_body, p_audience); $$;
create or replace function public.list_announcements(p_limit integer)
returns table (id uuid, title text, body text, author_nickname text, author_role text, audience text, created_at timestamptz, can_delete boolean)
language sql stable set search_path = '' as $$ select * from community.list_announcements(p_limit); $$;
create or replace function public.delete_announcement(p_id uuid) returns void
language sql set search_path = '' as $$ select community.delete_announcement(p_id); $$;

-- ---------- privilegi: solo authenticated; mai anon/PUBLIC ----------
do $$
declare r record;
begin
  for r in
    select p.oid::regprocedure as sig from pg_proc p
    where p.proname in ('is_captain','can_call_up','assert_role_eligible','request_role','withdraw_role_request',
      'my_role_requests','admin_list_role_requests','admin_decide_role_request','admin_set_role','callup_roster','set_callups',
      'list_callups','my_callups','respond_callup','post_announcement','list_announcements','delete_announcement','drop_captain_on_unlink','is_staff')
      and p.pronamespace::regnamespace::text in ('core','football','community','public')
  loop
    execute format('revoke execute on function %s from public, anon', r.sig);
    if r.sig::text not like '%drop_captain_on_unlink%' and r.sig::text not like '%assert_role_eligible%' then
      execute format('grant execute on function %s to authenticated', r.sig);
    end if;
  end loop;
end $$;
