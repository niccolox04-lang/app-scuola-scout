-- =============================================================
-- CAV-FC · Migrazione 0032 · Fan-Cam su Supabase Realtime (nessun servizio esterno)
-- I fotogrammi viaggiano su un canale Broadcast PRIVATO "fancam:<partita>": non vengono salvati
-- da nessuna parte. Chi può inviare e chi può ricevere lo decide il database, ad ogni ingresso nel canale.
-- =============================================================

-- Dal nome del canale alla partita; qualunque altro nome non corrisponde a nulla.
create or replace function football.fancam_topic(p_topic text)
returns uuid language sql immutable set search_path = ''
as $$
  select case when p_topic ~ '^fancam:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
              then substr(p_topic, 8)::uuid end;
$$;

-- Chi guarda: ha chiamato fancam_join da meno di due minuti, con la diretta accesa e nei limiti di durata.
-- Lo staff può sempre guardare (moderazione).
create or replace function football.fancam_can_watch(p_match uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select p_match is not null
    and (select enabled from football.app_flags where key = 'fancam_public')
    and exists (select 1 from football.broadcasts b where b.match_id = p_match and football.fancam_is_live(b))
    and ((select core.is_staff())
         or exists (select 1 from football.broadcast_viewers v
                    where v.match_id = p_match and v.user_id = (select auth.uid())
                      and v.last_seen_at > now() - interval '2 minutes')
         or exists (select 1 from football.broadcasts b where b.match_id = p_match and b.broadcaster_id = (select auth.uid())));
$$;

-- Chi invia: solo l'operatore designato mentre la diretta è accesa; lo staff può inviare (e quindi
-- fermare) ma non un flusso video falso: il canale accetta messaggi dell'operatore o di tipo "stop" dello staff.
create or replace function football.fancam_can_send(p_match uuid, p_event text)
returns boolean language sql stable security definer set search_path = ''
as $$
  select p_match is not null
    and exists (select 1 from football.broadcasts b where b.match_id = p_match and football.fancam_is_live(b)
                and ((b.broadcaster_id = (select auth.uid()) and p_event in ('frame', 'stop'))
                     or ((select core.is_staff()) and p_event = 'stop')));
$$;

-- Il rinnovo del posto: lo spettatore lo chiama ogni 30 secondi mentre guarda.
-- (fancam_join già esegue upsert di last_seen_at.)

revoke all on function football.fancam_topic(text) from public, anon;
revoke all on function football.fancam_can_watch(uuid) from public, anon;
revoke all on function football.fancam_can_send(uuid, text) from public, anon;
grant execute on function football.fancam_topic(text), football.fancam_can_watch(uuid), football.fancam_can_send(uuid, text) to authenticated;

-- Le regole sul canale esistono solo dove c'è Realtime (nel database locale di prova non c'è).
do $$
begin
  if to_regclass('realtime.messages') is not null then
    execute $p$
      create policy fancam_receive on realtime.messages for select to authenticated
      using (extension = 'broadcast' and football.fancam_can_watch(football.fancam_topic((select realtime.topic()))))
    $p$;
    execute $p$
      create policy fancam_send on realtime.messages for insert to authenticated
      with check (extension = 'broadcast'
        and football.fancam_can_send(football.fancam_topic((select realtime.topic())), event))
    $p$;
  end if;
end $$;
