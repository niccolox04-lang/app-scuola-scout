# CAV-FC

Piattaforma sportiva della squadra del Liceo Classico Cavour.

## Stato del progetto

| Area | Stato |
|---|---|
| Documentazione (decisioni, accesso, dati, gamification, test, privacy) | SCRITTA |
| Migrazioni Supabase 0001–0026 | APPLICATE al progetto cav-fc (6 dicembre 2026) |
| Frontend | COMPILA; flussi con utenti reali NON VERIFICATI |
| Notifiche in-app, preferenze, eliminazione account, calendario partite | IMPLEMENTATI e provati su database locale; non provati con utenti reali |
| Email di notifica | PREDISPOSTE, NON ATTIVE (docs/15) |
| Test | 69 test unitari, 30 sul database locale, build superata (6 dicembre 2026, docs/13) |
| Deploy | NON AUTORIZZATO (D-004) |

## Ordine di applicazione delle migrazioni (solo progetto di TEST)

1. `0001_core_access.sql`
2. `0002_security_audit.sql`
3. `0003_football.sql`
4. `0004_game.sql`
5. `0005_community.sql`
6. `0006_public_api.sql`
7. `0007_auth_profile.sql`
8. `0008_nickname_dashboard.sql`
9. `0009_gamification_checkin.sql`
10. `0010_team_matches_mvp.sql`
11. `0011_admin_lineups_mfa.sql`

## Configurazione manuale nel dashboard Supabase

- Authentication > Hooks > Before User Created: selezionare `auth_hooks.before_user_created`.
- Authentication > SMTP: configurare Brevo (credenziali solo nel dashboard).
- Settings > API > Exposed schemas: lasciare solo `public`. Non aggiungere `core`, `game`, `community`, `security`.
- Verificare che l'hook e le policy si comportino come descritto in `docs/04-test-plan.md`.

## Sviluppo

```bash
cp .env.example .env.local   # compilare con i valori del progetto di TEST
npm install
npm test
npm run test:db   # tutte le migrazioni su un Postgres in memoria, con utenti finti
npm run build
npm run dev
```

Modalità DEMO: se le variabili Supabase non sono presenti, l'app si avvia in modalità DEMO con dati dimostrativi chiaramente segnalati. Nessun dato viene salvato.

## Documenti

- `docs/00-decisioni.md`: registro delle decisioni.
- `docs/01-modello-accesso.md`: registrazione e restrizione di dominio.
- `docs/02-modello-dati.md`: schema e invarianti.
- `docs/03-gamification.md`: regole dei punti.
- `docs/04-test-plan.md`: piano di test.
- `docs/05-privacy-checklist.md`: punti da validare legalmente.
- `docs/06-admin.md`: console amministrativa, bootstrap del primo admin, recupero MFA.
- `docs/07-full-project-audit.md`: audit completo e stato reale di ogni funzionalità.
- `docs/08-security-audit.md`: audit di sicurezza, rischi residui.
- `docs/09-release-readiness.md`: prontezza al lancio e prerequisiti.
- `docs/10-setup-supabase-brevo-netlify.md`: configurazione esterna da fare più avanti.
- `docs/11-adesione-giocatori.md`: adesione volontaria dei giocatori.
- `docs/12-stato-supabase.md`: stato reale dell'integrazione Supabase.
- `docs/13-sessione-2-verifica-e-stato.md`: diario delle sessioni e delle verifiche.
- `docs/14-ruoli.md`: ruoli e permessi.
- `docs/15-notifiche.md`: notifiche, consensi email e attivazione dell'invio.
- `docs/16-eliminazione-account.md`: eliminazione dell'account e conservazione.
