-- CAV-Pulse · funzioni di LETTURA. NON APPLICATO a nessun database remoto. Verificato in locale (tests/sql.reads.test.ts).
--
-- Ogni lettura restituisce jsonb con la STESSA forma dei modelli usati dall'interfaccia (src/services/views.ts):
-- chiavi in camelCase, date arrotondate al giorno, nessun identificativo di autore, sostenitori o collaboratori.
-- Le funzioni controllano identità e ruolo sul database (active_profile, che per il personale richiede aal2); nulla arriva dal frontend.
-- Paginazione: limite 1..100 (predefinito 50), scostamento >= 0; i filtri sono parametri, mai SQL dinamico.
-- Le funzioni "_x" sono interne: non eseguibili dai client.

create function pulse._day(t timestamptz) returns text language sql immutable
as $$ select to_char(t at time zone 'UTC', 'YYYY-MM-DD') $$;

create function pulse._lim(p int) returns int language sql immutable as $$ select least(greatest(coalesce(p, 50), 1), 100) $$;
create function pulse._off(p int) returns int language sql immutable as $$ select greatest(coalesce(p, 0), 0) $$;
-- Testo da cercare: i caratteri jolly di LIKE sono resi letterali.
create function pulse._pat(p text) returns text language sql immutable
as $$ select case when nullif(trim(coalesce(p, '')), '') is null then null else '%' || replace(replace(replace(lower(left(trim(p), 80)), '\', '\\'), '%', '\%'), '_', '\_') || '%' end $$;

create function pulse._me() returns pulse.profiles language plpgsql stable security definer set search_path = pulse, pg_temp as $$
declare me pulse.profiles;
begin
  me := pulse.active_profile();
  if me.id is null then raise exception 'non autenticato' using errcode = '42501'; end if;
  return me;
end $$;

create function pulse._is_staff(me pulse.profiles) returns boolean language sql immutable as $$ select me.role in ('moderatore', 'admin') $$;
create function pulse._public_report(r pulse.reports) returns boolean language sql immutable
as $$ select r.visibility = 'standard' and r.status in ('pubblicata', 'presa_in_carico', 'risolta') $$;
create function pulse._public_proposal(p pulse.proposals) returns boolean language sql immutable
as $$ select p.moderation = 'approvata' and p.status <> 'bozza' $$;

create function pulse._history_json(p_type text, p_id uuid) returns jsonb language sql stable security definer set search_path = pulse, pg_temp as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', h.id, 'from', h.from_status, 'to', h.to_status, 'reason', h.reason, 'actorRole', h.actor_role,
    'date', pulse._day(h.created_at), 'demo', false) order by h.created_at, h.id), '[]'::jsonb)
  from pulse.status_history h where h.target_type = p_type and h.target_id = p_id
$$;

create function pulse._report_json(me pulse.profiles, r pulse.reports) returns jsonb language sql stable security definer set search_path = pulse, pg_temp as $$
  select jsonb_build_object(
    'id', r.id, 'title', r.title, 'description', r.description, 'category', r.category, 'sede', r.sede, 'topic', r.topic,
    'visibility', r.visibility, 'status', r.status, 'groupId', r.group_id,
    'groupTitle', (select g.title from pulse.report_groups g where g.id = r.group_id),
    'date', pulse._day(r.created_at), 'mine', coalesce(r.author_id = me.id, false),
    -- L'immagine non viaggia nel JSON: solo il percorso nel bucket PRIVATO, e solo a chi può vederla. Il file si apre con un URL firmato a scadenza breve.
    'image', null,
    'imagePath', case when r.image_path is not null and (coalesce(r.author_id = me.id, false) or pulse._is_staff(me) or (r.image_approved and pulse._public_report(r))) then r.image_path end,
    'imageApproved', r.image_approved,
    'moderationNote', case when coalesce(r.author_id = me.id, false) or pulse._is_staff(me) then r.moderation_note end,
    'flags', case when pulse._is_staff(me) then coalesce((select jsonb_agg(f.reason order by f.created_at) from pulse.abuse_flags f where f.target_id = r.id and f.status = 'aperta'), '[]'::jsonb) else '[]'::jsonb end,
    'history', case when coalesce(r.author_id = me.id, false) or pulse._is_staff(me) then pulse._history_json('report', r.id) else '[]'::jsonb end,
    'demo', false)
$$;

create function pulse._update_json(u pulse.updates) returns jsonb language sql stable security definer set search_path = pulse, pg_temp as $$
  select jsonb_build_object('id', u.id, 'proposalId', u.proposal_id, 'proposalTitle', coalesce((select p.title from pulse.proposals p where p.id = u.proposal_id), ''),
    'kind', u.kind, 'title', u.title, 'body', u.body, 'authorRole', u.author_role, 'date', pulse._day(u.created_at), 'demo', false)
