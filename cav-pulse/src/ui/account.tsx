import { useState } from "react";
import type { FormEvent } from "react";
import { ROLE_LABEL } from "../domain/labels";
import { isStaff } from "../domain/permissions";
import { Async, Link, userMessageOf, useApp, useData } from "./kit";
import { AField, PasswordInput, Recovery, SecretBox, Strength } from "./auth";

export function AccountPage() {
  const { api, me, toast, bump, tick } = useApp();
  const info = useData(() => api.accountInfo(), [tick]);
  const [cur, setCur] = useState(""); const [next, setNext] = useState(""); const [next2, setNext2] = useState(""); const [errs, setErrs] = useState<Record<string, string>>({});
  const [setup, setSetup] = useState<{ secret: string; uri: string } | null>(null); const [code, setCode] = useState(""); const [codes, setCodes] = useState<string[] | null>(null);
  const [offPw, setOffPw] = useState(""); const [offCode, setOffCode] = useState(""); const [off, setOff] = useState(false);
  const fail = (e: unknown) => { setErrs((e as { fields?: Record<string, string> }).fields ?? {}); toast(userMessageOf(e), "err"); };
  const sess = useData(async () => (await api.accountInfo()).simulatedSession ? [] : api.listSessions(), [tick]);
  const [busy, setBusy] = useState(false);
  const staff = isStaff(me.role);
  const caps = api.authCapabilities(); // ciò che il provider in uso offre davvero

  const changePw = async (e: FormEvent) => {
    e.preventDefault(); setErrs({});
    if (next !== next2) { setErrs({ next2: "Le due password non coincidono." }); return; }
    try { await api.changePassword(cur, next); setCur(""); setNext(""); setNext2(""); toast("Password cambiata. Gli altri accessi sono stati chiusi."); bump(); } catch (x) { fail(x); }
  };
  return (
    <>
      <div className="page-head"><div><h1>Account e sicurezza</h1><p>Qui gestisci l'accesso. Nessuno, nemmeno l'amministrazione, può vedere la tua password.</p></div></div>
      <Async s={info}>{(i) => (
        <div className="grid2">
          <section className="card" aria-labelledby="acc-h">
            <h2 id="acc-h">Il tuo account</h2>
            <dl className="kv"><dt>Nome nel servizio</dt><dd>{me.alias}</dd><dt>Ruolo</dt><dd>{ROLE_LABEL[me.role]}</dd><dt>Email</dt><dd>{i.email ?? "—"}</dd><dt>Email confermata</dt><dd>{i.emailVerified ? "Sì" : "No"}</dd><dt>Verifica in due passaggi</dt><dd>{i.mfaEnabled ? `Attiva · ${i.recoveryLeft} codici di recupero rimasti` : staff ? "Da configurare (obbligatoria)" : "Non attiva"}</dd></dl>
            {i.simulatedSession && <div className="alert info" role="note" style={{ marginTop: 12 }}>Questa è una sessione di prova senza credenziali: password e secondo fattore non sono impostabili. Esci e accedi con email e password.</div>}
            <p style={{ marginTop: 12 }}><small>Documenti: <Link to="/legale/privacy">Privacy</Link> · <Link to="/legale/termini">Regole</Link> · <Link to="/sicurezza">Sicurezza</Link> · <Link to="/info">Scarica o cancella i tuoi dati</Link></small></p>
          </section>
          {!i.simulatedSession && (
            <section className="card" aria-labelledby="pw-h2">
              <h2 id="pw-h2">Cambia password</h2>
              <form onSubmit={changePw} noValidate>
                <AField id="c-cur" label="Password attuale" error={errs.current}><PasswordInput id="c-cur" value={cur} onChange={setCur} auto="current-password" error={!!errs.current} /></AField>
                <AField id="c-new" label="Nuova password" error={errs.next}><PasswordInput id="c-new" value={next} onChange={setNext} auto="new-password" error={!!errs.next} describedBy="pw-h" /></AField>
                <Strength password={next} />
                <AField id="c-new2" label="Ripeti la nuova password" error={errs.next2}><PasswordInput id="c-new2" value={next2} onChange={setNext2} auto="new-password" error={!!errs.next2} /></AField>
                <button className="btn">Cambia password</button>
              </form>
            </section>
          )}
          {!i.simulatedSession && (
            <section className="card" aria-labelledby="mfa-h" style={{ gridColumn: "1 / -1" }}>
              <h2 id="mfa-h">Verifica in due passaggi</h2>
              {!caps.recoveryCodes && <p>Non sono previsti codici di recupero: se perdi l'app di autenticazione serve l'intervento dell'amministrazione.</p>}
              {codes ? <Recovery codes={codes} onOk={() => { setCodes(null); bump(); }} /> : i.mfaEnabled ? (
                <>
                  <div className="alert ok" role="status">È attiva: al login ti chiediamo anche un codice dall'app.</div>
                  {staff ? <p>Per il personale è obbligatoria e non si può disattivare.</p> : off ? (
                    <form onSubmit={async (e) => { e.preventDefault(); try { await api.mfaDisable(offPw, offCode); setOff(false); setOffPw(""); setOffCode(""); toast("Verifica in due passaggi disattivata."); bump(); } catch (x) { fail(x); } }} noValidate style={{ maxWidth: 420 }}>
                      <AField id="o-pw" label="Password" error={errs.password}><PasswordInput id="o-pw" value={offPw} onChange={setOffPw} auto="current-password" /></AField>
                      <AField id="o-code" label="Codice dell'app" error={errs.code}><input id="o-code" inputMode="numeric" autoComplete="one-time-code" value={offCode} onChange={(e) => setOffCode(e.target.value)} /></AField>
                      <div className="row"><button className="btn pink">Disattiva</button><button type="button" className="btn ghost" onClick={() => setOff(false)}>Annulla</button></div>
                    </form>
                  ) : <button className="btn ghost" onClick={() => setOff(true)}>Disattiva</button>}
                </>
              ) : setup ? (
                <form onSubmit={async (e) => { e.preventDefault(); try { const c = await api.mfaSetupConfirm(code); setSetup(null); setCode(""); if (c.length) setCodes(c); else { toast("Verifica in due passaggi attivata."); bump(); } } catch (x) { fail(x); } }} noValidate style={{ maxWidth: 520 }}>
                  <SecretBox secret={setup.secret} uri={setup.uri} />
                  <AField id="s-code" label="Codice a 6 cifre mostrato dall'app" error={errs.code}><input id="s-code" inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)} /></AField>
                  <div className="row"><button className="btn">Attiva</button><button type="button" className="btn ghost" onClick={() => setSetup(null)}>Annulla</button></div>
                </form>
              ) : (
                <>
                  <p>Aggiunge un codice monouso dal telefono: anche se qualcuno scoprisse la tua password non potrebbe entrare. {staff ? <b>Per il tuo ruolo è obbligatoria.</b> : "È facoltativa ma consigliata."}</p>
                  <button className="btn" onClick={async () => { try { setSetup(await api.mfaSetupStart()); } catch (x) { fail(x); } }}>Configura</button>
                </>
              )}
            </section>
          )}
          {!i.simulatedSession && (
            <section className="card" aria-labelledby="ses-h" style={{ gridColumn: "1 / -1" }}>
              <h2 id="ses-h">Dispositivi e sessioni</h2>
              <p>{caps.sessionList ? "Gli accessi aperti con il tuo account. Se non riconosci un dispositivo, chiudilo e cambia la password." : "Il servizio non mostra l'elenco dei dispositivi: se sospetti un accesso non tuo, chiudi tutti gli altri e cambia la password."}</p>
              <Async s={sess}>{(l) => (
                <>
                  <ul className="sessions">{l.map((x) => (
                    <li key={x.id}><span><b>{x.device}</b>{x.current && <> <span className="pill mint">questo dispositivo</span></>}{x.createdAt > 0 && <><br /><small>Accesso del {new Date(x.createdAt).toLocaleString("it-IT", { dateStyle: "medium", timeStyle: "short" })}</small></>}</span>
                      {caps.sessionRevokeOne && !x.current && <button className="btn ghost small" disabled={busy} onClick={async () => { setBusy(true); try { await api.revokeSession(x.id); toast("Sessione chiusa."); bump(); } catch (e) { fail(e); } finally { setBusy(false); } }}>Chiudi</button>}</li>
                  ))}</ul>
                  {(l.length > 1 || !caps.sessionList) && <button className="btn ghost" disabled={busy} onClick={async () => { setBusy(true); try { await api.revokeOtherSessions(); toast("Le altre sessioni sono state chiuse."); bump(); } catch (e) { fail(e); } finally { setBusy(false); } }}>Esci da tutti gli altri dispositivi</button>}
                </>
              )}</Async>
            </section>
          )}
        </div>
      )}</Async>
    </>
  );
}
