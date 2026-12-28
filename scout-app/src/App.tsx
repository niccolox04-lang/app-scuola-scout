import { useEffect, useState } from 'react'
import { useCloud } from './cloud'
import { anySection, type World } from './data/sections'
import { ALL, Everything } from './features'
import { Icon } from './icons'
import { Invite } from './screens/calendar'
import { Join } from './screens/group'
import { Home } from './screens/main'
import { Settings } from './screens/settings'
import { Auth, Start, Welcome } from './screens/welcome'
import { isSaveFailed, set, t, useStore } from './store'
import { Toast, useRoute } from './ui'

const night = matchMedia('(prefers-color-scheme: dark)')
export const Mark = ({ s = 34 }: { s?: number }) => <svg width={s} height={s} viewBox="0 0 40 40" aria-hidden="true" className="mark"><path d="M20 3 39 37H1Z" /><path d="M9 37c8-2 14-5 12-10-2-4-7-4-5-8 1-3 3-3 4-6" /></svg>

export function App() {
  const s = useStore(), { user, data, memberships } = useCloud()
  const route = useRoute()
  const [dark, setDark] = useState(night.matches)
  const [top, sub] = route.split('/')
  const section = s.profile && anySection(s.profile.section)
  const world: World = section?.world ?? 'branco'

  useEffect(() => { const f = () => setDark(night.matches); night.addEventListener('change', f); return () => night.removeEventListener('change', f) }, [])
  useEffect(() => {
    const r = document.documentElement
    r.lang = s.lang
    r.dataset.world = world
    r.dataset.theme = s.red || s.theme === 'dark' || s.theme === 'auto' && dark ? 'dark' : 'light'
    r.toggleAttribute('data-red', s.red)
    r.toggleAttribute('data-calm', s.prefs.calm)
    r.toggleAttribute('data-big', s.big || !!section && world === 'branco')
  })
  useEffect(() => { scrollTo(0, 0) }, [route, !s.profile])

  const full = top === 'benvenuto' ? <Welcome /> : (top === 'accedi' || top === 'registrati' || top === 'recupero') ? <Auth key={top} mode={top} />
    : top === 'prova' ? <Start /> : top === 'entra' ? null
    : !section ? user && top !== '' ? <Start /> : <Welcome /> : !user && !s.guest && top === '' ? <Welcome /> : null
  if (full) return <><a className="skip" href="#main" onClick={e => { e.preventDefault(); document.querySelector<HTMLElement>('#main a, #main button, #main input')?.focus() }}>{t('Vai al contenuto', 'Skip to content')}</a>{full}<Toast /></>

  const feature = ALL.find(f => f.route === top), here = (r: string) => top === r ? 'page' as const : undefined, bell = (data?.notices.filter(n => !n.read).length ?? 0) + (data?.people?.filter(p => p.status === 'wait').length ?? 0)
  const links = [['', 'home', t('Oggi', 'Today')], ['calendario', 'calendar', t('Calendario', 'Calendar')], ['gruppo', 'people', t('Gruppo', 'Group')], ['sentiero', 'path', t('Sentiero', 'Path')], ['tutto', 'grid', t('Tutto', 'Everything')]] as const
  const nav = (cls: string, label: string) => <nav className={cls} aria-label={label}>{links.map(([r, i, n]) => <a key={r} href={'#/' + r} aria-current={here(r)}><Icon n={i} s={22} />{n}{r === 'gruppo' && bell > 0 && <em aria-label={t(`${bell} novità`, `${bell} new`)}>{bell}</em>}</a>)}</nav>
  return (
    <div className="shell">
      <a className="skip" href="#main" onClick={e => { e.preventDefault(); const m = document.getElementById('main'); m?.setAttribute('tabindex', '-1'); m?.focus() }}>{t('Vai al contenuto', 'Skip to content')}</a>
      <header className="top"><a className="brand" href="#/"><Mark />Passo</a>
        {section && nav('nav', t('Principale', 'Main'))}
        <div className="top-end"><a className="sos-link" href="#/emergenza" aria-current={here('emergenza')} aria-label={t('SOS, emergenza', 'SOS, emergency')}>SOS</a><button className="icon-btn red-eye" aria-pressed={s.red} aria-label={t('Visione notturna rossa', 'Red night vision')} title={t('Visione notturna rossa', 'Red night vision')} onClick={() => set({ red: !s.red })}><Icon n="eye" /></button>
          {section && <a className="icon-btn" href="#/impostazioni" aria-current={here('impostazioni')} aria-label={t('Preferenze', 'Preferences')} title={t('Preferenze', 'Preferences')}><Icon n="gear" /></a>}
          {user ? <a className="who" href={memberships.length ? '#/gruppo' : '#/entra'} title={user.name} aria-label={t(`Account di ${user.name}`, `${user.name}’s account`)}>{user.name.slice(0, 1).toUpperCase()}</a> : <a className="who in" href="#/accedi">{t('Accedi', 'Sign in')}</a>}</div></header>
      <div className="view" key={route}>
        {isSaveFailed() && <p className="warn" role="alert">{t('Questo browser non sta salvando i dati: fuori dalla navigazione privata funziona.', 'This browser is not saving your data: it works outside private browsing.')}</p>}
        {top === 'entra' ? <Join code={sub} /> : feature ? <feature.view /> : top === 'invito' ? <Invite data={sub ?? ''} /> : top === 'impostazioni' ? <Settings /> : top === 'tutto' ? <Everything world={world} /> : <Home world={world} section={section!} />}
      </div>
      {section && nav('tabbar', t('Principale', 'Main'))}
      <Toast />
    </div>
  )
}
