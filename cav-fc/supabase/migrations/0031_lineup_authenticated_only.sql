-- La formazione di una partita è visibile solo a chi ha effettuato l'accesso.
revoke execute on function public.match_lineup(uuid) from public, anon;
grant execute on function public.match_lineup(uuid) to authenticated;
