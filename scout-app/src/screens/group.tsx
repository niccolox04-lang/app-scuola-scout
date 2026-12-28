import { useEffect, useState, type CSSProperties } from 'react'
import { C, TONE, on } from '../art'
import { change, choose, createGroup, deleteGroup, getCloud, join, leave, peek, useCloud, type Membership, type Notice, type Person, type Role } from '../cloud'
import { ASSOCS, anySection, assocOf } from '../data/sections'
import { Icon } from '../icons'
import { enterSection, get, l, locale, t, useStore } from '../store'
import { Empty, Field, IconBtn, Page, Tabs, go, quiet, say, useAct } from '../ui'
import { sectionName } from './calendar'

export const roleName = (r: Role) => ({ admin: t('Amministratore', 'Administrator'), capo: t('Capo', 'Leader'), membro: t('Ragazzo o ragazza', 'Young person'), genitore: t('Genitore', 'Parent') })[r]
/** Chi fa il capo vede gli strumenti della Co.Ca.; gli altri entrano nella loro branca. */
export const settleIn = (assoc: string, section: string, role: Role) => {
  const lead = assocOf(assoc).sections.find(s => s.stage === 'leader')!.id
  enterSection(getCloud().user!.name, assoc, role === 'admin' || role === 'capo' ? lead : section)
}
const tone = (section: string) => { const c = TONE[anySection(section)?.world ?? 'coca']; return { '--c': c, '--on': on(c) } as CSSProperties }
export const inviteUrl = (code: string) => `${location.origin}${location.pathname}#/entra/${code}`
const copy = async (text: string, ok: string) => { try { await navigator.clipboard.writeText(text); say(ok) } catch { say(t('Non riesco a copiare: selezionalo a mano.', 'I can’t copy: select it by hand.')) } }

export function Join({ code: given }: { code?: string }) {
  const { user } = useCloud(), [tab, setTab] = useState<'entra' | 'crea'>('entra')
  useEffect(() => { document.title = t('Entra nel gruppo', 'Join a group') + ' · Passo' }, [])
  useEffect(() => { if (given) sessionStorage.setItem('invito', given) }, [given])
  const code = given ?? sessionStorage.getItem('invito') ?? ''
  if (!user) return <Page title={t('Ti hanno invitato', 'You are invited')} tone={C.y} icon="people"><InviteCard code={code} />
    <p className="lead">{t('Per entrare serve un account: ci metti un minuto e torni qui da solo.', 'You need an account to join: it takes a minute and brings you back here.')}</p><div className="row"><a className="btn big" href="#/registrati">{t('Registrati', 'Sign up')}</a><a className="btn ghost big" href="#/accedi">{t('Ho già un account', 'I have an account')}</a></div></Page>
  return <Page title={t('Il tuo gruppo', 'Your group')} lead={t('Entri con il codice della tua branca, oppure apri tu il gruppo.', 'Join with your section’s code, or open the group yourself.')} tone={C.y} icon="people">
    {!code && <Tabs label={t('Cosa vuoi fare', 'What do you want to do')} value={tab} onChange={setTab} items={[['entra', t('Ho un codice', 'I have a code')], ['crea', t('Sono un capo e creo il gruppo', 'I’m a leader creating the group')]]} />}
    {tab === 'entra' || code ? <Enter start={code} /> : <Create />}
    <button className="link" onClick={() => { sessionStorage.removeItem('invito'); go(get().profile ? '' : 'prova') }}>{t('Ci penso più tardi', 'I’ll do it later')}</button>
  </Page>
}
type Found = Awaited<ReturnType<typeof peek>>
function InviteCard({ code }: { code: string }) {
  const [x, setX] = useState<Found | null>(null), [err, setErr] = useState('')
  useEffect(() => { if (code) peek(code).then(setX, e => setErr((e as Error).message)) }, [code])
  return err ? <p className="err" role="alert">{err}</p> : x && <Ticket x={x} />
}
const Ticket = ({ x }: { x: Found }) => <div className="ticket blk" style={tone(x.section)}><h2>{x.name}</h2><p>{x.city}, {assocOf(x.assoc).name}</p><b>{sectionName(x.section)}</b></div>

