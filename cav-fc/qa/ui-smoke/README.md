# Anteprima UI con dati SIMULATI (non è la suite ufficiale)

Monta i componenti reali con un backend finto in memoria (`harness.tsx`). Serve solo a guardare
l'interfaccia dei ruoli senza account: non prova il database e non sostituisce `npm test`.

    npm run preview:ui     # http://localhost:5174/?s=dash-admin

Scenari: auth, match, team, player, admin, staff, roles, captain, photo, publication, ann-coach, dash-fan, dash-player,
dash-captain, dash-coach, dash-admin, pending (eliminazione in attesa).
`run.cjs` è il vecchio controllo automatico: richiede playwright-core e va adattato.
