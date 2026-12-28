// Il paesaggio del Cammino: dal Po alle stelle, un luogo per mondo. Tutto disegnato in SVG, senza immagini da scaricare.
// Unità: il sentiero sta tra x = 0 e x = 400; quello che c'è oltre si vede solo sugli schermi larghi.
import { memo } from 'react';
import { seme } from '../contenuti/temi.ts';
import { Pezzo } from '../scacchiera/Scacchiera.tsx';

export const LUOGHI: Record<number, string> = { 2: 'In riva al Po', 3: 'Sotto la Mole', 4: 'Sul colle di Superga', 5: 'Alla Sacra di San Michele', 6: 'Al castello di Grinzane Cavour', 7: 'Ai piedi del Monviso', 8: 'Oltre le nuvole' };
const X0 = -900, X1 = 1300, LARGO = X1 - X0;
const PASSO = 108, PIEDE = 128, SU = 126, ESAME = 268 + SU, PORTA = 346 + SU;

/* ---- tracciato ---- */
export interface Punto { x: number; y: number }
/** Posizione delle tappe di un mondo; l'ultima è la porta dell'esame. */
export function tracciato(n: number, quante: number): { h: number; tappe: Punto[] } {
  const m = quante - 1; const h = 432 + SU + (m - 1) * PASSO + PIEDE; const verso = n % 2 ? -1 : 1;
  const tappe = Array.from({ length: m }, (_, i) => ({ x: 200 + verso * 104 * Math.sin(((i + 1) * Math.PI) / 4), y: h - PIEDE - i * PASSO }));
  return { h, tappe: [...tappe, { x: 200, y: ESAME }] };
}
/** Strada a scacchi: curva morbida tra le tappe, tagliata in caselle larghe quanto due pedoni. */
function strada(h: number, tappe: Punto[]) {
  const p = [{ x: 200, y: h + 70 }, { x: 200, y: h + 12 }, ...tappe.slice(0, -1), { x: 200, y: PORTA }, { x: 200, y: PORTA - 40 }];
  const fine: (Punto & { s: number })[] = [];
  for (let i = 1; i < p.length - 2; i++) for (let k = 0; k < 40; k++) {
    const t = k / 40, [a, b, c, d] = [p[i - 1], p[i], p[i + 1], p[i + 2]];
    const f = (u: 'x' | 'y') => 0.5 * (2 * b[u] + (c[u] - a[u]) * t + (2 * a[u] - 5 * b[u] + 4 * c[u] - d[u]) * t * t + (3 * b[u] - a[u] - 3 * c[u] + d[u]) * t ** 3);
    fine.push({ x: f('x'), y: f('y'), s: i - 1 });
  }
  const passi = [fine[0]]; let acc = 0;
  for (let i = 1; i < fine.length; i++) { acc += Math.hypot(fine[i].x - fine[i - 1].x, fine[i].y - fine[i - 1].y); if (acc >= 15) { passi.push(fine[i]); acc = 0; } }
  const nor = passi.map((_, i) => { const a = passi[Math.max(0, i - 1)], b = passi[Math.min(passi.length - 1, i + 1)]; const l = Math.hypot(b.x - a.x, b.y - a.y) || 1; return { x: -(b.y - a.y) / l, y: (b.x - a.x) / l }; });
  const pt = (i: number, w: number) => `${(passi[i].x + nor[i].x * w).toFixed(1)} ${(passi[i].y + nor[i].y * w).toFixed(1)}`;
  const lati = passi.map((_, i) => i);
  const bordo = `M${lati.map((i) => pt(i, 21)).join('L')}L${[...lati].reverse().map((i) => pt(i, -21)).join('L')}z`;
  const caselle = lati.slice(0, -1).flatMap((i) => [0, 1].map((r) => ({ s: passi[i].s, scura: (i + r) % 2 === 1, d: `M${pt(i, r ? 0 : 17)}L${pt(i + 1, r ? 0 : 17)}L${pt(i + 1, r ? -17 : 0)}L${pt(i, r ? -17 : 0)}z` })));
  const xa = (y: number) => passi.reduce((b, q) => (Math.abs(q.y - y) < Math.abs(b.y - y) ? q : b)).x;
  return { bordo, caselle, xa };
}