$$;

create function pulse._group_json(me pulse.profiles, g pulse.report_groups) returns jsonb language sql stable security definer set search_path = pulse, pg_temp as $$
  select jsonb_build_object(
    'id', g.id, 'title', g.title, 'summary', g.summary, 'category', g.category, 'sede', g.sede, 'topic', g.topic, 'status', g.status,
    'date', pulse._day(g.updated_at),
    'widelyReported', (select count(distinct r.author_id) >= 5 from pulse.reports r where r.group_id = g.id and pulse._public_report(r)),
    'reports', coalesce((select jsonb_agg(pulse._report_json(me, r) order by r.created_at desc) from pulse.reports r where r.group_id = g.id and pulse._public_report(r)), '[]'::jsonb),
    'totalLinked', case when pulse._is_staff(me) then (select count(*) from pulse.reports r where r.group_id = g.id) end,
    'proposalIds', coalesce((select jsonb_agg(p.id order by p.created_at) from pulse.proposals p where p.group_id = g.id and pulse._public_proposal(p)), '[]'::jsonb),
    'demo', false)
$$;

create function pulse._proposal_json(me pulse.profiles, p pulse.proposals) returns jsonb language plpgsql stable security definer set search_path = pulse, pg_temp as $$
declare
  mine boolean := coalesce(p.author_id = me.id, false);
  staff boolean := pulse._is_staff(me);
  assigned boolean := p.referent_id is not null and p.referent_id = me.id and me.role = 'referente';
  open boolean := pulse._public_proposal(p);
  student boolean := me.role = 'studente';
  ruoli text[] := '{}';
  trans jsonb;
  mem pulse.initiative_members;
begin
  if mine and student then ruoli := array_append(ruoli, 'autore'); end if;
  if me.role = 'moderatore' then ruoli := array_append(ruoli, 'moderatore'); end if;
  if me.role = 'admin' then ruoli := array_append(ruoli, 'admin'); end if;
  if assigned then ruoli := array_append(ruoli, 'referente'); end if;
  if open or (mine and p.status = 'bozza') then
    select coalesce(jsonb_agg(t.a::text order by t.a), '[]'::jsonb) into trans from pulse.transizioni t
      where t.da = p.status and t.chi && ruoli and not (p.status = 'bozza' and t.a = 'raccolta_sostegno');
  else trans := '[]'::jsonb; end if;
  select * into mem from pulse.initiative_members m where m.proposal_id = p.id and m.user_id = me.id and m.status <> 'ritirata';
  return jsonb_build_object(
    'id', p.id, 'title', p.title, 'problem', p.problem, 'solution', p.solution, 'benefits', p.benefits, 'resources', p.resources, 'difficulties', p.difficulties,
    'kind', p.kind, 'category', p.category, 'sede', p.sede, 'topic', p.topic, 'status', p.status, 'moderation', p.moderation,
    'moderationNote', case when mine or staff then p.moderation_note end,
    'wantsCollaborators', p.wants_collaborators, 'collaboratorSkills', to_jsonb(p.collaborator_skills),
    'date', pulse._day(p.created_at), 'updatedDate', pulse._day(p.updated_at), 'mine', mine,
    'groupId', p.group_id, 'groupTitle', (select g.title from pulse.report_groups g where g.id = p.group_id),
    'hasReferent', p.referent_id is not null,
    'referentId', case when staff then p.referent_id end,
    'assignedToMe', assigned,
    'supportCount', (select count(*) from pulse.proposal_support s where s.proposal_id = p.id),
    'supportedByMe', exists (select 1 from pulse.proposal_support s where s.proposal_id = p.id and s.user_id = me.id),
    'canSupport', student and not mine and open and p.status in ('raccolta_sostegno', 'attesa_valutazione', 'trasferita_referente', 'in_valutazione'),
    'canCollaborate', student and not mine and open and p.wants_collaborators and mem.id is null
      and p.status in ('raccolta_sostegno', 'attesa_valutazione', 'trasferita_referente', 'in_valutazione', 'approvata', 'in_realizzazione'),
    'myCollaboration', case when mem.id is not null then jsonb_build_object('id', mem.id, 'status', mem.status, 'area', mem.area) end,
    'transitions', trans,
    'canPostUpdate', open and (assigned or me.role = 'admin'),
    'canManageCollaborations', assigned or me.role = 'admin' or (staff and p.referent_id is null),
    'initiativeId', (select i.id from pulse.initiatives i where i.proposal_id = p.id),
    'history', pulse._history_json('proposal', p.id),
    'updates', coalesce((select jsonb_agg(pulse._update_json(u) order by u.created_at desc, u.id) from pulse.updates u where u.proposal_id = p.id), '[]'::jsonb),
    'demo', false);
