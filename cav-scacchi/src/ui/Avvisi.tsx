import { useState } from 'react';
import { accendiAvvisi, spegniAvvisi, useAvvisi } from '../lib/avvisi.ts';
import { useApp } from '../lib/contesto.tsx';
import { installata, suApple } from '../lib/installa.ts';
import { Tasto } from './Comuni.tsx';
import { Icona } from './Icona.tsx';

/** Accende e spegne gli avvisi. `sempre`: nelle impostazioni si vede anche quando sono già accesi o non disponibili. */
export function Avvisi({ sempre }: { sempre?: boolean }) {
  const { fail, toast } = useApp(); const [st, setSt] = useAvvisi(); const [busy, setBusy] = useState(false);
  const home = st === 'assenti' && suApple() && !installata();
  if (st === 'attesa' || (!sempre && st !== 'spenti' && !home)) return null;
  const cambia = async () => { setBusy(true); try { const n = st === 'accesi' ? await spegniAvvisi() : await accendiAvvisi(); setSt(n); if (n === 'accesi') toast('Ti avvisiamo quando tocca a te'); } catch (e) { fail(e instanceof Error && e.name === 'AppError' ? e : new Error('Non riesco ad accendere gli avvisi su questo browser.')); } setBusy(false); };
  return <section className="foglio installa"><Icona n="campana" piena={st === 'accesi'} /><div><h2>{st === 'accesi' ? 'Avvisi accesi' : 'Ti avvisiamo noi'}</h2>
    <p>{home ? <>Su iPhone gli avvisi funzionano dopo aver aggiunto l'app alla schermata Home: tocca <b>Condividi</b>, poi <b>Aggiungi alla schermata Home</b>.</> : st === 'negati' ? 'Hai bloccato le notifiche per questo sito. Puoi riattivarle dalle impostazioni del browser.' : st === 'assenti' ? 'Questo browser non può mostrare avvisi.' : 'Un avviso sul telefono quando tocca a te in una partita a giorni, o quando qualcuno ti sfida.'}</p></div>
    {(st === 'spenti' || st === 'accesi') && <Tasto tono={st === 'accesi' ? 'chiaro' : 'indaco'} attesa={busy} onClick={cambia}>{st === 'accesi' ? 'Spegni' : 'Accendi gli avvisi'}</Tasto>}</section>;
}