/* ---- oggetti: base al centro in (0,0), crescono verso l'alto ---- */
const Albero = () => <><rect x="-3" y="-18" width="6" height="20" className="p-tronco" /><circle cy="-36" r="21" className="p-d1" /><circle cx="-6" cy="-42" r="12" className="p-d2" /></>;
const Cipresso = () => <><path className="p-d1" d="M0-70c10 20 13 48 7 70H-7c-6-22-3-50 7-70z" /><path className="p-d2" d="M0-70c-10 20-13 48-7 70h5c-3-24-2-48 2-70z" /></>;
const Abete = () => <><rect x="-3" y="-10" width="6" height="12" className="p-tronco" /><path className="p-d1" d="M0-74l15 26h-7l13 20h-9l12 20h-48l12-20h-9l13-20h-7z" /><path className="p-neve" d="M0-74l15 26c-4 3-7-2-10 1s-6-1-9 1-6-4-11-2z" /></>;
const Siepe = () => <><path className="p-d1" d="M-28 0a11 11 0 0 1 6-19 15 15 0 0 1 27-6 12 12 0 0 1 17 9 9 9 0 0 1 4 16z" /><path className="p-d2" d="M-20-14a12 12 0 0 1 20-8 15 15 0 0 0-14 10 8 8 0 0 0-6-2z" /></>;
const Fiori = () => <>{[[-14, -6], [-4, -13], [7, -7], [15, -12], [2, -3]].map(([x, y], i) => <g key={i}><path d={`M${x} ${y}V2`} className="p-gambo" /><circle cx={x} cy={y} r="4" className={i % 2 ? 'p-fiore' : 'p-fiore2'} /><circle cx={x} cy={y} r="1.5" className="p-luce" /></g>)}</>;
const Pezzone = ({ p }: { p: string }) => <g className="p-pezzo"><ellipse cy="0" rx="21" ry="5" className="p-ombra" /><svg x="-27" y="-49" width="54" height="54" viewBox="0 0 45 45" overflow="visible"><Pezzo p={p} /></svg></g>;
const Palazzo = ({ v = 0 }: { v?: number }) => { const h = 56 + v * 16; return <><rect x="-26" y={-h} width="52" height={h} className="p-m1" /><rect x="10" y={-h} width="16" height={h} className="p-m2" /><path d={`M-30 ${-h}h60l-7-15h-46z`} className="p-tetto" />{Array.from({ length: 2 + v }, (_, r) => [-18, -5, 8].map((x) => <rect key={`${r}${x}`} x={x} y={-h + 9 + r * 16} width="7" height="10" rx="1" className="p-luce" />))}{[-20, -5, 10].map((x) => <path key={x} d={`M${x} 0v-9a5 5 0 0 1 10 0v9z`} className="p-buio" />)}</>; };
const Lampione = () => <><circle cy="-52" r="17" className="p-alone" /><path d="M0 0v-46" className="p-palo" /><path d="M-6-46h12l-2-13h-8z" className="p-luce" /><path d="M-6-59h12L0-65z" className="p-ferro" /><rect x="-5" y="-4" width="10" height="4" className="p-ferro" /></>;
const Torre = () => <><path d="M0-86v-24" className="p-palo" /><path d="M0-110c8-4 12 4 22 0v13c-10 4-14-4-22 0z" className="p-bandiera" /><path d="M-19 0v-66h-5v-20h9v7h8v-7h14v7h8v-7h9v20h-5V0z" className="p-m1" /><path d="M7 0v-66h17v-20h-9v7H7z" className="p-m2" /><path d="M-5-34a5 6 0 0 1 10 0v12H-5z" className="p-luce" /></>;
const Filari = () => <>{[0, 1, 2].map((r) => <g key={r} transform={`translate(${r * 7} ${-r * 13})`}><path d="M-46 0h92" className="p-palo" />{[-40, -26, -12, 2, 16, 30].map((x) => <g key={x}><ellipse cx={x + 5} cy="-5" rx="7" ry="6" className="p-d1" /><circle cx={x + 3} cy="-1" r="2" className="p-fiore" /><circle cx={x + 7} cy="0" r="2" className="p-fiore" /></g>)}</g>)}</>;
const Mongolfiera = () => <g className="p-vola"><path d="M-24-62a24 25 0 0 1 48 0c0 16-13 24-17 36H-7c-4-12-17-20-17-36z" className="p-bandiera" /><path d="M-9-62c0-14 4-23 9-25 5 2 9 11 9 25s-4 26-6 36h-6c-2-10-6-22-6-36z" className="p-m1" /><path d="M-6-26l2 12M6-26l-2 12" className="p-palo" /><rect x="-6" y="-15" width="12" height="9" rx="2" className="p-tronco" /></g>;
const Roccia = () => <><path d="M-30 0l8-24 14-14 12 8 14 6 14 24z" className="p-m2" /><path d="M-30 0l8-24 14-14 2 18-8 20z" className="p-m1" /></>;
const Rifugio = () => <><rect x="-24" y="-24" width="48" height="24" className="p-tronco" /><path d="M-32-22L0-50l32 28z" className="p-tetto" /><path d="M-32-22L0-50l32 28c-5 3-8-3-13-3S9-34 0-38c-6 6-11 6-17 9s-9 9-15 7z" className="p-neve" /><rect x="-16" y="-17" width="9" height="9" className="p-luce" /><rect x="4" y="-17" width="10" height="17" className="p-buio" /></>;
const Nube = () => <path d="M-46 0a13 13 0 0 1 4-25 20 20 0 0 1 36-10 16 16 0 0 1 27 8 13 13 0 0 1 21 27z" className="p-nube" />;
const Stella = ({ r = 7 }: { r?: number }) => <path className="p-stella" d={`M0 ${-r}Q${r * 0.14} ${-r * 0.14} ${r} 0Q${r * 0.14} ${r * 0.14} 0 ${r}Q${-r * 0.14} ${r * 0.14} ${-r} 0Q${-r * 0.14} ${-r * 0.14} 0 ${-r}z`} />;

