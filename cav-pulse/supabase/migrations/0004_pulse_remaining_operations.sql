-- CAV-Pulse · operazioni di scrittura rimaste: invio proposta, modifica bozza, ritiri, gruppi, iniziative, attività,
-- attivazione account, esportazione dei propri dati. NON APPLICATO a nessun database remoto. Verificato in locale (tests/sql.test.ts).

create function pulse.update_proposal_draft(p_id uuid, p_title text, p_problem text, p_solution text, p_benefits text, p_resources text, p_difficulties text,
  p_kind text, p_category text, p_sede text, p_topic text, p_wants boolean, p_skills text[]) returns void
language plpgsql security definer set search_path = pulse, pg_temp as $$
declare me pulse.profiles; t text;
begin
  me := pulse.require_role('studente');
  if me.suspended_until is not null and me.suspended_until > now() then raise exception 'account sospeso' using errcode = '42501'; end if;
  if not exists (select 1 from pulse.proposals where id = p_id and author_id = me.id and status = 'bozza') then raise exception 'bozza non modificabile' using errcode = '42501'; end if;
  foreach t in array array[p_title, p_problem, p_solution, p_benefits, p_resources, p_difficulties] loop perform pulse.text_safe(coalesce(t, ''), true); end loop;
  update pulse.proposals set title = p_title, problem = p_problem, solution = p_solution, benefits = p_benefits, resources = coalesce(p_resources, ''), difficulties = p_difficulties,
    kind = p_kind, category = p_category, sede = p_sede, topic = p_topic, wants_collaborators = coalesce(p_wants, false), collaborator_skills = coalesce(p_skills, '{}'), updated_at = now() where id = p_id;
end $$;

create function pulse.submit_proposal(p_id uuid) returns void
language plpgsql security definer set search_path = pulse, pg_temp as $$
declare me pulse.profiles;
begin
  me := pulse.require_role('studente');
  if me.suspended_until is not null and me.suspended_until > now() then raise exception 'account sospeso' using errcode = '42501'; end if;
  update pulse.proposals set status = 'raccolta_sostegno', moderation = 'in_revisione', moderation_note = null, updated_at = now() where id = p_id and author_id = me.id and status = 'bozza';
  if not found then raise exception 'proposta non inviabile' using errcode = '42501'; end if;
  insert into pulse.status_history(target_type, target_id, from_status, to_status, actor_id, actor_role, reason) values ('proposal', p_id, 'bozza', 'raccolta_sostegno', me.id, me.role, 'Proposta inviata: visibile dopo la moderazione.');
end $$;

create function pulse.withdraw_report(p_id uuid) returns void
language plpgsql security definer set search_path = pulse, pg_temp as $$
declare me pulse.profiles;
begin
  me := pulse.require_role('studente');
  update pulse.reports set status = 'ritirata', updated_at = now() where id = p_id and author_id = me.id and status in ('in_revisione','pubblicata');
  if not found then raise exception 'segnalazione non ritirabile' using errcode = '42501'; end if;
  insert into pulse.status_history(target_type, target_id, from_status, to_status, actor_id, actor_role, reason) values ('report', p_id, null, 'ritirata', me.id, me.role, 'Segnalazione ritirata dall''autore.');
end $$;

create function pulse.withdraw_collaboration(p_member uuid) returns void
language plpgsql security definer set search_path = pulse, pg_temp as $$
declare me pulse.profiles;
begin
  me := pulse.require_role('studente');
  update pulse.initiative_members set status = 'ritirata' where id = p_member and user_id = me.id and status in ('in_attesa','accettata');
  if not found then raise exception 'collaborazione non ritirabile' using errcode = '42501'; end if;
  update pulse.tasks set status = 'da_fare', assignee_id = null, updated_at = now() where assignee_id = me.id and status = 'assegnata'
    and initiative_id in (select i.id from pulse.initiatives i join pulse.initiative_members m on m.proposal_id = i.proposal_id where m.id = p_member);