function Enter({ start }: { start: string }) {
  const [code, setCode] = useState(start), [x, setX] = useState<Found | null>(null), [role, setRole] = useState<Role>('membro'), [child, setChild] = useState(''), { busy, err, run } = useAct()
  const find = (c: string) => run(async () => setX(await peek(c)))
  useEffect(() => { if (start) void find(start) }, [start])
  if (!x) return <form className="card form" onSubmit={e => { e.preventDefault(); if (code.trim()) void find(code) }}>
    <Field label={t('Codice della branca', 'Section code')} hint={t('Otto lettere e numeri: te lo dà il tuo capo.', 'Eight letters and numbers: your leader has it.')}><input className="code-in" value={code} autoCapitalize="characters" autoComplete="off" spellCheck={false} maxLength={9} placeholder="ABCD-2345" onChange={e => setCode(e.target.value.toUpperCase())} /></Field>
    {err && <p className="err" role="alert">{err}</p>}<button className="btn big" disabled={busy}>{t('Cerca il gruppo', 'Find the group')}</button></form>
  return <form className="join" onSubmit={async e => { e.preventDefault(); if (await run(() => join({ code, role, child: child.trim() }), t('Richiesta inviata', 'Request sent'))) { sessionStorage.removeItem('invito'); if (role !== 'genitore' || !get().profile) settleIn(x.assoc, x.section, role); go('gruppo') } }}>
    <Ticket x={x} /><div className="card form"><fieldset className="pick"><legend>{t('Chi sei', 'Who you are')}</legend>{(['membro', 'genitore', 'capo'] as Role[]).map(r => <label key={r}><input type="radio" name="role" checked={role === r} onChange={() => setRole(r)} />{roleName(r)}</label>)}</fieldset>
      {role === 'genitore' && <Field label={t('Nome di tuo figlio o tua figlia', 'Your child’s first name')} hint={t('Solo il nome: serve ai capi per l’elenco delle presenze.', 'First name only: leaders need it for the attendance list.')}><input required value={child} maxLength={40} onChange={e => setChild(e.target.value)} /></Field>}
      <p>{t('Un capo controlla chi sei prima di farti entrare. Fino ad allora non vedi il calendario.', 'A leader checks who you are before letting you in. Until then you can’t see the calendar.')}</p>
      {err && <p className="err" role="alert">{err}</p>}<div className="row"><button className="btn big" disabled={busy}>{t('Chiedi di entrare', 'Ask to join')}</button><button type="button" className="btn ghost" onClick={() => { setX(null); setCode(''); sessionStorage.removeItem('invito') }}>{t('Non è il mio gruppo', 'Not my group')}</button></div></div></form>
}
function Create() {
  const s = useStore(), [f, setF] = useState({ name: '', city: '', assoc: s.profile?.assoc ?? 'agesci', section: '' }), { busy, err, run } = useAct(), list = assocOf(f.assoc).sections, section = list.some(x => x.id === f.section) ? f.section : list[0].id
  return <form className="card form" onSubmit={async e => { e.preventDefault(); if (await run(() => createGroup({ ...f, section }), t('Il gruppo è aperto', 'Your group is open'))) { settleIn(f.assoc, section, 'admin'); go('gruppo') } }}>
    <div className="cols"><Field label={t('Nome del gruppo', 'Group name')}><input required maxLength={60} value={f.name} placeholder={t('Torino 24', '3rd Riverside')} onChange={e => setF({ ...f, name: e.target.value })} /></Field><Field label={t('Città o paese', 'Town')}><input required maxLength={60} value={f.city} onChange={e => setF({ ...f, city: e.target.value })} /></Field>
      <Field label={t('Associazione', 'Association')}><select value={f.assoc} onChange={e => setF({ ...f, assoc: e.target.value })}>{ASSOCS.map(a => <option key={a.id} value={a.id}>{a.name}</option>)}</select></Field><Field label={t('Dove fai servizio', 'Where you serve')}><select value={section} onChange={e => setF({ ...f, section: e.target.value })}>{list.map(x => <option key={x.id} value={x.id}>{l(x.name)}</option>)}</select></Field></div>
    <p>{t('Ne diventi amministratore: distribuisci i codici, approvi chi entra, nomini gli altri capi. Puoi avere più amministratori.', 'You become its administrator: hand out codes, approve newcomers, appoint other leaders. There can be several administrators.')}</p>
    {err && <p className="err" role="alert">{err}</p>}<button className="btn big" disabled={busy}>{t('Crea il gruppo', 'Create the group')}</button></form>
}

