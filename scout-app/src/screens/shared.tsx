import { useState } from 'react'
import { shareBoard, unshare, type Place } from '../boards'
import type { Cells } from '../cells'
import { useCloud, type BoardKind } from '../cloud'
import { l, t, type L } from '../store'
import { Field, Tabs, say, useAct } from '../ui'
import { sectionName } from './calendar'

const TEXT: Record<BoardKind, { alone: L; share: L; who: L }> = {
  campo: { alone: ['Questo campo lo vedi solo tu', 'Only you can see this camp'], share: ['Scadenze, incarichi e programma passano al gruppo: li vedono e li cambiano i capi della branca e gli amministratori. I ragazzi no.', 'Deadlines, jobs and programme move to the group: the section’s leaders and the administrators can see and change them. Young people cannot.'], who: ['Lo vedono e lo cambiano i capi: ', 'Seen and changed by the leaders of: '] },
  magazzino: { alone: ['Questo magazzino lo vedi solo tu', 'Only you can see this store'], share: ['L’elenco passa al gruppo: lo vedono e lo cambiano i capi della branca e gli amministratori. Con «Comunità capi» lo hanno tutti i capi.', 'The list moves to the group: the section’s leaders and the administrators can see and change it. Choose the leaders’ section to reach every leader.'], who: ['Lo vedono e lo cambiano i capi: ', 'Seen and changed by the leaders of: '] },
  impresa: { alone: ['Questa impresa la vedi solo tu', 'Only you can see this project'], share: ['La vede tutta la branca, famiglie comprese. I ragazzi si prendono i compiti liberi, i capi cambiano il resto.', 'The whole section sees it, families included. Young people pick up free tasks, leaders change the rest.'], who: ['La vede: ', 'Seen by: '] },
}

/** Porta nel gruppo qualcosa che sta solo su questo dispositivo. */
export function ShareIt({ kind, taken = [], cells, onDone }: { kind: BoardKind; taken?: string[]; cells: () => Cells; onDone: (id: string) => void }) {
  const { data } = useCloud(), { busy, err, run } = useAct(), free = (data?.lead ?? []).filter(x => !taken.includes(x) && (kind === 'impresa' || x !== '*')), home = data?.me.find(m => free.includes(m.section))?.section ?? free[0]
  const [pick, setPick] = useState(''), section = free.includes(pick) ? pick : home
  if (!section) return null
  return <div className="lines no-print"><details className="share-it"><summary><b>{l(TEXT[kind].alone)}</b><span>{t('Condividi con il gruppo', 'Share with the group')}</span></summary><p>{l(TEXT[kind].share)}</p>
    <form className="row end" onSubmit={e => { e.preventDefault(); void run(async () => onDone(await shareBoard(kind, section, cells())), t(`Condiviso: ${sectionName(section)}`, `Shared: ${sectionName(section)}`)) }}>
      {free.length > 1 && <Field label={t('Con chi', 'With whom')}><select value={section} onChange={e => setPick(e.target.value)}>{free.map(x => <option key={x} value={x}>{sectionName(x)}</option>)}</select></Field>}
      <button className="btn" disabled={busy}>{free.length > 1 ? t('Condividi', 'Share') : t(`Condividi: ${sectionName(section)}`, `Share: ${sectionName(section)}`)}</button></form>
    {err && <p className="err" role="alert">{err}</p>}</details></div>
}

/** Chi vede un lavoro condiviso, se ci sono modifiche in attesa, e come riportarlo solo qui. */
export function SharedLine({ board, onBack }: { board: NonNullable<Place['board']>; onBack: () => void }) {
  const { online } = useCloud(), [sure, setSure] = useState(false), { busy, err, run } = useAct()
  return <div className="shared-line no-print"><p>{l(TEXT[board.kind].who)}<b>{sectionName(board.section)}</b>.{board.late && !online && <> <strong role="status">{t('Senza rete: le tue modifiche partono appena torna.', 'No connection: your changes will be sent when it is back.')}</strong></>}</p>
    {board.can && !sure && <button className="link" onClick={() => setSure(true)}>{t('Togli dal gruppo', 'Remove from group')}</button>}
    {sure && <div className="ask"><p>{t('Gli altri non lo vedranno più. Una copia torna solo su questo dispositivo.', 'The others will no longer see it. One copy comes back to this device only.')}</p><div className="row"><button className="btn danger" disabled={busy} onClick={() => run(async () => { await unshare(board.id); onBack() })}>{t('Togli dal gruppo', 'Remove from group')}</button><button className="btn ghost" onClick={() => setSure(false)}>{t('Tienilo condiviso', 'Keep it shared')}</button></div>{err && <p className="err" role="alert">{err}</p>}</div>}</div>
}

/** Campo e magazzino: uno per branca, più quello su questo dispositivo. */
export function PlaceBar({ place, cells, onShared, onBack }: { place: Place; cells: () => Cells; onShared: () => void; onBack: () => void }) {
  const { boards, board, pick, kind } = place
  return <>
    {boards.length > 0 && <Tabs label={t('Quale', 'Which one')} value={board?.id ?? ''} onChange={pick} items={[...boards.map(b => [b.id, sectionName(b.section)] as [string, string]), ['', t('Solo mio', 'Only mine')]]} />}
    {board ? <SharedLine key={board.id} board={board} onBack={() => { onBack(); pick(''); say(t('Ora è solo su questo dispositivo', 'Now on this device only')) }} /> : <ShareIt kind={kind} taken={boards.map(b => b.section)} cells={cells} onDone={id => { onShared(); pick(id) }} />}
  </>
}
