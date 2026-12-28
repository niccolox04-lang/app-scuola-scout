import type { FantasyState } from '../../services/fantasyService';
import { RULE_LABEL } from './squad';

// Regolamento: i valori mostrati sono quelli della stagione in corso, letti dal database.
export function FantasyRules({ state }: { state: FantasyState }) {
  const s = state.season;
  const rules = state.rules;
  return (
    <div className="fx-rules">
      <section className="fx-card">
        <h2 className="md-sub">Come si gioca, in breve</h2>
        <ol>
          <li>Scegli i giocatori veri del Cavour senza superare il budget. Più squadre virtuali possono avere lo stesso giocatore.</li>
          <li>Disponi i titolari secondo un modulo (difensori-centrocampisti-attaccanti, più il portiere).</li>
          <li>Nomina capitano e vice.</li>
          <li>Dopo la partita lo staff controlla i dati e convalida: solo allora arrivano i punti.</li>
        </ol>
      </section>
      <section className="fx-card">
        <h2 className="md-sub">Punteggi</h2>
        {!rules && <p>Il regolamento con i valori compare quando la stagione viene aperta.</p>}
        {rules && (
          <dl className="fx-points">
            {Object.keys(RULE_LABEL).filter((k) => k in rules).map((k) => (
              <div key={k}><dt>{RULE_LABEL[k]}</dt><dd className={rules[k] < 0 ? 'is-neg' : undefined}>{rules[k] > 0 ? '+' : ''}{rules[k]}</dd></div>
            ))}
          </dl>
        )}
        <p className="fx-note">Esempio con i valori standard: un attaccante che gioca (+2), segna (+5) e vince (+2) vale 9; se è il tuo capitano, 18.</p>
      </section>
      <section className="fx-card">
        <h2 className="md-sub">Scadenze, panchina e mercato</h2>
        <ul>
          <li>Vale l’ultima formazione salvata prima del calcio d’inizio. Le modifiche successive contano dalla partita dopo.</li>
          <li>Titolare assente: entra la prima riserva dello stesso ruolo che ha giocato. Se non c’è, quel posto vale zero.</li>
          <li>Capitano assente: il moltiplicatore passa al vice.</li>
          <li>Dopo la prima formazione i giocatori si cambiano solo nelle finestre di mercato{s ? `, al massimo ${s.transfers_per_window} per finestra` : ''}. Modulo, panchina e capitano si cambiano sempre.</li>
          <li>Chi hai già in squadra conserva il prezzo che hai pagato.</li>
          <li>Il bonus del migliore in campo entra quando il voto del pubblico è chiuso (sette giorni), con una nuova convalida.</li>
          <li>Gli errori si correggono: lo staff può rettificare gli eventi e ogni correzione manuale ha una motivazione registrata.</li>
        </ul>
        <p className="fx-note">Gioco gratuito: nessun denaro, scommessa, acquisto o premio economico.</p>
      </section>
    </div>
  );
}