const OGGETTI: Record<number, React.ReactNode[]> = {
  2: [<Albero />, <Fiori />, <Pezzone p="wP" />, <Siepe />, <Albero />, <Cipresso />, <Fiori />, <Pezzone p="wN" />],
  3: [<Palazzo />, <Lampione />, <Palazzo v={1} />, <Albero />, <Palazzo v={2} />, <Lampione />, <Pezzone p="wR" />, <Albero />],
  4: [<Cipresso />, <Albero />, <Pezzone p="wB" />, <Cipresso />, <Palazzo />, <Siepe />, <Cipresso />, <Lampione />],
  5: [<Torre />, <Roccia />, <Cipresso />, <Pezzone p="wN" />, <Roccia />, <Torre />, <Siepe />, <Pezzone p="wR" />],
  6: [<Filari />, <Cipresso />, <Mongolfiera />, <Filari />, <Palazzo />, <Siepe />, <Mongolfiera />, <Pezzone p="wB" />],
  7: [<Abete />, <Roccia />, <Abete />, <Rifugio />, <Abete />, <Pezzone p="wK" />, <Roccia />, <Abete />],
  8: [<Pezzone p="wQ" />, <Nube />, <Pezzone p="wP" />, <Nube />, <Pezzone p="wR" />, <Nube />, <Pezzone p="wN" />, <Pezzone p="wB" />],
};

