import type { L } from './store'
export type P = [number, number]

/** Curva morbida (Catmull-Rom) che passa per i punti dati. */
export function smooth(pts: P[], per = 24): P[] {
  const out: P[] = []
  for (let i = 0; i < pts.length - 1; i++) {
    const [a, b, c, d] = [pts[i - 1] ?? pts[i], pts[i], pts[i + 1], pts[i + 2] ?? pts[i + 1]]
    for (let k = 0; k < per; k++) {
      const u = k / per
      out.push([0, 1].map(j => 0.5 * (2 * b[j] + (c[j] - a[j]) * u + (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j]) * u * u
        + (3 * b[j] - a[j] - 3 * c[j] + d[j]) * u * u * u)) as P)
    }
  }
  return [...out, pts[pts.length - 1]]
}

export interface Crossing { at: [number, number]; over: number }
/** Trova gli incroci nell'ordine in cui la corda li incontra e assegna sopra (O) o sotto (U). */
export function crossings(strands: P[][], order: string): Crossing[] {
  const all: P[] = strands.flat()
  const breaks = new Set<number>()
  let n = 0
  for (const s of strands) { n += s.length; breaks.add(n - 1) }
  const hits: [number, number][] = []
  for (let i = 0; i < all.length - 1; i++) {
    if (breaks.has(i)) continue
    for (let j = i + 2; j < all.length - 1; j++) {
      if (breaks.has(j)) continue
      const [a, b, c, d] = [all[i], all[i + 1], all[j], all[j + 1]]
      const den = (b[0] - a[0]) * (d[1] - c[1]) - (b[1] - a[1]) * (d[0] - c[0])
      if (!den) continue
      const u = ((c[0] - a[0]) * (d[1] - c[1]) - (c[1] - a[1]) * (d[0] - c[0])) / den
      const v = ((c[0] - a[0]) * (b[1] - a[1]) - (c[1] - a[1]) * (b[0] - a[0])) / den
      if (u >= 0 && u < 1 && v >= 0 && v < 1) hits.push([i, j])
    }
  }
  const visits = hits.flatMap(([i, j], h) => [{ p: i, h }, { p: j, h }]).sort((x, y) => x.p - y.p)
  if (visits.length !== order.length) throw new Error(`attesi ${order.length} passaggi, trovati ${visits.length}`)
  const over = new Map<number, number[]>()
  visits.forEach((v, k) => { if (order[k] === 'O') over.set(v.h, [...(over.get(v.h) ?? []), v.p]) })
  return hits.map((at, h) => {
    const o = over.get(h)
    if (o?.length !== 1) throw new Error(`incrocio ${h} incoerente`)
    return { at, over: o[0] }
  })
}

export interface Knot { id: string; name: L; use: L; steps: L[]; strands?: P[][]; order?: string; pole?: true }
export const KNOTS: Knot[] = [
  { id: 'semplice', name: ['Nodo semplice', 'Overhand knot'], use: ['Ferma il capo di un cordino perché non si sfilacci o non scappi da un foro.', 'Stops the end of a cord from fraying or slipping through a hole.'],
    steps: [['Fai un anello incrociando il capo sulla corda.', 'Make a loop by crossing the end over the rope.'], ['Passa il capo dietro e dentro l’anello.', 'Pass the end behind and through the loop.'], ['Tira i due lati.', 'Pull both sides.']],
    strands: [[[25, 195], [95, 150], [150, 95], [215, 35], [262, 75], [225, 138], [150, 158], [75, 138], [38, 75], [85, 35], [150, 95], [205, 150], [275, 195]]], order: 'OUOUOU' },
  { id: 'savoia', name: ['Savoia (a otto)', 'Figure eight'], use: ['Un fermo più grosso, che si scioglie bene anche dopo aver tirato molto.', 'A bigger stopper that still unties after a heavy pull.'],
    steps: [['Fai un anello, come per il nodo semplice.', 'Make a loop, as for an overhand.'], ['Gira il capo ancora mezzo giro attorno alla corda.', 'Take the end another half turn around the rope.'], ['Infila il capo nell’anello dal lato opposto e stringi: deve sembrare un 8.', 'Pass the end into the loop from the other side and tighten: it should look like an 8.']],
    strands: [[[0, 100], [90, 100], [195, 55], [250, 100], [200, 145], [150, 100], [100, 55], [50, 100], [105, 145], [210, 100], [300, 100]]], order: 'OUOUOUOU' },
  { id: 'piano', name: ['Nodo piano', 'Reef knot'], use: ['Unisce due capi uguali: fazzoletti, bende, pacchi. Mai per reggere una persona.', 'Joins two equal ends: scarves, bandages, parcels. Never to hold a person.'],
    steps: [['Destra sopra sinistra, e sotto.', 'Right over left, and under.'], ['Sinistra sopra destra, e sotto.', 'Left over right, and under.'], ['Controlla: ogni corda deve uscire dallo stesso lato da cui è entrata.', 'Check: each rope must leave on the same side it entered.']],
    strands: [[[0, 84], [80, 84], [178, 48], [217, 62], [228, 100], [217, 138], [178, 152], [80, 116], [0, 116]], [[300, 84], [220, 84], [122, 48], [83, 62], [72, 100], [83, 138], [122, 152], [220, 116], [300, 116]]], order: 'UOUUOUOUOOUO' },
  { id: 'gassa', name: ['Gassa d’amante', 'Bowline'], use: ['Un anello che non scorre e non stringe. Il nodo di soccorso per eccellenza.', 'A loop that neither slips nor tightens. The classic rescue knot.'],
    steps: [['Fai un occhiello: la parte che va verso l’anello sta sopra.', 'Make a small eye, with the side leading to the loop on top.'], ['Il coniglio esce dalla tana: il capo sale da sotto dentro l’occhiello.', 'The rabbit comes out of the hole: bring the end up from below through the eye.'], ['Gira dietro all’albero: passa dietro la corda tesa.', 'It goes round the tree: pass behind the standing rope.'], ['Torna nella tana: riscendi nell’occhiello e stringi.', 'And back down the hole: return through the eye and tighten.']],
    strands: [[[150, 0], [150, 50], [112, 92], [116, 128], [152, 146], [190, 124], [186, 86], [148, 60], [98, 62], [58, 120], [62, 215], [150, 262], [238, 225], [228, 170], [180, 138], [166, 100], [180, 48], [150, 24], [122, 45], [134, 100], [132, 150], [128, 192]]], order: 'OUUOOUOUUOUOOU' },
  { id: 'parlato', name: ['Nodo parlato', 'Clove hitch'], use: ['Fissa un cordino a un palo. È l’inizio e la fine di quasi tutte le legature.', 'Fixes cord to a pole. Most lashings start and finish with it.'],
    steps: [['Passa la corda attorno al palo.', 'Pass the rope around the pole.'], ['Fai un secondo giro incrociando sopra il primo.', 'Take a second turn, crossing over the first.'], ['Infila il capo sotto l’incrocio e stringi.', 'Tuck the end under the crossing and tighten.']], pole: true },
]
