-- CAV-Pulse · creazione automatica del profilo alla registrazione. NON APPLICATO a nessun database remoto.
-- Il ruolo è SEMPRE "studente": ciò che arriva nei metadati dell'utente è sotto il controllo di chi si registra e non viene mai usato per i privilegi.
create function pulse.handle_new_user() returns trigger language plpgsql security definer set search_path = pulse, pg_temp as $$
declare a text; s text;
begin
  s := coalesce(new.raw_user_meta_data ->> 'sede', 'non_pertinente');
  if s not in ('centrale','succursale') then s := 'non_pertinente'; end if;
  loop
    a := 'Studente ' || (1000 + floor(random() * 9000))::int;
    exit when not exists (select 1 from pulse.profiles where alias = a);
  end loop;
  insert into pulse.profiles(id, alias, role, sede) values (new.id, a, 'studente', s);
  return new;
end $$;
revoke all on function pulse.handle_new_user() from public, anon, authenticated;
create trigger on_auth_user_created after insert on auth.users for each row execute function pulse.handle_new_user();