end $$;

create function pulse.add_to_group(p_group uuid, p_report uuid) returns void
language plpgsql security definer set search_path = pulse, pg_temp as $$
declare me pulse.profiles;
begin
  me := pulse.require_role('moderatore', 'admin');
  if not exists (select 1 from pulse.report_groups where id = p_group) then raise exception 'gruppo non trovato' using errcode = 'P0002'; end if;
  update pulse.reports set group_id = p_group, updated_at = now() where id = p_report and visibility = 'standard' and status in ('pubblicata','presa_in_carico');
  if not found then raise exception 'segnalazione non raggruppabile' using errcode = '42501'; end if;
  perform pulse.audit('gruppo.aggiunta', 'report', p_report::text, p_group::text);
end $$;

-- Chi gestisce un'iniziativa: l'amministrazione o il referente assegnato.
create function pulse.can_manage_initiative(p_initiative uuid) returns boolean
language sql stable security definer set search_path = pulse, pg_temp as $$
  select exists (select 1 from pulse.initiatives i join pulse.profiles me on me.id = (select id from pulse.active_profile())
    where i.id = p_initiative and (me.role = 'admin' or (me.role = 'referente' and i.referent_id = me.id)))
$$;

create function pulse.set_initiative_stage(p_id uuid, p_stage text, p_reason text, p_outcome text default null) returns void
language plpgsql security definer set search_path = pulse, pg_temp as $$
declare me pulse.profiles; cur pulse.initiatives; prop pulse.proposals;
begin
  me := pulse.require_role('referente', 'admin');
  if not pulse.can_manage_initiative(p_id) then raise exception 'non consentito' using errcode = '42501'; end if;
  perform pulse.check_reason(p_reason);
  select * into cur from pulse.initiatives where id = p_id;
  select * into prop from pulse.proposals where id = cur.proposal_id;
  if p_stage not in ('in_preparazione','in_corso','conclusa','sospesa') then raise exception 'fase non valida' using errcode = '22023'; end if;
  if cur.stage = 'conclusa' or cur.stage = p_stage then raise exception 'fase non modificabile' using errcode = '23505'; end if;
  if p_stage = 'in_corso' and prop.status::text <> 'in_realizzazione' then raise exception 'la proposta non è in realizzazione' using errcode = '23505'; end if;
  if p_stage = 'conclusa' and char_length(coalesce(p_outcome, '')) < 20 then raise exception 'esito mancante' using errcode = '22023'; end if;
  update pulse.initiatives set stage = p_stage, outcome = case when p_stage = 'conclusa' then p_outcome else outcome end, updated_at = now() where id = p_id;
  insert into pulse.status_history(target_type, target_id, from_status, to_status, actor_id, actor_role, reason) values ('initiative', p_id, cur.stage, p_stage, me.id, me.role, p_reason);
  perform pulse.audit('iniziativa.fase', 'initiative', p_id::text, cur.stage || ' → ' || p_stage);
end $$;

create function pulse.add_task(p_initiative uuid, p_title text) returns uuid
language plpgsql security definer set search_path = pulse, pg_temp as $$
declare me pulse.profiles; tid uuid;
begin
  me := pulse.require_role('referente', 'admin');
  if not pulse.can_manage_initiative(p_initiative) then raise exception 'non consentito' using errcode = '42501'; end if;
  if exists (select 1 from pulse.initiatives where id = p_initiative and stage = 'conclusa') then raise exception 'iniziativa conclusa' using errcode = '23505'; end if;
  perform pulse.text_safe(p_title, true);
  insert into pulse.tasks(initiative_id, title) values (p_initiative, p_title) returning id into tid;
  perform pulse.audit('iniziativa.attivita', 'initiative', p_initiative::text, p_title);
  return tid;
end $$;