end $$;

create function pulse._can_manage_init(me pulse.profiles, i pulse.initiatives) returns boolean language sql immutable
as $$ select me.role = 'admin' or (me.role = 'referente' and i.referent_id = me.id) $$;

create function pulse._initiative_visible(me pulse.profiles, i pulse.initiatives) returns boolean language sql stable security definer set search_path = pulse, pg_temp
as $$ select exists (select 1 from pulse.proposals p where p.id = i.proposal_id and (pulse._public_proposal(p) or pulse._can_manage_init(me, i))) $$;

create function pulse._initiative_json(me pulse.profiles, i pulse.initiatives) returns jsonb language plpgsql stable security definer set search_path = pulse, pg_temp as $$
declare p pulse.proposals; manage boolean;
begin
  select * into p from pulse.proposals where id = i.proposal_id;
  manage := pulse._can_manage_init(me, i);
  return jsonb_build_object(
    'id', i.id, 'proposalId', i.proposal_id, 'proposalTitle', p.title, 'title', i.title, 'description', i.description, 'stage', i.stage, 'outcome', i.outcome,
    'category', p.category, 'sede', p.sede, 'topic', p.topic, 'proposalStatus', p.status, 'wantsCollaborators', p.wants_collaborators,
    'date', pulse._day(i.updated_at), 'canManage', manage,
    'isMember', coalesce(p.author_id = me.id, false) or exists (select 1 from pulse.initiative_members m where m.proposal_id = p.id and m.user_id = me.id and m.status = 'accettata'),
    'tasks', coalesce((select jsonb_agg(jsonb_build_object('id', t.id, 'title', t.title, 'status', t.status, 'mine', coalesce(t.assignee_id = me.id, false),
        'assignee', case when manage and t.assignee_id is not null then (select a.alias from pulse.profiles a where a.id = t.assignee_id) end) order by t.created_at, t.id)
      from pulse.tasks t where t.initiative_id = i.id), '[]'::jsonb),
    'updates', coalesce((select jsonb_agg(pulse._update_json(u) order by u.created_at desc, u.id) from pulse.updates u where u.proposal_id = p.id), '[]'::jsonb),
    'history', pulse._history_json('initiative', i.id),
    'demo', false);
end $$;