/* ---- i luoghi: base in (0,0) ---- */
const colonne = (x0: number, n: number, dx: number, y: number, h: number, w = 4) => Array.from({ length: n }, (_, i) => <rect key={i} x={x0 + i * dx} y={y - h} width={w} height={h} className="p-m1" />);
const GranMadre = () => <><rect x="-66" y="-10" width="132" height="10" className="p-m2" /><rect x="-58" y="-18" width="116" height="8" className="p-m1" /><rect x="-46" y="-66" width="92" height="50" className="p-m2" /><path d="M-52-66a52 42 0 0 1 104 0z" className="p-d1" /><path d="M-52-66a52 42 0 0 1 40-41c-14 9-22 24-22 41z" className="p-d2" /><rect x="-9" y="-116" width="18" height="10" className="p-m1" /><rect x="-34" y="-60" width="68" height="44" className="p-buio" />{colonne(-34, 6, 12.7, -18, 40, 5)}<path d="M-40-58h80L0-80z" className="p-m1" /><path d="M-26-61h52L0-75z" className="p-m2" /></>;
const Mole = () => <><rect x="-42" y="-56" width="84" height="56" className="p-m1" /><rect x="14" y="-56" width="28" height="56" className="p-m2" />{[-34, -20, -6, 8, 22].map((x) => <path key={x} d={`M${x} 0v-24a6 6 0 0 1 12 0V0z`} className="p-luce" />)}<path d="M-46-56h92v-6h-92z" className="p-tetto" /><rect x="-36" y="-78" width="72" height="16" className="p-buio" />{colonne(-36, 9, 8.5, -62, 16)}<path d="M-39-78h78v-5h-78z" className="p-m1" /><path d="M-36-83C-32-112-20-138-9-150H9C20-138 32-112 36-83z" className="p-d1" /><path d="M-36-83C-32-112-20-138-9-150h7c-8 16-14 40-15 67z" className="p-d2" />{[-22, -8, 8, 22].map((x) => <path key={x} d={`M${x}-83Q${x * 0.8}-118 ${x * 0.3}-150`} className="p-riga" />)}<rect x="-10" y="-168" width="20" height="18" className="p-buio" />{colonne(-10, 4, 5.6, -150, 18, 3)}<rect x="-12" y="-172" width="24" height="4" className="p-m1" /><path d="M-7-172L0-226 7-172z" className="p-m1" /><path d="M0-172v-54l7 54z" className="p-m2" /><g transform="translate(0 -230)"><Stella r={10} /></g></>;
const Superga = () => <><path d="M-150 14C-90-6-60-44 0-44S90-6 150 14z" className="p-colle" /><g transform="translate(0 -40)">{[-52, 40].map((x) => <g key={x}><rect x={x} y="-74" width="12" height="74" className="p-m1" /><path d={`M${x - 2}-74h16l-8-18z`} className="p-d1" /><rect x={x + 3} y="-62" width="6" height="11" className="p-luce" /></g>)}<rect x="-40" y="-34" width="80" height="34" className="p-m2" /><rect x="-25" y="-66" width="50" height="34" className="p-m1" />{[-19, -7, 5, 14].map((x) => <rect key={x} x={x} y="-58" width="5" height="17" rx="2" className="p-luce" />)}<path d="M-27-66a27 34 0 0 1 54 0z" className="p-d1" /><path d="M-27-66a27 34 0 0 1 20-33c-6 9-9 20-9 33z" className="p-d2" /><rect x="-5" y="-112" width="10" height="13" className="p-m1" /><path d="M-6-112L0-126l6 14z" className="p-d1" />{colonne(-22, 5, 10, 0, 26, 4)}<path d="M-28-26h56L0-42z" className="p-m1" /></g></>;
const Sacra = () => <><path d="M-130 16l34-58 26-16 14-34h70l22 40 40 24 32 44z" className="p-colle" /><path d="M-130 16l34-58 26-16 14-34 6 50-26 58z" className="p-colle2" /><g transform="translate(4 -88)"><rect x="-54" y="-32" width="40" height="34" className="p-m1" /><path d="M-58-32h48l-8-13h-32z" className="p-tetto" /><rect x="-18" y="-66" width="46" height="70" className="p-m1" /><rect x="12" y="-66" width="16" height="70" className="p-m2" /><path d="M-22-66h54L5-90z" className="p-tetto" /><rect x="26" y="-104" width="20" height="108" className="p-m1" /><rect x="37" y="-104" width="9" height="108" className="p-m2" /><path d="M24-104h24L36-124z" className="p-tetto" />{[[-46, -22], [-32, -22], [-11, -52], [1, -52], [-11, -32], [1, -32], [32, -92], [32, -68]].map(([x, y]) => <path key={`${x}${y}`} d={`M${x} ${y + 11}v-8a3.500 4 0 0 1 7 0v8z`} className="p-luce" />)}</g></>;
const Grinzane = () => <><path d="M-160 16C-90-4-60-30 0-30S90-4 160 16z" className="p-colle" /><g transform="translate(0 -27)"><rect x="-40" y="-66" width="80" height="66" className="p-m1" /><rect x="12" y="-66" width="28" height="66" className="p-m2" /><path d="M-44-66h88L30-84h-60z" className="p-tetto" />{[-50, 34].map((x) => <g key={x}><rect x={x} y="-84" width="18" height="84" className="p-m1" /><path d={`M${x - 3}-84h24l-12-24z`} className="p-tetto" /><rect x={x + 6} y="-70" width="6" height="11" className="p-luce" /></g>)}<rect x="-13" y="-104" width="26" height="38" className="p-m1" /><path d="M-17-104h34L0-124z" className="p-tetto" /><path d="M-4-92a4 5 0 0 1 8 0v9h-8z" className="p-luce" />{[-26, -8, 10, 24].map((x) => <rect key={x} x={x} y="-50" width="8" height="13" rx="1" className="p-luce" />)}<path d="M-8 0v-16a8 8 0 0 1 16 0V0z" className="p-buio" /></g></>;
const Monviso = () => <><path d="M-420 20l90-88 44 26 76-74 60 52 40-22 90 106z" className="p-colle" /><path d="M20 20l80-90 46 34 60-56 74 60 70-34 90 86z" className="p-colle" /><path d="M-230 20L-54-160-20-200 18-150 62-126 210 20z" className="p-colle2" /><path d="M-20-200l38 50 44 24L210 20H40L-6-60z" className="p-colle3" /><path d="M-20-200l-72 78 26-6 10 22 22-34 14 30 12-20 24 26-2-32 32 14-2-26-26-2z" className="p-neve" /><path d="M-210-116l-26 26 14-4 8 12 12-12 16 8z" className="p-neve" /><path d="M206-92l-24 22 13-3 10 11 9-11 17 7z" className="p-neve" /></>;
const Reggia = () => <><radialGradient id="raggi-g" gradientUnits="userSpaceOnUse" cx="0" cy="-60" r="250"><stop offset=".2" stopColor="#ffe9a8" stopOpacity=".34" /><stop offset="1" stopColor="#ffe9a8" stopOpacity="0" /></radialGradient><g fill="url(#raggi-g)">{Array.from({ length: 12 }, (_, i) => <path key={i} d="M0-60L-16-330H16z" transform={`rotate(${i * 30} 0 -60)`} />)}</g><Nube />{[[-58, 74], [40, 74]].map(([x, h]) => <g key={x}><rect x={x} y={-h} width="18" height={h} className="p-m1" /><path d={`M${x - 4} ${-h}h26l-13-32z`} className="p-tetto" /><rect x={x + 6} y={-h + 14} width="6" height="13" rx="3" className="p-luce" /></g>)}<rect x="-40" y="-52" width="80" height="52" className="p-m1" /><rect x="14" y="-52" width="26" height="52" className="p-m2" /><rect x="-18" y="-104" width="36" height="54" className="p-m1" /><path d="M-24-104h48L0-146z" className="p-tetto" /><circle cy="-84" r="8" className="p-luce" /><path d="M-11 0v-22a11 11 0 0 1 22 0V0z" className="p-luce" /></>;
const LUOGO: Record<number, [React.ReactNode, number, number, number]> = { 2: [<GranMadre />, 86, -62, 1.1], 3: [<Mole />, 66, -30, 1.12], 4: [<Superga />, 90, -62, 1.12], 5: [<Sacra />, 312, -48, 1], 6: [<Grinzane />, 88, -62, 1.12], 7: [<Monviso />, 200, -18, 1.1], 8: [<Reggia />, 200, -128, 1.15] };