export function GroupPage() {
  const { user, data, memberships, active, online } = useCloud(), [tab, setTab] = useState<'avvisi' | 'persone' | 'inviti' | 'gruppo'>('avvisi')
  const here = memberships.filter(m => m.group === active), wait = here.filter(m => m.status === 'wait'), groups = [...new Map(memberships.map(m => [m.group, m])).values()], pending = data?.people?.filter(p => p.status === 'wait').length ?? 0
  if (!user) return <Page title={t('Il tuo gruppo', 'Your group')} lead={t('Avvisi dei capi, calendario della branca, chi viene sabato.', 'Leaders’ notices, your section’s calendar, who is coming on Saturday.')}><div className="row"><a className="btn big" href="#/registrati">{t('Registrati', 'Sign up')}</a><a className="btn ghost big" href="#/accedi">{t('Accedi', 'Sign in')}</a></div></Page>
  if (!memberships.length) return <Join />
  const m = here[0] ?? memberships[0], t0 = tab !== 'avvisi' && !data?.manage.length ? 'avvisi' : tab
  return <Page title={m.name} lead={`${m.city}, ${assocOf(m.assoc).name}`} tone={TONE[anySection(m.section)?.world ?? 'coca']} icon="people">
    {(groups.length > 1) && <Field label={t('Gruppo', 'Group')}><select value={active ?? ''} onChange={e => void choose(e.target.value)}>{groups.map(g => <option key={g.group} value={g.group}>{g.name}, {g.city}</option>)}</select></Field>}
    {!online && <p className="note-line" role="status">{t('Sei senza rete: vedi l’ultima copia.', 'You are offline: this is the latest copy.')}</p>}
    {wait.map(w => <section key={w.id} className="call blk" style={{ '--c': C.y, '--on': C.k } as CSSProperties}><div><h2>{t('Aspetti il via libera', 'Waiting for the go-ahead')}</h2><p>{sectionName(w.section)}, {roleName(w.role).toLowerCase()}{w.child && ` (${w.child})`}. {t('Un capo deve approvarti: se tarda, faglielo presente alla prossima riunione.', 'A leader has to approve you: if it takes long, mention it at the next meeting.')}</p></div><LeaveBtn m={w} label={t('Ritira la richiesta', 'Withdraw request')} /></section>)}
    {data && <>
      {data.manage.length > 0 && <Tabs label={t('Parti del gruppo', 'Group areas')} value={t0} onChange={setTab} items={[['avvisi', t('Avvisi', 'Notices')], ['persone', pending ? t(`Persone (${pending} in attesa)`, `People (${pending} waiting)`) : t('Persone', 'People')], ['inviti', t('Codici di invito', 'Invite codes')], ...(data.admin ? [['gruppo', t('Dati del gruppo', 'Group details')] as ['gruppo', string]] : [])]} />}
      {t0 === 'avvisi' && <Notices />}{t0 === 'persone' && <People />}{t0 === 'inviti' && <Codes />}{t0 === 'gruppo' && <Details />}
      {t0 === 'avvisi' && <section className="block"><h2>{t('Dove sei', 'Where you are')}</h2><ul className="rows">{here.filter(x => x.status === 'ok').map(x => <li key={x.id}><b>{sectionName(x.section)}</b><span>{roleName(x.role)}{x.child && `, ${x.child}`}</span><LeaveBtn m={x} label={t('Esci', 'Leave')} /></li>)}</ul><div className="row"><a className="btn" href="#/calendario"><Icon n="calendar" s={20} />{t('Calendario della branca', 'Section calendar')}</a><a className="btn ghost" href="#/entra">{t('Aggiungi un’altra branca', 'Add another section')}</a></div></section>}
    </>}
  </Page>
}
function LeaveBtn({ m, label }: { m: Membership; label: string }) {
  const [sure, setSure] = useState(false)
  return sure ? <span className="row"><button className="btn danger" onClick={() => quiet(leave(m.id), t('Fatto', 'Done'))}>{t('Conferma', 'Confirm')}</button><button className="btn ghost" onClick={() => setSure(false)}>{t('Annulla', 'Cancel')}</button></span> : <button className="btn ghost" onClick={() => setSure(true)}>{label}</button>
}

