-- CAV-Scacchi · 0009 · Amministratori fissi
-- È amministratore solo chi si registra con un'email dell'elenco 'admin_email' in chess.config (separate da virgole).
-- L'elenco si cambia solo da SQL Editor: dall'app nessuno può dare o togliere il ruolo.

create or replace function chess.admin_listed(p_user uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select exists (select 1 from auth.users u where u.id = p_user
    and lower(u.email) = any (string_to_array(replace(lower(chess.conf('admin_email', '')), ' ', ''), ',')));
$$;

-- Il ruolo segue sempre l'elenco, qualunque valore si provi a scrivere
create or replace function chess.set_role()
returns trigger language plpgsql security definer set search_path = '' as $$
begin new.role := case when chess.admin_listed(new.id) then 'admin' else 'student' end; return new; end $$;
create trigger cav_role before insert or update of role on chess.profiles for each row execute function chess.set_role();

create or replace function chess.refresh_roles()
returns trigger language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name = 'users' then update chess.profiles set role = role where id = new.id;
  elsif coalesce(new.name, old.name) = 'admin_email' then update chess.profiles set role = role; end if;
  return null;
end $$;
create trigger cav_role_email after update of email on auth.users for each row execute function chess.refresh_roles();
create trigger cav_role_list after insert or update or delete on chess.config for each row execute function chess.refresh_roles();

-- A ogni chiamata si ricontrolla anche l'elenco, e l'email deve essere confermata
create or replace function chess.admin() returns uuid
language plpgsql stable security definer set search_path = '' as $$
declare v uuid := chess.uid();
begin
  if not exists (select 1 from chess.profiles p join auth.users u on u.id = p.id where p.id = v and p.role = 'admin' and u.email_confirmed_at is not null)
     or not chess.admin_listed(v) then raise exception 'Non autorizzato' using errcode = '42501'; end if;
  return v;
end $$;

create or replace function public.admin_action(p_action text, p_user uuid, p_report uuid default null)
returns void language plpgsql security definer set search_path = '' as $$
declare a uuid := chess.admin(); r record;
begin
  if p_action <> 'close' then
    if p_user = a then raise exception 'Non puoi farlo sul tuo account' using errcode = 'P0001'; end if;
    if not exists (select 1 from chess.profiles where id = p_user) then raise exception 'Utente non trovato' using errcode = 'P0001'; end if;
  end if;
  if p_action in ('suspend','delete') then
    update chess.profiles set status = 'suspended' where id = p_user;
    delete from chess.seeks where user_id = p_user;
    update chess.challenges set status = 'cancelled' where status = 'open' and p_user in (from_id, to_id);
    for r in select id, white_id from chess.games where status = 'active' and p_user in (white_id, black_id) loop
      perform chess.finish_game(r.id, case when r.white_id = p_user then '0-1' else '1-0' end, 'abbandono');
    end loop;
    if p_action = 'delete' then delete from auth.users where id = p_user; end if;
  elsif p_action = 'restore' then update chess.profiles set status = 'active' where id = p_user;
  elsif p_action = 'reset-nickname' then
    update chess.profiles set nickname = 'Giocatore_' || substr(md5(random()::text), 1, 6) where id = p_user;
  elsif p_action <> 'close' then raise exception 'Azione non valida' using errcode = 'P0001'; end if;
  if p_report is not null then update chess.reports set status = 'closed' where id = p_report; end if;
  -- di chi viene eliminato non resta nemmeno il nickname
  insert into chess.audit (actor, action, target, detail) values (a, p_action, case when p_action <> 'delete' then p_user end, p_report::text);
end $$;

update chess.profiles set role = role;
revoke all on all functions in schema chess from public, anon, authenticated;
