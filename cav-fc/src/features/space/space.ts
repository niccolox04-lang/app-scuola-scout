import type { AgendaItem, MyStats } from '../../services/spaceService';

export const AGENDA_LABEL: Record<string, string> = {
  match: 'Partita', callup: 'Convocazione', prediction: 'Pronostico', mvp: 'Voto MVP', market: 'Mercato Fanta',
};

const pad = (n: number) => String(n).padStart(2, '0');
const icsDate = (d: Date) => `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}00Z`;
const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');

// Calendario personale in formato iCalendar: contiene solo gli impegni dell'utente, scaricati sul suo dispositivo.
export function toIcs(items: AgendaItem[], now = new Date()): string {
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//CAV-FC//Calendario personale//IT', 'CALSCALE:GREGORIAN'];
  items.forEach((it, i) => {
    const start = new Date(it.at);
    if (Number.isNaN(start.getTime())) return;
    const end = new Date(start.getTime() + (it.kind === 'match' || it.kind === 'callup' ? 90 : 15) * 60000);
    lines.push('BEGIN:VEVENT', `UID:cavfc-${it.kind}-${it.source_id ?? i}-${start.getTime()}@cav-fc`, `DTSTAMP:${icsDate(now)}`,
      `DTSTART:${icsDate(start)}`, `DTEND:${icsDate(end)}`, `SUMMARY:${esc(`${AGENDA_LABEL[it.kind] ?? it.kind}: ${it.title}`)}`,
      ...(it.detail ? [`DESCRIPTION:${esc(it.detail)}`] : []), 'END:VEVENT');
  });
  lines.push('END:VCALENDAR');
  return lines.join('\r\n') + '\r\n';
}

export interface Badge { key: string; label: string; earned: boolean; hint: string }

// Riconoscimenti calcolati solo da dati reali dell'utente; nessuno è assegnato a mano.
export function badges(s: MyStats): Badge[] {
  const acc = s.predictions_settled > 0 ? s.predictions_correct / s.predictions_settled : 0;
  return [
    { key: 'first', label: 'Primo fischio', earned: s.attendance >= 1, hint: 'Registra la presenza a una partita' },
    { key: 'regular', label: 'Sempre al campo', earned: s.attendance >= 5, hint: '5 presenze verificate' },
    { key: 'oracle', label: 'Oracolo', earned: s.predictions_settled >= 5 && acc >= 0.6, hint: 'Almeno 60% di pronostici esatti su 5 chiusi' },
    { key: 'judge', label: 'Occhio di falco', earned: s.mvp_votes >= 3, hint: 'Vota il migliore in campo 3 volte' },
    { key: 'hundred', label: 'Quota 100', earned: s.points >= 100, hint: 'Raggiungi 100 punti' },
  ];
}