-- ====================== Segnalazioni ======================
create function pulse.list_reports(p_filters jsonb default '{}', p_limit int default 50, p_offset int default 0) returns jsonb
language plpgsql stable security definer set search_path = pulse, pg_temp as $$
declare me pulse.profiles := pulse._me(); pat text := pulse._pat(p_filters ->> 'text'); n int; items jsonb;
begin
  select count(*) into n from pulse.reports r where pulse._public_report(r)
    and (p_filters ->> 'category' is null or r.category = p_filters ->> 'category') and (p_filters ->> 'sede' is null or r.sede = p_filters ->> 'sede')
    and (p_filters ->> 'status' is null or r.status = p_filters ->> 'status') and (p_filters ->> 'topic' is null or r.topic = p_filters ->> 'topic')
    and (pat is null or lower(r.title || ' ' || r.description) like pat escape '\');
  select coalesce(jsonb_agg(pulse._report_json(me, x.r) order by x.created_at desc, x.id), '[]'::jsonb) into items from (
    select r as r, r.created_at, r.id from pulse.reports r where pulse._public_report(r)
      and (p_filters ->> 'category' is null or r.category = p_filters ->> 'category') and (p_filters ->> 'sede' is null or r.sede = p_filters ->> 'sede')
      and (p_filters ->> 'status' is null or r.status = p_filters ->> 'status') and (p_filters ->> 'topic' is null or r.topic = p_filters ->> 'topic')
      and (pat is null or lower(r.title || ' ' || r.description) like pat escape '\')
    order by r.created_at desc, r.id limit pulse._lim(p_limit) offset pulse._off(p_offset)) x;
  return jsonb_build_object('items', items, 'total', n);
end $$;

create function pulse.my_reports(p_limit int default 50, p_offset int default 0) returns jsonb
language plpgsql stable security definer set search_path = pulse, pg_temp as $$
declare me pulse.profiles := pulse._me();
begin
  return jsonb_build_object(
    'items', coalesce((select jsonb_agg(pulse._report_json(me, x.r) order by x.created_at desc, x.id) from (select r as r, r.created_at, r.id from pulse.reports r where r.author_id = me.id
      order by r.created_at desc, r.id limit pulse._lim(p_limit) offset pulse._off(p_offset)) x), '[]'::jsonb),
    'total', (select count(*) from pulse.reports r where r.author_id = me.id));
end $$;

-- Non volatile: la lettura di una riservata da parte della moderazione viene registrata nel registro.
create function pulse.get_report(p_id uuid) returns jsonb language plpgsql volatile security definer set search_path = pulse, pg_temp as $$
declare me pulse.profiles := pulse._me(); r pulse.reports;
begin
  select * into r from pulse.reports where id = p_id;
  -- stesso errore per "non esiste" e "non puoi vederla"
  if r.id is null or not (pulse._public_report(r) or coalesce(r.author_id = me.id, false) or pulse._is_staff(me)) then raise exception 'non trovata' using errcode = 'P0002'; end if;
  if r.visibility = 'riservata' and r.author_id is distinct from me.id then perform pulse.audit('riservata.lettura', 'report', r.id::text); end if;
  return pulse._report_json(me, r);
end $$;

create function pulse.staff_reports(p_limit int default 50, p_offset int default 0) returns jsonb
language plpgsql stable security definer set search_path = pulse, pg_temp as $$
declare me pulse.profiles := pulse._me();
begin
  if not pulse._is_staff(me) then raise exception 'non consentito' using errcode = '42501'; end if;
  return jsonb_build_object(
    'items', coalesce((select jsonb_agg(pulse._report_json(me, x.r) order by x.created_at desc, x.id) from (select r as r, r.created_at, r.id from pulse.reports r where r.status <> 'ritirata'
      order by r.created_at desc, r.id limit pulse._lim(p_limit) offset pulse._off(p_offset)) x), '[]'::jsonb),
    'total', (select count(*) from pulse.reports r where r.status <> 'ritirata'));
end $$;

-- ====================== Problemi (gruppi) ======================
create function pulse.list_groups(p_filters jsonb default '{}', p_limit int default 50, p_offset int default 0) returns jsonb
language plpgsql stable security definer set search_path = pulse, pg_temp as $$
declare me pulse.profiles := pulse._me(); pat text := pulse._pat(p_filters ->> 'text');
begin
  return jsonb_build_object(
    'items', coalesce((select jsonb_agg(pulse._group_json(me, x.g) order by x.updated_at desc, x.id) from (
      select g as g, g.updated_at, g.id from pulse.report_groups g where
        (p_filters ->> 'category' is null or g.category = p_filters ->> 'category') and (p_filters ->> 'sede' is null or g.sede = p_filters ->> 'sede')
        and (p_filters ->> 'status' is null or g.status = p_filters ->> 'status') and (p_filters ->> 'topic' is null or g.topic = p_filters ->> 'topic')
        and (pat is null or lower(g.title || ' ' || g.summary) like pat escape '\')
      order by g.updated_at desc, g.id limit pulse._lim(p_limit) offset pulse._off(p_offset)) x), '[]'::jsonb),
    'total', (select count(*) from pulse.report_groups g where
        (p_filters ->> 'category' is null or g.category = p_filters ->> 'category') and (p_filters ->> 'sede' is null or g.sede = p_filters ->> 'sede')
        and (p_filters ->> 'status' is null or g.status = p_filters ->> 'status') and (p_filters ->> 'topic' is null or g.topic = p_filters ->> 'topic')
        and (pat is null or lower(g.title || ' ' || g.summary) like pat escape '\')));
end $$;

create function pulse.get_group(p_id uuid) returns jsonb language plpgsql stable security definer set search_path = pulse, pg_temp as $$
declare me pulse.profiles := pulse._me(); g pulse.report_groups;
begin
  select * into g from pulse.report_groups where id = p_id;
  if g.id is null then raise exception 'non trovato' using errcode = 'P0002'; end if;
  return pulse._group_json(me, g);
end $$;

-- ====================== Proposte ======================
create function pulse.list_proposals(p_filters jsonb default '{}', p_limit int default 50, p_offset int default 0) returns jsonb
language plpgsql stable security definer set search_path = pulse, pg_temp as $$
declare me pulse.profiles := pulse._me(); pat text := pulse._pat(p_filters ->> 'text'); by_recent boolean := (p_filters ->> 'sort') = 'recenti';
  need boolean := coalesce((p_filters ->> 'needsCollaborators')::boolean, false);
begin
  return jsonb_build_object(
    'items', coalesce((select jsonb_agg(pulse._proposal_json(me, x.p) order by case when by_recent then null else x.sup end desc nulls last, x.created_at desc, x.id) from (
      select p as p, p.created_at, p.id, (select count(*) from pulse.proposal_support s where s.proposal_id = p.id) as sup
      from pulse.proposals p where pulse._public_proposal(p)
        and (p_filters ->> 'category' is null or p.category = p_filters ->> 'category') and (p_filters ->> 'sede' is null or p.sede = p_filters ->> 'sede')
        and (p_filters ->> 'status' is null or p.status::text = p_filters ->> 'status') and (p_filters ->> 'topic' is null or p.topic = p_filters ->> 'topic')
        and (pat is null or lower(p.title || ' ' || p.problem || ' ' || p.solution) like pat escape '\')
        and (not need or (p.wants_collaborators and p.status in ('raccolta_sostegno', 'attesa_valutazione', 'trasferita_referente', 'in_valutazione', 'approvata', 'in_realizzazione')))
      order by case when by_recent then null else (select count(*) from pulse.proposal_support s where s.proposal_id = p.id) end desc nulls last, p.created_at desc, p.id
      limit pulse._lim(p_limit) offset pulse._off(p_offset)) x), '[]'::jsonb),
    'total', (select count(*) from pulse.proposals p where pulse._public_proposal(p)
        and (p_filters ->> 'category' is null or p.category = p_filters ->> 'category') and (p_filters ->> 'sede' is null or p.sede = p_filters ->> 'sede')
        and (p_filters ->> 'status' is null or p.status::text = p_filters ->> 'status') and (p_filters ->> 'topic' is null or p.topic = p_filters ->> 'topic')
        and (pat is null or lower(p.title || ' ' || p.problem || ' ' || p.solution) like pat escape '\')
        and (not need or (p.wants_collaborators and p.status in ('raccolta_sostegno', 'attesa_valutazione', 'trasferita_referente', 'in_valutazione', 'approvata', 'in_realizzazione')))));
end $$;

create function pulse.my_proposals(p_limit int default 50, p_offset int default 0) returns jsonb
language plpgsql stable security definer set search_path = pulse, pg_temp as $$
declare me pulse.profiles := pulse._me();
begin
  return jsonb_build_object(
    'items', coalesce((select jsonb_agg(pulse._proposal_json(me, x.p) order by x.created_at desc, x.id) from (select p as p, p.created_at, p.id from pulse.proposals p where p.author_id = me.id
      order by p.created_at desc, p.id limit pulse._lim(p_limit) offset pulse._off(p_offset)) x), '[]'::jsonb),
    'total', (select count(*) from pulse.proposals p where p.author_id = me.id));
end $$;

create function pulse.get_proposal(p_id uuid) returns jsonb language plpgsql stable security definer set search_path = pulse, pg_temp as $$
declare me pulse.profiles := pulse._me(); p pulse.proposals;
begin
  select * into p from pulse.proposals where id = p_id;
  if p.id is null or not (pulse._public_proposal(p) or coalesce(p.author_id = me.id, false) or (p.referent_id is not null and p.referent_id = me.id)
    or (pulse._is_staff(me) and p.moderation <> 'non_inviata')) then raise exception 'non trovata' using errcode = 'P0002'; end if;
  return pulse._proposal_json(me, p);
end $$;

create function pulse.staff_proposals(p_limit int default 50, p_offset int default 0) returns jsonb
language plpgsql stable security definer set search_path = pulse, pg_temp as $$
declare me pulse.profiles := pulse._me();
begin
  if not (pulse._is_staff(me) or me.role = 'referente') then raise exception 'non consentito' using errcode = '42501'; end if;
  return jsonb_build_object(
    'items', coalesce((select jsonb_agg(pulse._proposal_json(me, x.p) order by x.updated_at desc, x.id) from (select p as p, p.updated_at, p.id from pulse.proposals p
      where p.moderation <> 'non_inviata' and (me.role <> 'referente' or p.referent_id = me.id)
      order by p.updated_at desc, p.id limit pulse._lim(p_limit) offset pulse._off(p_offset)) x), '[]'::jsonb),
    'total', (select count(*) from pulse.proposals p where p.moderation <> 'non_inviata' and (me.role <> 'referente' or p.referent_id = me.id)));
end $$;

-- ====================== Iniziative, aggiornamenti, collaborazioni ======================
create function pulse.list_initiatives(p_filters jsonb default '{}', p_limit int default 50, p_offset int default 0) returns jsonb
language plpgsql stable security definer set search_path = pulse, pg_temp as $$
declare me pulse.profiles := pulse._me(); pat text := pulse._pat(p_filters ->> 'text');
begin
  return jsonb_build_object(
    'items', coalesce((select jsonb_agg(pulse._initiative_json(me, x.i) order by x.updated_at desc, x.id) from (
      select i as i, i.updated_at, i.id from pulse.initiatives i join pulse.proposals p on p.id = i.proposal_id where pulse._initiative_visible(me, i)
        and (p_filters ->> 'category' is null or p.category = p_filters ->> 'category') and (p_filters ->> 'sede' is null or p.sede = p_filters ->> 'sede')
        and (p_filters ->> 'status' is null or i.stage = p_filters ->> 'status') and (p_filters ->> 'topic' is null or p.topic = p_filters ->> 'topic')
        and (pat is null or lower(i.title || ' ' || i.description) like pat escape '\')
      order by i.updated_at desc, i.id limit pulse._lim(p_limit) offset pulse._off(p_offset)) x), '[]'::jsonb),
    'total', (select count(*) from pulse.initiatives i join pulse.proposals p on p.id = i.proposal_id where pulse._initiative_visible(me, i)
        and (p_filters ->> 'category' is null or p.category = p_filters ->> 'category') and (p_filters ->> 'sede' is null or p.sede = p_filters ->> 'sede')
        and (p_filters ->> 'status' is null or i.stage = p_filters ->> 'status') and (p_filters ->> 'topic' is null or p.topic = p_filters ->> 'topic')
        and (pat is null or lower(i.title || ' ' || i.description) like pat escape '\')));
end $$;

create function pulse.get_initiative(p_id uuid) returns jsonb language plpgsql stable security definer set search_path = pulse, pg_temp as $$
declare me pulse.profiles := pulse._me(); i pulse.initiatives;
begin
  select * into i from pulse.initiatives where id = p_id;
  if i.id is null or not pulse._initiative_visible(me, i) then raise exception 'non trovata' using errcode = 'P0002'; end if;
  return pulse._initiative_json(me, i);
end $$;

create function pulse.list_updates(p_kind text default null, p_limit int default 50, p_offset int default 0) returns jsonb
language plpgsql stable security definer set search_path = pulse, pg_temp as $$
declare me pulse.profiles := pulse._me();
begin
  if p_kind is not null and p_kind not in ('aggiornamento', 'risultato') then raise exception 'tipo non valido' using errcode = '22023'; end if;
  return jsonb_build_object(
    'items', coalesce((select jsonb_agg(pulse._update_json(x.u) order by x.created_at desc, x.id) from (select u as u, u.created_at, u.id from pulse.updates u
      join pulse.proposals p on p.id = u.proposal_id where pulse._public_proposal(p) and (p_kind is null or u.kind = p_kind)
      order by u.created_at desc, u.id limit pulse._lim(p_limit) offset pulse._off(p_offset)) x), '[]'::jsonb),
    'total', (select count(*) from pulse.updates u join pulse.proposals p on p.id = u.proposal_id where pulse._public_proposal(p) and (p_kind is null or u.kind = p_kind)));
end $$;

create function pulse.list_collaborations(p_proposal uuid) returns jsonb language plpgsql stable security definer set search_path = pulse, pg_temp as $$
declare me pulse.profiles := pulse._me(); p pulse.proposals;
begin
  select * into p from pulse.proposals where id = p_proposal;
  if p.id is null then raise exception 'non trovata' using errcode = 'P0002'; end if;
  if not coalesce(me.role = 'admin' or (me.role = 'referente' and p.referent_id = me.id) or (me.role = 'moderatore' and p.referent_id is null), false) then raise exception 'non consentito' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', m.id, 'alias', coalesce((select a.alias from pulse.profiles a where a.id = m.user_id), 'Account rimosso'),
    'area', m.area, 'availability', m.availability, 'status', m.status) order by m.created_at, m.id) from pulse.initiative_members m where m.proposal_id = p.id and m.status <> 'ritirata'), '[]'::jsonb);
end $$;

-- ====================== Gestione ======================
create function pulse.moderation_queue() returns jsonb language plpgsql stable security definer set search_path = pulse, pg_temp as $$
declare me pulse.profiles := pulse._me();
begin
  if not pulse._is_staff(me) then raise exception 'non consentito' using errcode = '42501'; end if;
  return jsonb_build_object(
    'reports', coalesce((select jsonb_agg(pulse._report_json(me, r) order by r.created_at, r.id) from pulse.reports r where r.status = 'in_revisione'), '[]'::jsonb),
    'proposals', coalesce((select jsonb_agg(pulse._proposal_json(me, p) order by p.created_at, p.id) from pulse.proposals p where p.moderation = 'in_revisione'), '[]'::jsonb),
    'reservedOpen', coalesce((select jsonb_agg(pulse._report_json(me, r) order by r.created_at, r.id) from pulse.reports r where r.visibility = 'riservata' and r.status = 'presa_in_carico'), '[]'::jsonb));
end $$;

create function pulse.list_referents() returns jsonb language plpgsql stable security definer set search_path = pulse, pg_temp as $$
declare me pulse.profiles := pulse._me();
begin
  if not pulse._is_staff(me) then raise exception 'non consentito' using errcode = '42501'; end if;
  return coalesce((select jsonb_agg(jsonb_build_object('id', p.id, 'alias', p.alias) order by p.alias, p.id) from pulse.profiles p where p.role = 'referente' and p.active), '[]'::jsonb);
end $$;

create function pulse.list_flags(p_limit int default 50, p_offset int default 0) returns jsonb language plpgsql stable security definer set search_path = pulse, pg_temp as $$
declare me pulse.profiles := pulse._me();
begin
  if not pulse._is_staff(me) then raise exception 'non consentito' using errcode = '42501'; end if;
  return jsonb_build_object(
    'items', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'targetType', x.target_type, 'targetId', x.target_id,
        'targetTitle', coalesce((select r.title from pulse.reports r where x.target_type = 'report' and r.id = x.target_id), (select p.title from pulse.proposals p where x.target_type = 'proposal' and p.id = x.target_id), '(rimosso)'),
        'reason', x.reason, 'status', x.status, 'resolutionNote', x.resolution_note, 'date', pulse._day(x.created_at)) order by x.created_at desc, x.id)
      from (select f.* from pulse.abuse_flags f order by f.created_at desc, f.id limit pulse._lim(p_limit) offset pulse._off(p_offset)) x), '[]'::jsonb),
    'total', (select count(*) from pulse.abuse_flags));
end $$;

create function pulse.list_users(p_limit int default 100, p_offset int default 0) returns jsonb language plpgsql stable security definer set search_path = pulse, pg_temp as $$
declare me pulse.profiles := pulse._me();
begin
  if me.role <> 'admin' then raise exception 'non consentito' using errcode = '42501'; end if;
  return jsonb_build_object(
    'items', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'alias', x.alias, 'role', x.role, 'sede', x.sede, 'active', x.active, 'suspendedUntil', x.suspended_until, 'demo', false)
        order by x.created_at, x.id) from (select p.* from pulse.profiles p order by p.created_at, p.id limit pulse._lim(p_limit) offset pulse._off(p_offset)) x), '[]'::jsonb),
    'total', (select count(*) from pulse.profiles));