/** La porta dell'esame: due torri di scacchi e un portone che si apre quando lo superi. */
const Porta = ({ aperta }: { aperta: boolean }) => <g transform={`translate(200 ${PORTA})`}><ellipse rx="104" ry="13" cy="2" className="p-ombra" /><path d="M-46 0v-88h92V0z" className="p-porta" /><path d="M-46-88v-12h14v7h14v-7h12v7H6v-7h12v7h14v-7h14v12z" className="p-porta" /><path d="M-25 2v-32a25 25 0 0 1 50 0V2z" className={aperta ? 'p-dentro' : 'p-buio'} />{!aperta && <path d="M-15-49V2M-5-54V2M5-54V2M15-49V2M-24-36h48M-25-20h50M-25-5h50" className="p-grata" />}{[-1, 1].map((v) => <g key={v} transform={`scale(${v} 1)`}><path d="M42 3v-100h-7v-27h11v9h11v-9h12v9h11v-9h11v27h-7V3z" className="p-porta" /><path d="M66 3v-100h25v-27H80v9H69V3z" className="p-porta2" /><path d="M56-62a7 8 0 0 1 14 0v14H56z" className="p-luce" /><path d="M63-124v-34" className="p-palo" /><path d="M63-158c9-4 14 4 25 0v15c-11 4-16-4-25 0z" className={aperta ? 'p-oro' : 'p-bandiera'} /></g>)}</g>;

