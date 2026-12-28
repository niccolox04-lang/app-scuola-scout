-- CAV-Pulse · approvazione dell'immagine allegata a una segnalazione. NON APPLICATO a nessun database remoto.
-- Prima di questa migrazione nessuna funzione poteva impostare image_approved = true: l'immagine non sarebbe mai diventata visibile.
-- Regole: solo moderazione/amministrazione (con secondo fattore), solo per segnalazioni standard già pubblicate o prese in carico, mai per le riservate.
create function pulse.approve_report_image(p_report uuid, p_approve boolean) returns void
language plpgsql security definer set search_path = pulse, pg_temp as $$
declare me pulse.profiles;
begin
  me := pulse.require_role('moderatore', 'admin');
  update pulse.reports set image_approved = coalesce(p_approve, false), updated_at = now()
    where id = p_report and image_path is not null and visibility = 'standard' and status in ('pubblicata', 'presa_in_carico');
  if not found then raise exception 'immagine non approvabile' using errcode = '22023'; end if;
  perform pulse.audit(case when p_approve then 'immagine.approvata' else 'immagine.negata' end, 'report', p_report::text);
end $$;
revoke all on function pulse.approve_report_image(uuid, boolean) from public, anon;
grant execute on function pulse.approve_report_image to authenticated;

-- Allineamento di moderate_report alla macchina a stati dell'applicazione (services/moderation.ts):
-- prima la funzione accettava solo approva/respingi/nascondi e senza controllare lo stato di partenza.
create or replace function pulse.moderate_report(p_report uuid, p_decision text, p_reason text) returns void
language plpgsql security definer set search_path = pulse, pg_temp as $$
declare r pulse.reports; me pulse.profiles; nuovo text; ammessi text[];
begin
  me := pulse.require_role('moderatore', 'admin');
  if char_length(trim(coalesce(p_reason, ''))) < 10 then raise exception 'motivazione obbligatoria' using errcode = '22023'; end if;
  select * into r from pulse.reports where id = p_report for update;
  if r.id is null or r.status = 'ritirata' then raise exception 'non trovata' using errcode = 'P0002'; end if;
  nuovo := case p_decision
    when 'approva' then case when r.visibility = 'riservata' then 'presa_in_carico' else 'pubblicata' end
    when 'respingi' then 'respinta' when 'nascondi' then 'nascosta'
    when 'presa_in_carico' then 'presa_in_carico' when 'risolta' then 'risolta'
    when 'ripristina' then case when r.visibility = 'riservata' then 'presa_in_carico' else 'pubblicata' end
    else null end;
  ammessi := case p_decision
    when 'approva' then '{in_revisione}' when 'respingi' then '{in_revisione,pubblicata}'
    when 'nascondi' then '{in_revisione,pubblicata,presa_in_carico,risolta}'
    when 'presa_in_carico' then '{pubblicata,in_revisione}' when 'risolta' then '{presa_in_carico,pubblicata}'
    when 'ripristina' then '{nascosta,respinta}' else '{}' end::text[];
  if nuovo is null then raise exception 'decisione non valida' using errcode = '22023'; end if;
  if not (r.status = any(ammessi)) then raise exception 'decisione non possibile nello stato attuale' using errcode = '23505'; end if;
  update pulse.reports set status = nuovo, updated_at = now(),
    moderation_note = case when p_decision in ('respingi', 'nascondi') then p_reason else moderation_note end,
    group_id = case when p_decision in ('respingi', 'nascondi') then null else group_id end,
    image_approved = case when p_decision in ('respingi', 'nascondi') then false else image_approved end
  where id = p_report;
  insert into pulse.status_history(target_type, target_id, from_status, to_status, actor_id, actor_role, reason) values ('report', p_report, r.status, nuovo, me.id, me.role, p_reason);
  insert into pulse.moderation_actions(actor_id, target_type, target_id, action, reason) values (me.id, 'report', p_report, p_decision, p_reason);
  perform pulse.audit('moderazione.' || p_decision, 'report', p_report::text, p_reason);
end $$;