end $$;

create function pulse.list_audit(p_limit int default 100, p_offset int default 0) returns jsonb language plpgsql stable security definer set search_path = pulse, pg_temp as $$
declare me pulse.profiles := pulse._me();
begin
  if me.role <> 'admin' then raise exception 'non consentito' using errcode = '42501'; end if;
  return jsonb_build_object(
    'items', coalesce((select jsonb_agg(jsonb_build_object('id', x.id, 'actorAlias', coalesce((select a.alias from pulse.profiles a where a.id = x.actor_id), '—'), 'actorRole', x.actor_role,
        'action', x.action, 'targetType', x.target_type, 'targetId', x.target_id, 'detail', x.detail, 'at', x.created_at) order by x.created_at desc, x.id desc)
      from (select l.* from pulse.audit_logs l order by l.created_at desc, l.id desc limit pulse._lim(p_limit) offset pulse._off(p_offset)) x), '[]'::jsonb),
    'total', (select count(*) from pulse.audit_logs));
end $$;

-- Profilo di chi chiede: la stessa forma di "me" nell'interfaccia.
create function pulse.my_profile() returns jsonb language plpgsql stable security definer set search_path = pulse, pg_temp as $$
declare me pulse.profiles := pulse._me();
begin
  return jsonb_build_object('id', me.id, 'alias', me.alias, 'role', me.role, 'sede', me.sede, 'suspendedUntil', me.suspended_until);