const onda = (y: number, a: number, f: number) => (x: number) => y + a * Math.sin(x / 92 + f) + a * 0.5 * Math.sin(x / 41 + f * 2.3);
function riva(fn: (x: number) => number, fondo: number) { let d = `M${X0} ${fondo}`; for (let x = X0; x <= X1; x += 20) d += `L${x} ${fn(x).toFixed(1)}`; return `${d}L${X1} ${fondo}z`; }
function nuvole(y: number, r: () => number, fondo: number) { let d = `M${X0} ${fondo}V${y}`; let x = X0; while (x < X1) { const w = 44 + r() * 52; d += `a${(w / 2).toFixed(0)} ${(w / 2.5).toFixed(0)} 0 0 1 ${w.toFixed(0)} 0`; x += w; } return `${d}V${fondo}z`; }

/** Scenario di un mondo. `fatte[i]` dice se la tappa i è superata: la strada si accende fin lì. */
export const Scena = memo(({ n, quante, fatte, aperto }: { n: number; quante: number; fatte: string; aperto: boolean }) => {
  const { h, tappe } = tracciato(n, quante); const via = strada(h, tappe); const r = seme(`luogo-${n}`);
  const accesa = (s: number) => (s === 0 ? aperto : fatte[s - 1] === '1');
  const piani = Math.round((h - 330 - SU) / 96); const [luogo, lx, ly, ls] = LUOGO[n]; let k = 0; let prima = -1;
  const casella = (si: boolean, scura: boolean) => via.caselle.filter((c) => accesa(c.s) === si && c.scura === scura).map((c) => c.d).join('');
  return (
    <svg className="scena" viewBox={`${X0} 0 ${LARGO} ${h}`} preserveAspectRatio="xMidYMax slice" aria-hidden="true" focusable="false">
      {(n >= 7 || n === 4) && Array.from({ length: n === 8 ? 90 : 34 }, (_, i) => <g key={i} transform={`translate(${(X0 + r() * LARGO).toFixed(0)} ${(r() * (n === 8 ? h * 0.8 : 230 + SU)).toFixed(0)})`} className={`p-cielo s${i % 4}`}><Stella r={2 + r() * 4.5} /></g>)}
      {n !== 8 && [[-560, 190], [-250, 130], [30, 150], [370, 118], [640, 170], [930, 120]].map(([x, y], i) => <g key={x} transform={`translate(${x} ${y}) scale(${0.7 + (i % 3) * 0.25})`} className="p-passa"><Nube /></g>)}
      <g transform={`translate(${lx} ${PORTA + ly}) scale(${ls})`}>{luogo}</g>{n < 7 && <path d={riva(onda(PORTA - 58, 9, n), h)} className="p-colle2" />}
      {Array.from({ length: piani }, (_, i) => {
        const y = PORTA - 28 + i * 96; const f = r() * 6; const cresta = onda(y, n === 7 ? 13 : n === 3 ? 3 : 10, f); const roba: React.ReactNode[] = [];
        for (let x = X0 + 40; x < X1; x += 62 + r() * 58) {
          const py = cresta(x) + 16 + r() * 26; let o = Math.floor(r() * 8); if (o === prima) o = (o + 3) % 8; const g = k++; const s = 0.78 + r() * 0.36;
          if (x > -30 && x < 430) {
            if (py < PORTA + 40 || py > h - 60 || (x > 84 && x < 316)) continue;   // al centro restano liberi strada e nomi
            if (tappe.some((t) => Math.abs(t.y - py + 26) < 74 && (Math.abs(t.x - x) < 84 || (t.x > 215 ? x > t.x - 222 && x < t.x : x < t.x + 222 && x > t.x))) || Math.abs(via.xa(py) - x) < 60) continue;
          }
          prima = o; roba.push(<g key={g} transform={`translate(${x.toFixed(0)} ${py.toFixed(0)}) scale(${s.toFixed(2)})`}>{OGGETTI[n][o]}</g>);
        }
        return <g key={i}><path d={n === 8 ? nuvole(y + 24, r, h) : riva(cresta, h)} style={{ fill: `color-mix(in oklab, var(--g2) ${Math.round((i / Math.max(1, piani - 1)) * 100)}%, var(--g1))` }} />{n !== 8 && <path d={riva((x) => cresta(x) + 46 + 8 * Math.sin(x / 60 + f), h)} className="p-velo" />}{roba}</g>;
      })}
      {n === 2 && <g><path d={riva(onda(h - 44, 4, 1), h)} className="p-acqua" /><path d={riva(onda(h - 22, 4, 3), h)} className="p-acqua2" /></g>}
      <path d={via.bordo} className="v-sotto" transform="translate(0 8)" /><path d={via.bordo} className="v-bordo" />
      <path d={casella(false, false)} className="v-c0" /><path d={casella(false, true)} className="v-s0" /><path d={casella(true, false)} className="v-c1" /><path d={casella(true, true)} className="v-s1" />
      <Porta aperta={fatte[quante - 1] === '1'} />
      {n > 2 && <><path d={nuvole(h - 30, r, h + 2)} className="p-nebbia velata" /><path d={nuvole(h - 10, r, h + 2)} className="p-nebbia" /></>}
    </svg>
  );
});