const ago = (at: number) => new Date(at).toLocaleDateString(locale(), { weekday: 'short', day: 'numeric', month: 'short' })
export function NoticeBlock({ n }: { n: Notice }) {
  const [sure, setSure] = useState(false)
  return <article className={n.read ? 'notice' : 'notice new blk'} style={n.read ? undefined : tone(n.section)}><header><h3>{n.title}</h3>{n.can && <IconBtn n="x" label={t(`Elimina ${n.title}`, `Delete ${n.title}`)} onClick={() => setSure(true)} />}</header>{n.body && <p>{n.body}</p>}
    <p className="by">{[n.author, ago(n.at), sectionName(n.section)].filter(Boolean).join(', ')}{n.reads !== undefined && `. ${n.reads === 1 ? t('Letto da 1 persona', 'Read by 1 person') : t(`Letto da ${n.reads} persone`, `Read by ${n.reads} people`)}`}</p>
    {sure ? <div className="row"><button className="btn danger" onClick={() => quiet(change('DELETE', '/notices/' + n.id))}>{t('Elimina per tutti', 'Delete for everyone')}</button><button className="btn ghost" onClick={() => setSure(false)}>{t('Tienilo', 'Keep it')}</button></div> : !n.read && <button className="btn" onClick={() => quiet(change('PUT', `/notices/${n.id}/read`))}><Icon n="check" s={20} />{t('Ho letto', 'Got it')}</button>}</article>
}
function Notices() {
  const { data } = useCloud(), d = data!, [open, setOpen] = useState(false), { busy, err, run } = useAct(), first = d.me.find(m => d.lead.includes(m.section))?.section ?? d.lead[0] ?? '', [f, setF] = useState({ section: first, title: '', body: '' })
  return <section className="notices"><div className="card-head"><h2>{t('Avvisi', 'Notices')}</h2>{d.lead.length > 0 && !open && <button className="btn" onClick={() => setOpen(true)}><Icon n="plus" s={20} />{t('Scrivi un avviso', 'Write a notice')}</button>}</div>
    {open && <form className="card form" onSubmit={async e => { e.preventDefault(); if (await run(() => change('POST', `/groups/${d.group.id}/notices`, f), t('Avviso pubblicato', 'Notice published'))) { setF({ ...f, title: '', body: '' }); setOpen(false) } }}>
      <fieldset className="pick"><legend>{t('Chi lo legge', 'Who reads it')}</legend>{d.lead.map(x => <label key={x}><input type="radio" name="to" checked={f.section === x} onChange={() => setF({ ...f, section: x })} />{sectionName(x)}</label>)}</fieldset>
      <Field label={t('Titolo', 'Title')}><input required autoFocus maxLength={100} value={f.title} onChange={e => setF({ ...f, title: e.target.value })} /></Field><Field label={t('Testo', 'Text')}><textarea rows={4} maxLength={3000} value={f.body} onChange={e => setF({ ...f, body: e.target.value })} /></Field>
      {err && <p className="err" role="alert">{err}</p>}<div className="row"><button className="btn" disabled={busy}>{t('Pubblica', 'Publish')}</button><button type="button" className="btn ghost" onClick={() => setOpen(false)}>{t('Lascia perdere', 'Cancel')}</button></div></form>}
    {d.notices.map(n => <NoticeBlock key={n.id} n={n} />)}{!d.notices.length && !open && <Empty>{d.lead.length ? t('Scrivi il primo avviso: cosa portare, un cambio d’orario, un grazie.', 'Write the first notice: what to bring, a change of time, a thank-you.') : t('Nessun avviso dai capi.', 'No notices from your leaders.')}</Empty>}</section>
}

