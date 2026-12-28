-- 0017 · STATO: APPLICATA su hrgxlpeejmeritpznowv (cavfc_0017_role_enum). team_manager -> coach; nuovo ruolo captain.
alter type core.app_role rename value 'team_manager' to 'coach';
alter type core.app_role add value if not exists 'captain';
