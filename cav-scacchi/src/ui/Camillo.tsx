// Camillo: un pedone con occhialini e barba di Camillo Benso di Cavour.
export type Umore = 'sereno' | 'festa' | 'pensa' | 'triste' | 'sorpresa';
export function Camillo({ umore = 'sereno', className = '', corona = false }: { umore?: Umore; className?: string; corona?: boolean }) {
  const su = umore === 'festa';
  return (
    <svg viewBox="0 0 140 172" className={`camillo u-${umore} ${className}`} aria-hidden="true">
      <ellipse cx="70" cy="163" rx="46" ry="6" className="cm-ombra" />
      <g className="cm-corpo">
        {su ? <g className="cm-braccia"><path d="M47 104C32 98 24 86 21 72" /><path d="M93 104c15-6 23-18 26-32" /><circle cx="20" cy="69" r="7" /><circle cx="120" cy="69" r="7" /></g>
          : umore === 'pensa' ? <g className="cm-braccia"><path d="M93 108c12 2 15-12 0-24" /><circle cx="90" cy="82" r="7" /><path d="M47 106c-12 4-14 16-9 25" /></g>
          : <g className="cm-braccia"><path d="M47 106c-13 5-15 17-10 26" /><path d="M93 106c13 5 15 17 10 26" /></g>}
        <path fill="url(#cm-g)" d="M52 88h36c0 20 7 38 19 52H33c12-14 19-32 19-52z" />
        <path className="cm-luce" d="M58 92c0 18-4 32-12 44h-6c10-13 15-28 15-44z" />
        <path className="cm-base" d="M34 136h72c7 0 11 5 11 11v8c0 4-3 7-7 7H30c-4 0-7-3-7-7v-8c0-6 4-11 11-11z" />
        <path className="cm-base2" d="M23 151h94v4c0 4-3 7-7 7H30c-4 0-7-3-7-7z" />
        <rect className="cm-base" x="42" y="82" width="56" height="12" rx="6" />
        <circle fill="url(#cm-t)" cx="70" cy="48" r="37" />
        <path className="cm-luce" d="M44 30c5-9 14-14 24-15-13 5-20 13-22 25-3 0-4-5-2-10z" />
        <path fill="url(#cm-b)" d="M34 50c-1-3 3-4 4-1 2 14 14 21 32 21s30-7 32-21c1-3 5-2 4 1 0 24-15 39-36 39S34 74 34 50z" />
        <path className="cm-barba" d="M33 46c-3-10 0-20 6-25 1 8 1 15-1 24zM107 46c3-10 0-20-6-25-1 8-1 15 1 24z" />
        {su ? <path className="cm-tratto" d="M50 47c2-4 9-4 11 0M79 47c2-4 9-4 11 0" />
          : umore === 'triste' ? <><circle className="cm-occhio" cx="56" cy="50" r="4.4" /><circle className="cm-luce" cx="57.6" cy="48.1" r="1.5" /><circle className="cm-occhio" cx="84" cy="50" r="4.4" /><circle className="cm-luce" cx="85.6" cy="48.1" r="1.5" /><path className="cm-tratto" d="M46 34l12-4M94 34l-12-4" /></>
          : umore === 'sorpresa' ? <><circle className="cm-occhio" cx="56" cy="48" r="6" /><circle className="cm-luce" cx="57.6" cy="46.1" r="2.0" /><circle className="cm-occhio" cx="84" cy="48" r="6" /><circle className="cm-luce" cx="85.6" cy="46.1" r="2.0" /><path className="cm-tratto" d="M48 30c4-3 10-3 13 0M79 30c4-3 10-3 13 0" /></>
          : umore === 'pensa' ? <g className="cm-occhi"><circle className="cm-occhio" cx="59" cy="45" r="5" /><circle className="cm-luce" cx="60.6" cy="43.1" r="1.7" /><circle className="cm-occhio" cx="87" cy="45" r="5" /><circle className="cm-luce" cx="88.6" cy="43.1" r="1.7" /></g>
          : <g className="cm-occhi"><circle className="cm-occhio" cx="56" cy="48" r="5" /><circle className="cm-luce" cx="57.6" cy="46.1" r="1.7" /><circle className="cm-occhio" cx="84" cy="48" r="5" /><circle className="cm-luce" cx="85.6" cy="46.1" r="1.7" /></g>}
        <g className="cm-guance"><ellipse cx="43" cy="61" rx="5" ry="3.4" /><ellipse cx="97" cy="61" rx="5" ry="3.4" /></g>
        <g className="cm-lenti"><circle cx="56" cy="47" r="11.500" /><circle cx="84" cy="47" r="11.500" /><path d="M67.500 45c1.500-2 3.500-2 5 0M44.500 45L35 42M95.500 45l9.500-3" /></g>
        {su ? <path className="cm-bocca" d="M61 63h18c0 7-4 10-9 10s-9-3-9-10z" /> : umore === 'triste' ? <path className="cm-tratto" d="M63 68c4-4 10-4 14 0" /> : umore === 'sorpresa' ? <ellipse className="cm-bocca" cx="70" cy="67" rx="4" ry="5" /> : umore === 'pensa' ? <path className="cm-tratto" d="M65 66h10" /> : <path className="cm-tratto" d="M62 64c4 5 12 5 16 0" />}
        <path className="cm-fiocco" d="M70 90l-14-7v14zM70 90l14-7v14z" /><circle className="cm-nodo" cx="70" cy="90" r="4" />
        {corona && <path className="cm-corona" d="M48 14L44-6l14 9L70-10 82 3l14-9-4 20c-12-5-32-5-44 0z" />}
      </g>
    </svg>
  );
}
/** Camillo che parla: usato nelle lezioni, nei suggerimenti e negli stati vuoti. */
export function Dice({ children, umore = 'sereno', vivo }: { children: React.ReactNode; umore?: Umore; vivo?: boolean }) {
  return <div className="dice"><Camillo umore={umore} /><div className="fumetto" role={vivo ? 'status' : undefined}>{children}</div></div>;
}