end $$;

-- ====================== Correzione di sicurezza (NULL nel controllo dei permessi) ======================
-- In review_collaboration (0002) la condizione "referente assegnato" con referent_id NULL valeva NULL, e "not NULL" non blocca:
-- un referente poteva accettare o rifiutare collaborazioni di proposte NON assegnate a lui. Ora il controllo è esplicito.
create or replace function pulse.review_collaboration(p_member uuid, p_accept boolean) returns void
language plpgsql security definer set search_path = pulse, pg_temp as $$
declare me pulse.profiles; prop pulse.proposals; m pulse.initiative_members;
begin
  me := pulse.require_role('moderatore', 'referente', 'admin');
  select * into m from pulse.initiative_members where id = p_member and status in ('in_attesa', 'accettata', 'rifiutata');
  if m.id is null then raise exception 'non trovata' using errcode = 'P0002'; end if;
  select * into prop from pulse.proposals where id = m.proposal_id;
  if not coalesce(me.role = 'admin' or (me.role = 'referente' and prop.referent_id = me.id) or (me.role = 'moderatore' and prop.referent_id is null), false) then raise exception 'non consentito' using errcode = '42501'; end if;
  update pulse.initiative_members set status = case when p_accept then 'accettata' else 'rifiutata' end where id = p_member;
  perform pulse.audit('collaborazione.' || case when p_accept then 'accettata' else 'rifiutata' end, 'membership', p_member::text);
