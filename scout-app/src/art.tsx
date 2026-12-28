import type { World } from './data/sections'

export const INK = '#1b1b1b'
/** Tavolozza da manifesto: pochi colori pieni, sempre gli stessi. */
export const C = { y: '#ffc629', r: '#d4321c', g: '#146b4a', b: '#1f4fbf', k: INK, p: '#f6a9c4', s: '#9dd3f5', o: '#f58a1f' }
export const TONE: Record<World, string> = { branco: C.y, reparto: C.g, strada: C.r, coca: C.b }
/** Nero o bianco, quello che si legge meglio sopra il colore. */
export const on = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map(i => { const v = parseInt(hex.slice(i, i + 2), 16) / 255; return v <= .03928 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4 }), L = .2126 * r + .7152 * g + .0722 * b
  return 1.05 / (L + .05) >= (L + .05) / .0596 ? '#ffffff' : INK
}

const Tent = ({ x, y, k = 1, a, b, door = INK }: { x: number; y: number; k?: number; a: string; b: string; door?: string }) => <g transform={`translate(${x} ${y}) scale(${k})`}><path d="M0 0 110-150 220 0Z" fill={a} /><path d="M110-150 220 0H290L186-150Z" fill={b} /><path d="M110-150 146 0H74Z" fill={door} /></g>
const Tree = ({ x, y, k = 1, c }: { x: number; y: number; k?: number; c: string }) => <path transform={`translate(${x} ${y}) scale(${k})`} d="M0 0V-26H-46L-14-72H-34L0-150 34-72H14L46-26H8V0Z" fill={c} />
const Walker = ({ x, y, k = 1, c, bag }: { x: number; y: number; k?: number; c: string; bag: string }) => <g transform={`translate(${x} ${y}) scale(${k})`}><circle cx="8" cy="-172" r="20" fill={c} /><path d="M-18-148H26L32-70H-20Z" fill={c} /><path d="M-18-74H4L-10 0H-34ZM6-74H32L44 0H20Z" fill={c} /><path d="M-66-158H-20V-76H-66Z" fill={bag} /><path d="M-70-178H-18V-158H-70Z" fill={C.y} /><path d="M24-136 62-96 72-104 28-146Z" fill={c} /><path d="M66-118 74-118 84 0H78Z" fill={C.y} /></g>
const Sitter = ({ x, y, k = 1, c, flip }: { x: number; y: number; k?: number; c: string; flip?: boolean }) => <g transform={`translate(${x} ${y}) scale(${flip ? -k : k} ${k})`}><circle cx="0" cy="-104" r="22" fill={c} /><path d="M-30 0C-34-54-22-78 2-78S28-52 30-34L74-30V0Z" fill={c} /></g>

const SCENES: Record<World, React.ReactNode> = {
  branco: <>
    <circle cx="905" cy="200" r="150" fill={C.r} />
    <path d="M0 520V392L250 282 470 380 700 268 960 360 1200 250V520Z" fill={C.g} />
    <path d="M640 520 1010 318 1200 402V520Z" fill="#0d4a33" />
    <g transform="translate(846 128)" fill={INK}><path d="M24-10 80 20 100-6 112 40 130 84 156 140 176 192 232 190 238 214 178 242H112L122 196 104 242H72L86 172 64 114 54 68 26 42 2 14 46 28Z" /></g>
    <path d="M0 520V452L340 400 760 470 1200 430V520Z" fill={INK} />
    <Tent x={250} y={452} a="#fff" b={C.r} /><Tent x={560} y={470} k={.72} a={C.b} b={C.s} />
    <Tree x={110} y={470} k={1.15} c={C.g} /><Tree x={190} y={466} k={.8} c={C.g} />
  </>,
  reparto: <>
    <circle cx="960" cy="170" r="120" fill={C.y} />
    <path d="M0 520V330L210 214 420 340 640 190 900 344 1200 220V520Z" fill="#0d4a33" />
    <path d="M560 260 640 190 722 239 664 262 632 244Z" fill="#fff" />
    <path d="M0 440H1200V520H0Z" fill={C.y} /><path d="M700 440H1200V480H620Z" fill={C.b} />
    <Tent x={330} y={452} k={1.2} a={C.r} b="#9e2110" /><Tent x={690} y={446} k={.85} a="#fff" b={C.s} />
    <g fill={INK}><path d="M232 120H242V470H232Z" /><path d="M1010 200H1018V462H1010ZM930 450 1010 210 1020 214 944 454ZM1096 450 1010 210 1000 214 1084 454ZM950 370H1078V380H950Z" /></g>
    <path d="M242 124 352 160 242 198Z" fill={C.r} />
    <Tree x={80} y={460} k={1.5} c={INK} /><Tree x={160} y={452} k={1} c={INK} /><Tree x={1150} y={450} k={1.3} c={INK} />
  </>,
  strada: <>
    <circle cx="820" cy="300" r="210" fill={C.y} />
    <path d="M0 520V330L240 250 520 338 820 300 1200 236V520Z" fill="#97200f" />
    <path d="M0 520V424L420 344 820 376 1200 330V520Z" fill={INK} />
    <path d="M818 340C900 356 700 372 760 396S1010 430 760 520H420C780 432 600 420 640 392S780 356 806 340Z" fill="#fff" />
    <Walker x={560} y={492} k={1.12} c={C.b} bag={C.r} /><Walker x={420} y={506} k={1} c={C.s} bag={C.g} />
    <Tree x={1030} y={430} k={1.2} c={C.g} /><Tree x={1110} y={420} k={.9} c={C.g} /><Tree x={120} y={470} k={1.3} c={C.g} />
  </>,
  coca: <>
    <circle cx="1010" cy="110" r="66" fill="#fff" /><circle cx="1040" cy="92" r="60" fill={C.b} />
    {[[860, 40], [700, 150], [800, 130], [1130, 220], [610, 210], [930, 200], [1160, 60]].map(([x, y]) => <path key={x} d={`M${x} ${y - 11} ${x + 3} ${y - 3} ${x + 11} ${y} ${x + 3} ${y + 3} ${x} ${y + 11} ${x - 3} ${y + 3} ${x - 11} ${y} ${x - 3} ${y - 3}Z`} fill={C.y} />)}
    <path d="M0 520V360L260 240 520 350 780 230 1200 370V520Z" fill="#163a90" />
    <path d="M0 520V452Q600 386 1200 452V520Z" fill={INK} />
    <Tent x={90} y={446} k={.8} a={C.g} b="#0d4a33" door={C.y} />
    <path d="M700 230C730 300 800 330 790 410 784 456 740 474 700 474S616 456 610 410C602 350 650 340 660 280 680 300 700 280 700 230Z" fill={C.r} /><path d="M704 330C716 372 752 382 746 424 742 456 722 470 700 470S660 456 656 428C652 392 690 380 704 330Z" fill={C.y} />
    <path d="M596 466 804 494 800 508 592 480ZM804 466 596 494 600 508 808 480Z" fill={C.o} />
    <Sitter x={470} y={492} c={C.p} /><Sitter x={390} y={506} k={1.12} c={C.y} /><Sitter x={930} y={492} c={C.s} flip /><Sitter x={1016} y={506} k={1.12} c="#fff" flip />
  </>,
}
export const Scene = ({ world }: { world: World }) => <svg className="scene" viewBox="0 0 1200 520" preserveAspectRatio="xMaxYMax slice" aria-hidden="true">{SCENES[world]}</svg>
