import { expect, it } from 'vitest'
import { KNOTS, crossings, smooth } from './knots'

for (const k of KNOTS.filter(k => k.strands)) {
  it(`${k.id}: ogni incrocio ha esattamente una corda sopra`, () => {
    expect(crossings(k.strands!.map(s => smooth(s)), k.order!)).toHaveLength(k.order!.length / 2)
  })
}