end $$;

-- ====================== Immagini: lettura e rimozione ======================
-- Le immagini restano in un bucket PRIVATO: si aprono solo con URL firmati a scadenza breve, generati dal client dell'utente.
-- La policy di lettura di 0003 consentiva solo al proprietario e alla moderazione: nessun altro studente avrebbe potuto vedere un'immagine APPROVATA.
-- Questa funzione (che aggira la RLS di pulse.reports in modo controllato) dice se un file appartiene a una segnalazione pubblica con immagine approvata.
create function pulse.image_is_public(p_name text) returns boolean language sql stable security definer set search_path = pulse, pg_temp
as $$ select exists (select 1 from pulse.reports r where r.image_path = p_name and r.image_approved and r.visibility = 'standard' and r.status in ('pubblicata', 'presa_in_carico', 'risolta')) $$;
revoke all on function pulse.image_is_public(text) from public, anon;
grant execute on function pulse.image_is_public to authenticated;
create policy pulse_images_select_public on storage.objects for select to authenticated using (bucket_id = 'pulse-images' and pulse.image_is_public(name));
-- Chi ha caricato un file può rimuoverlo (solo dalla propria cartella).
create policy pulse_images_delete_own on storage.objects for delete to authenticated using (bucket_id = 'pulse-images' and (storage.foldername(name))[1] = auth.uid()::text);