create function pulse.task_action(p_task uuid, p_action text) returns void
language plpgsql security definer set search_path = pulse, pg_temp as $$
declare me pulse.profiles; t pulse.tasks; i pulse.initiatives; mgr boolean; member boolean;
begin
  me := pulse.active_profile();
  if me.id is null then raise exception 'non consentito' using errcode = '42501'; end if;
  select * into t from pulse.tasks where id = p_task; select * into i from pulse.initiatives where id = t.initiative_id;
  if t.id is null then raise exception 'attività non trovata' using errcode = 'P0002'; end if;
  mgr := pulse.can_manage_initiative(i.id);
  member := exists (select 1 from pulse.initiative_members where proposal_id = i.proposal_id and user_id = me.id and status = 'accettata');
  if not mgr and not (member and (me.suspended_until is null or me.suspended_until <= now())) then raise exception 'non consentito' using errcode = '42501'; end if;
  if i.stage in ('conclusa','sospesa') then raise exception 'iniziativa non attiva' using errcode = '23505'; end if;
  if p_action = 'prendi' then
    if mgr or t.status <> 'da_fare' then raise exception 'attività non disponibile' using errcode = '23505'; end if;
    update pulse.tasks set status = 'assegnata', assignee_id = me.id, updated_at = now() where id = p_task;
  elsif p_action in ('lascia','completa') then
    if t.status <> 'assegnata' or (not mgr and t.assignee_id <> me.id) then raise exception 'non consentito' using errcode = '42501'; end if;
    if p_action = 'lascia' then update pulse.tasks set status = 'da_fare', assignee_id = null, updated_at = now() where id = p_task;
    else update pulse.tasks set status = 'completata', updated_at = now() where id = p_task; end if;
  else raise exception 'azione non valida' using errcode = '22023'; end if;
end $$;

create function pulse.set_active(p_user uuid, p_active boolean, p_reason text) returns void
language plpgsql security definer set search_path = pulse, pg_temp as $$
declare me pulse.profiles;
begin
  me := pulse.require_role('admin');
  perform pulse.check_reason(p_reason);
  if p_user = me.id then raise exception 'non puoi disattivare te stesso' using errcode = '42501'; end if;
  update pulse.profiles set active = p_active where id = p_user;
  perform pulse.audit(case when p_active then 'utente.attivato' else 'utente.disattivato' end, 'profile', p_user::text, p_reason);
end $$;

-- Esportazione dei propri dati (diritto di accesso e portabilità): solo ciò che appartiene a chi chiede.
create function pulse.export_my_data() returns jsonb
language plpgsql stable security definer set search_path = pulse, pg_temp as $$
declare me pulse.profiles;
begin
  me := pulse.active_profile();
  if me.id is null then raise exception 'non consentito' using errcode = '42501'; end if;
  return jsonb_build_object(
    'profilo', (select to_jsonb(p) from pulse.profiles p where p.id = me.id),
    'segnalazioni', coalesce((select jsonb_agg(to_jsonb(r)) from pulse.reports r where r.author_id = me.id), '[]'),
    'proposte', coalesce((select jsonb_agg(to_jsonb(x)) from pulse.proposals x where x.author_id = me.id), '[]'),
    'sostegni', coalesce((select jsonb_agg(jsonb_build_object('proposta', s.proposal_id, 'data', s.created_at)) from pulse.proposal_support s where s.user_id = me.id), '[]'),
    'collaborazioni', coalesce((select jsonb_agg(to_jsonb(m)) from pulse.initiative_members m where m.user_id = me.id), '[]'));
end $$;

revoke all on function pulse.can_manage_initiative(uuid) from public, anon;
grant execute on function pulse.update_proposal_draft, pulse.submit_proposal, pulse.withdraw_report, pulse.withdraw_collaboration, pulse.add_to_group,
  pulse.can_manage_initiative, pulse.set_initiative_stage, pulse.add_task, pulse.task_action, pulse.set_active, pulse.export_my_data to authenticated;