/** Cartolina di un luogo: serve all'anteprima, alla scheda della lezione e alla schermata di fine. */
export const Veduta = memo(({ n, className = '' }: { n: number; className?: string }) => {
  const [luogo] = LUOGO[n]; const r = seme(`veduta-${n}`); const a = onda(196, 7, n), b = onda(222, 6, n * 2);
  return (
    <svg className={`veduta l${n} ${className}`} viewBox="-340 0 1080 250" preserveAspectRatio="xMidYMax slice" aria-hidden="true" focusable="false">
      <rect x="-340" width="1080" height="250" className="p-aria" />
      {(n >= 7 || n === 4) && Array.from({ length: 40 }, (_, i) => <g key={i} transform={`translate(${(-340 + r() * 1080).toFixed(0)} ${(r() * 150).toFixed(0)})`} className="p-cielo"><Stella r={2 + r() * 4} /></g>)}
      {n !== 8 && [[-230, 90], [60, 70], [350, 84], [620, 66]].map(([x, y]) => <g key={x} transform={`translate(${x} ${y}) scale(.8)`}><Nube /></g>)}
      <g transform={`translate(200 ${n === 3 ? 206 : 202}) scale(${n === 3 ? 0.84 : n === 7 ? 0.9 : 1})`}>{luogo}</g>
      <path d={n === 8 ? nuvole(214, r, 250) : riva(a, 250)} style={{ fill: 'var(--g1)' }} />
      {[-290, -190, -90, 0, 60, 345, 405, 500, 600, 700].map((x, i) => <g key={x} transform={`translate(${x} ${a(x) + 18}) scale(.66)`}>{OGGETTI[n][i % 8]}</g>)}
      <path d={n === 8 ? nuvole(236, r, 250) : riva(b, 250)} style={{ fill: 'var(--g2)' }} />
    </svg>
  );
});