-- Il ritiro toglie l'immagine dalla segnalazione (come l'app): il file viene rimosso dal client e, in ogni caso, dalla funzione di conservazione.
create or replace function pulse.withdraw_report(p_id uuid) returns void
language plpgsql security definer set search_path = pulse, pg_temp as $$
declare me pulse.profiles;
begin
  me := pulse.require_role('studente');
  update pulse.reports set status = 'ritirata', group_id = null, image_path = null, image_approved = false, updated_at = now()
    where id = p_id and author_id = me.id and status in ('in_revisione', 'pubblicata');
  if not found then raise exception 'segnalazione non ritirabile' using errcode = '42501'; end if;
  insert into pulse.status_history(target_type, target_id, from_status, to_status, actor_id, actor_role, reason) values ('report', p_id, null, 'ritirata', me.id, me.role, 'Segnalazione ritirata dall''autore.');
end $$;

-- ====================== Permessi ======================
revoke all on function pulse._day(timestamptz), pulse._lim(int), pulse._off(int), pulse._pat(text), pulse._me(), pulse._is_staff(pulse.profiles),
  pulse._public_report(pulse.reports), pulse._public_proposal(pulse.proposals), pulse._history_json(text, uuid), pulse._report_json(pulse.profiles, pulse.reports),
  pulse._update_json(pulse.updates), pulse._group_json(pulse.profiles, pulse.report_groups), pulse._proposal_json(pulse.profiles, pulse.proposals),
  pulse._can_manage_init(pulse.profiles, pulse.initiatives), pulse._initiative_visible(pulse.profiles, pulse.initiatives), pulse._initiative_json(pulse.profiles, pulse.initiatives)
  from public, anon, authenticated;
revoke all on function pulse.list_reports, pulse.my_reports, pulse.get_report, pulse.staff_reports, pulse.list_groups, pulse.get_group, pulse.list_proposals, pulse.my_proposals,
  pulse.get_proposal, pulse.staff_proposals, pulse.list_initiatives, pulse.get_initiative, pulse.list_updates, pulse.list_collaborations, pulse.moderation_queue,
  pulse.list_referents, pulse.list_flags, pulse.list_users, pulse.list_audit, pulse.my_profile from public, anon;
grant execute on function pulse.list_reports, pulse.my_reports, pulse.get_report, pulse.staff_reports, pulse.list_groups, pulse.get_group, pulse.list_proposals, pulse.my_proposals,
  pulse.get_proposal, pulse.staff_proposals, pulse.list_initiatives, pulse.get_initiative, pulse.list_updates, pulse.list_collaborations, pulse.moderation_queue,
  pulse.list_referents, pulse.list_flags, pulse.list_users, pulse.list_audit, pulse.my_profile to authenticated;