function People() {
  const { data } = useCloud(), d = data!, list = d.people ?? [], wait = list.filter(p => p.status === 'wait'), ok = list.filter(p => p.status === 'ok')
  return <>{wait.length > 0 && <section className="call blk tall" style={{ '--c': C.y, '--on': C.k } as CSSProperties}><h2>{t('Chiedono di entrare', 'Asking to join')}</h2><p>{t('Approva solo chi conosci di persona.', 'Only approve people you know in person.')}</p><ul className="rows">{wait.map(p => <PersonRow key={p.id} p={p} />)}</ul></section>}
    {d.manage.map(s => { const who = ok.filter(p => p.section === s); return who.length > 0 && <section key={s} className="roster" style={tone(s)}><h2>{sectionName(s)}<span>{who.length}</span></h2><ul className="rows">{who.map(p => <PersonRow key={p.id} p={p} />)}</ul></section> })}
    {ok.length <= 1 && <Empty>{t('Per ora ci sei solo tu. Manda i codici di invito alle branche.', 'It’s only you for now. Send the invite codes to your sections.')}</Empty>}</>
}
function PersonRow({ p }: { p: Person }) {
  const { data } = useCloud(), d = data!, [sure, setSure] = useState(false), high = p.role === 'admin' || p.role === 'capo', can = d.admin || !high, sections = assocOf(d.group.assoc).sections
  const patch = (b: Partial<Person>, ok?: string) => quiet(change('PATCH', '/members/' + p.id, b), ok), off = () => quiet(p.self ? leave(p.id) : change('DELETE', '/members/' + p.id), t('Fatto', 'Done'))
  return <li><b>{p.name}{p.self && ` (${t('tu', 'you')})`}{p.child && <small>{t(`genitore di ${p.child}`, `parent of ${p.child}`)}</small>}</b>
    {p.status === 'wait' ? <><span>{roleName(p.role)}, {sectionName(p.section)}</span>{can ? <><button className="btn" onClick={() => patch({ role: p.role }, t(`${p.name} è nel gruppo`, `${p.name} is in the group`))}>{t('Approva', 'Approve')}</button><button className="btn ghost" onClick={off}>{t('Rifiuta', 'Decline')}</button></> : <span>{t('Lo approva un amministratore', 'An administrator approves this')}</span>}</>
      : sure ? <span className="row"><button className="btn danger" onClick={off}>{t('Togli dal gruppo', 'Remove from group')}</button><button className="btn ghost" onClick={() => setSure(false)}>{t('Annulla', 'Cancel')}</button></span>
      : <>{d.admin ? <><select aria-label={t(`Ruolo di ${p.name}`, `Role of ${p.name}`)} value={p.role} onChange={e => patch({ role: e.target.value as Role }, t('Ruolo cambiato', 'Role changed'))}>{(['admin', 'capo', 'membro', 'genitore'] as Role[]).map(r => <option key={r} value={r}>{roleName(r)}</option>)}</select><select aria-label={t(`Branca di ${p.name}`, `Section of ${p.name}`)} value={p.section} onChange={e => patch({ section: e.target.value }, t('Branca cambiata', 'Section changed'))}>{sections.map(x => <option key={x.id} value={x.id}>{l(x.name)}</option>)}</select></> : <span>{roleName(p.role)}</span>}{can && <IconBtn n="x" label={t(`Togli ${p.name}`, `Remove ${p.name}`)} onClick={() => setSure(true)} />}</>}</li>
}
function Codes() {
  const { data } = useCloud(), d = data!, [sure, setSure] = useState('')
  return <><p className="lead">{t('Un codice per branca. Chi lo usa resta in attesa finché un capo non lo approva.', 'One code per section. Whoever uses it waits until a leader approves them.')}</p><div className="codes">{d.manage.map(s => { const c = d.codes?.[s] ?? ''; return <article key={s} className="blk" style={tone(s)}><h3>{sectionName(s)}</h3><output className="code-big">{c}</output><div className="row"><button className="btn" onClick={() => copy(inviteUrl(c), t('Invito copiato: incollalo nella chat dei genitori', 'Invite copied: paste it in the parents’ chat'))}><Icon n="copy" s={20} />{t('Copia l’invito', 'Copy invite')}</button>{sure === s ? <button className="btn danger" onClick={() => { setSure(''); void quiet(change('POST', `/groups/${d.group.id}/codes`, { section: s }), t('Codice nuovo: il vecchio non vale più', 'New code: the old one no longer works')) }}>{t('Sì, annulla il vecchio', 'Yes, cancel the old one')}</button> : <button className="btn ghost" onClick={() => setSure(s)}>{t('Cambia codice', 'Change code')}</button>}</div></article> })}</div></>
}
function Details() {
  const { data } = useCloud(), g = data!.group, [f, setF] = useState({ name: g.name, city: g.city }), [name, setName] = useState(''), [open, setOpen] = useState(false), { busy, err, run } = useAct(), del = useAct()
  return <><form className="card form" onSubmit={e => { e.preventDefault(); void run(() => change('PATCH', '/groups/' + g.id, f), t('Salvato', 'Saved')) }}><div className="cols"><Field label={t('Nome del gruppo', 'Group name')}><input required maxLength={60} value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></Field><Field label={t('Città o paese', 'Town')}><input required maxLength={60} value={f.city} onChange={e => setF({ ...f, city: e.target.value })} /></Field></div>{err && <p className="err" role="alert">{err}</p>}<button className="btn" disabled={busy}>{t('Salva', 'Save')}</button></form>
    {open ? <form className="ask" onSubmit={e => { e.preventDefault(); void del.run(() => deleteGroup(g.id, name), t('Gruppo eliminato', 'Group deleted')) }}><h2>{t('Elimini il gruppo per tutti', 'You are deleting the group for everyone')}</h2><p>{t('Spariscono calendario, avvisi, presenze e persone. Non si può annullare.', 'Calendar, notices, attendance and people all go. It cannot be undone.')}</p><Field label={t(`Scrivi «${g.name}» per confermare`, `Type “${g.name}” to confirm`)}><input value={name} onChange={e => setName(e.target.value)} /></Field>{del.err && <p className="err" role="alert">{del.err}</p>}<div className="row"><button className="btn danger" disabled={del.busy}>{t('Elimina il gruppo', 'Delete the group')}</button><button type="button" className="btn ghost" onClick={() => setOpen(false)}>{t('Tienilo', 'Keep it')}</button></div></form> : <button className="link" onClick={() => setOpen(true)}>{t('Elimina il gruppo', 'Delete the group')}</button>}</>
}
