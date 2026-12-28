import type { ReactNode } from 'react'
import { on } from './art'

const S: Record<string, ReactNode> = {
  home: <path d="M3 20 12 4l9 16ZM9 20l3-6 3 6" />,
  path: <path d="M8 21c0-5 9-4 9-9s-9-3-9-7c0-1 .5-2 1-2M5 21h6M15 5h5l-1.5 1.5L20 8h-5V3" />,
  place: <path d="M4 21V9l8-6 8 6v12M9 21v-6h6v6" />,
  tools: <path d="M6 8a6 6 0 0 1 12 0v12H6ZM9 8V5M15 8V5M6 13h12M10 13v3h4v-3" />,
  diary: <path d="M6 3h13v18H6a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2ZM8 3v18M12 8h4M12 12h4" />,
  compass: <><circle cx="12" cy="12" r="9" /><path d="m15.5 8.5-2 5-5 2 2-5Z" /></>,
  sun: <path d="M3 18h18M7 18a5 5 0 0 1 10 0M12 4v4M4.5 8.5l2 2M19.5 8.5l-2 2M8 21h8" />,
  signs: <path d="M12 21V4M12 5h6l3 2.5L18 10h-6M12 12H6l-3 2.5L6 17h6" />,
  knot: <path d="M3 9h7c6 0 6 8 1 8s-5-8 1-8h9M3 13h4M17 13h4" />,
  bag: <path d="M7 9a5 5 0 0 1 10 0v11H7ZM10 5a2 2 0 0 1 4 0M7 14h10M4 13v6h3M20 13v6h-3" />,
  signal: <path d="M12 21V9M12 9 5 3v7l7 2M12 9l7-6v7l-7 2" />,
  song: <path d="M9 18V5l11-2v13M9 18a3 2.5 0 1 1-6 0 3 2.5 0 0 1 6 0ZM20 16a3 2.5 0 1 1-6 0 3 2.5 0 0 1 6 0Z" />,
  game: <><circle cx="12" cy="12" r="9" /><path d="M5.5 6c4 3 4 9 0 12M18.5 6c-4 3-4 9 0 12M3 12h18" /></>,
  pot: <path d="M4 10h16v6a4 4 0 0 1-4 4H8a4 4 0 0 1-4-4ZM2 10h20M9 6c-1-1 1-2 0-3M14 6c-1-1 1-2 0-3" />,
  aid: <path d="M4 7h16v13H4ZM9 7V4h6v3M12 10v7M8.5 13.5h7" />,
  people: <><circle cx="9" cy="8" r="3.5" /><path d="M2.5 20c.5-8 12.5-8 13 0M16 4.800a3.5 3.5 0 0 1 0 6.400M18 14c2.2.8 3.3 3 3.5 6" /></>,
  user: <><circle cx="12" cy="8" r="4" /><path d="M4 21c.7-9 15.3-9 16 0" /></>, lock: <path d="M5 11h14v10H5ZM8 11V8a4 4 0 0 1 8 0v3M12 15v2" />, copy: <path d="M8 8h12v13H8ZM16 8V3H4v13h4" />,
  gear: <><circle cx="12" cy="12" r="3" /><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.2 2.2M16.2 16.2l2.2 2.2M5.6 18.4l2.2-2.2M16.2 7.8l2.2-2.2" /></>,
  eye: <><path d="M2 12c5-8 15-8 20 0-5 8-15 8-20 0Z" /><circle cx="12" cy="12" r="3" /></>,
  calendar: <path d="M4 6h16v14H4ZM4 11h16M8 3v5M16 3v5M8 15h2M14 15h2" />, news: <path d="M4 5h13v14H6a2 2 0 0 1-2-2ZM17 9h3v8a2 2 0 0 1-3 2M7 9h7M7 13h7M7 16h4" />,
  groups: <path d="M5 21V4l14 5-14 5M5 21h5" />, rota: <path d="M20 12a8 8 0 0 1-14 5M4 12a8 8 0 0 1 14-5M18 3v4h-4M6 21v-4h4" />, badge: <><circle cx="12" cy="9" r="6" /><path d="m8.5 14-1.5 7 5-3 5 3-1.5-7" /></>,
  book: <path d="M12 6c-3-2-6-2-9-1v14c3-1 6-1 9 1 3-2 6-2 9-1V5c-3-1-6-1-9 1ZM12 6v14" />, cross: <path d="M12 3v18M6 9h12" />, candle: <path d="M9 11h6v10H9ZM12 11V9M12 9c-3-2 0-4 0-6 0 2 3 4 0 6Z" />,
  flag: <path d="M5 21V4c5-3 8 3 14 0v10c-6 3-9-3-14 0" />, cash: <><path d="M3 7h18v11H3Z" /><circle cx="12" cy="12.5" r="2.5" /><path d="M6 10v5M18 10v5" /></>, fund: <path d="M4 11h16l-2 9H6ZM8 11l3-7M16 11l-3-7M10 14v3M14 14v3" />,
  list: <path d="M5 3h14v18H5ZM8 8h1M12 8h4M8 12h1M12 12h4M8 16h1M12 16h4" />, grid: <path d="M4 4h6v6H4ZM14 4h6v6h-6ZM4 14h6v6H4ZM14 14h6v6h-6Z" />, star: <path d="m12 3 2.7 6 6.3.6-4.8 4.2 1.5 6.2L12 16.7 6.3 20l1.5-6.2L3 9.6 9.3 9Z" />,
  leaf: <path d="M5 19C3 9 10 4 20 4c0 10-5 17-15 15ZM4 21l9-10" />, tree: <path d="M12 3 6 11h3l-4 6h14l-4-6h3ZM12 17v4" />, fire: <path d="M12 3c1 4 6 6 6 11a6 6 0 0 1-12 0c0-2 1-3 2-4 0 2 1 3 2 3 1-3-1-6 2-10Z" />, wrench: <path d="M14 4a5 5 0 0 0-1 7L4 20M20 9a5 5 0 0 1-6 2M4 4l16 16" />,
  mask: <path d="M4 5c5 2 11 2 16 0 0 9-3 15-8 15S4 14 4 5ZM8 10h2M14 10h2M9 14c2 2 4 2 6 0" />, boot: <path d="M7 3h6v9c3 1 7 1 7 5v2H7ZM7 16h13" />, share: <path d="M12 15V3M8 7l4-4 4 4M5 12v8h14v-8" />, paw: <path d="M12 12c3 0 5 3 4.5 5.5S14 19 12 19s-4 1-4.5-1.5S9 12 12 12ZM6 9v1.5M18 9v1.5M10 5v2M14 5v2" />, menu: <path d="M4 7h16M4 12h16M4 17h16" />,
  card: <><path d="M3 5h18v14H3Z" /><circle cx="8.5" cy="10.5" r="2" /><path d="M5.5 16c.5-3 5.5-3 6 0M14.5 10h4M14.5 14h4" /></>, search: <><circle cx="10.5" cy="10.5" r="6.5" /><path d="m15.5 15.5 5 5" /></>,
  sos: <path d="M12 3 22 20H2ZM12 9.500v5M12 17v.5" />, bolt: <path d="M6 13a4 4 0 0 1 1-8 6 6 0 0 1 11 2 3.500 3.500 0 0 1 0 6M13 10l-4 6h5l-3 6" />, cloud: <path d="M7 19a5 5 0 0 1 0-10 6 6 0 0 1 11 2 4 4 0 0 1 0 8Z" />,
  rain: <path d="M7 14a4 4 0 0 1 0-8 6 6 0 0 1 11 2 3 3 0 0 1 0 6ZM8 17l-1 4M13 17l-1 4M18 17l-1 4" />, snow: <path d="M12 3v18M4.200 7.500l15.600 9M19.800 7.500l-15.600 9M9.500 4.500 12 7l2.500-2.500M9.500 19.500 12 17l2.500 2.500" />, sunny: <><circle cx="12" cy="12" r="4.500" /><path d="M12 2v2.500M12 19.500V22M2 12h2.500M19.500 12H22M5 5l1.700 1.700M17.300 17.300 19 19M5 19l1.700-1.700M17.300 6.700 19 5" /></>,
  heart: <path d="M12 20C4 14 2 10 4 6.500 6 3.500 10 4 12 7.500 14 4 18 3.500 20 6.500 22 10 20 14 12 20Z" />, shield: <path d="M12 3l8 3c0 8-2 12-8 15-6-3-8-7-8-15ZM8.500 12l2.500 2.500 4.500-5" />, knots: <path d="M4 5h16v11h-8l-5 4v-4H4ZM12 7.500V11M12 13v.3" />,
  tent: <path d="M2 20 12 4l10 16ZM12 4v6M8.500 20 12 12l3.500 8" />, plate: <path d="M6 3v18M3.500 3v5c0 3 5 3 5 0V3M17 21V3c-3 2-4 6-3 10h3" />, form: <path d="M5 3h14v18H5ZM8 8l1.300 1.300L12 6.800M14 8h2M8 14l1.300 1.300 2.700-2.500M14 14h2" />,
  letter: <path d="M3 5h18v14H3ZM3 6l9 7 9-7" />, box: <path d="M3 8l9-5 9 5v9l-9 5-9-5ZM3 8l9 5 9-5M12 13v9" />, study: <path d="M2 9l10-5 10 5-10 5ZM6 11.500V17c3 3 9 3 12 0v-5.500M22 9v6" />, idea: <path d="M9 18h6M10 21h4M9 18c0-3-4-4-4-9a7 7 0 0 1 14 0c0 5-4 6-4 9Z" />,
  moon: <path d="M20 14A8.500 8.500 0 1 1 10 4a7 7 0 0 0 10 10ZM17 3v4M15 5h4" />, ruler: <path d="M3 16 16 3l5 5L8 21ZM7 12l2 2M10 9l3 3M13 6l2 2" />, whistle: <path d="M3 9h18v4h-7a5.500 5.500 0 1 1-10.500-1ZM12 9V5M9 13.500v.5" />, globe: <><circle cx="12" cy="12" r="9" /><path d="M3 12h18M12 3c5 5 5 13 0 18M12 3c-5 5-5 13 0 18" /></>,
  check: <path d="m5 12.5 5 5L19.5 7" />, x: <path d="M6 6l12 12M18 6 6 18" />, plus: <path d="M12 5v14M5 12h14" />,
  back: <path d="M19 12H5M11 6l-6 6 6 6" />, up: <path d="m6 14 6-6 6 6" />, down: <path d="m6 10 6 6 6-6" />, camera: <path d="M3 8h4l2-3h6l2 3h4v12H3ZM12 17a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z" />,
}
export const Icon = ({ n, s = 24 }: { n: string; s?: number }) => (
  <svg className="icon" width={s} height={s} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">{S[n]}</svg>
)

/** Distintivo: un colore pieno e un segno grande. */
export const Patch = ({ icon, color, size = 64, off }: { icon: string; color: string; size?: number; off?: boolean }) => <span className={off ? 'patch off' : 'patch'} style={{ background: off ? undefined : color, color: off ? undefined : on(color), width: size, height: size }} aria-hidden="true"><Icon n={icon} s={Math.round(size * .62)} /></span>

/** Oggetti del gioco di Kim: sagome piene, facili da nominare. */
export const THINGS: { id: string; name: [string, string]; art: ReactNode }[] = [
  { id: 'tent', name: ['tenda', 'tent'], art: <><path fill="#E4572E" d="M4 40 24 8l20 32Z" /><path fill="#7A1F1F" d="M17 40 24 22l7 18Z" /></> },
  { id: 'leaf', name: ['foglia', 'leaf'], art: <><path fill="#3E9B57" d="M8 40C4 18 20 6 42 6c0 22-12 36-34 34Z" /><path stroke="#14502B" strokeWidth="2.5" d="M6 43 32 16" /></> },
  { id: 'cup', name: ['tazza', 'mug'], art: <><path fill="none" stroke="#24527A" strokeWidth="5" d="M33 18h5a5 5 0 0 1 0 14h-5" /><path fill="#3F88C5" d="M8 12h27v24a5 5 0 0 1-5 5H13a5 5 0 0 1-5-5Z" /></> },
  { id: 'boot', name: ['scarpone', 'boot'], art: <><path fill="#8A5A2B" d="M12 6h15v18c8 2 16 4 16 12H12Z" /><path fill="#3B2412" d="M10 36h34v6H10Z" /></> },
  { id: 'key', name: ['chiave', 'key'], art: <path fill="none" stroke="#C98A00" strokeWidth="6" d="M15 33a8 8 0 1 0 0-.1ZM21 25 40 6M33 13l6 6" /> },
  { id: 'star', name: ['stella', 'star'], art: <path fill="#F2B400" d="m24 4 6 13 14 2-10 10 2 15-12-7-12 7 2-15L4 19l14-2Z" /> },
  { id: 'mushroom', name: ['fungo', 'mushroom'], art: <><path fill="#F1DFC0" d="M18 24h12l2 18H16Z" /><path fill="#C8352B" d="M4 26a20 18 0 0 1 40 0Z" /><circle cx="17" cy="17" r="3" fill="#fff" /><circle cx="29" cy="14" r="3" fill="#fff" /></> },
  { id: 'fish', name: ['pesce', 'fish'], art: <><path fill="#2C9C95" d="M4 24c8-14 24-14 30 0-6 14-22 14-30 0ZM32 24l12-10v20Z" /><circle cx="13" cy="21" r="2.5" fill="#fff" /></> },
  { id: 'torch', name: ['torcia', 'torch'], art: <><path fill="#444C66" d="M18 20h12v22H18Z" /><path fill="#6C7593" d="M12 8h24l-6 12H18Z" /><path fill="#FFD23F" d="M12 3h24v5H12Z" /></> },
  { id: 'feather', name: ['piuma', 'feather'], art: <><path fill="#8E5BB5" d="M10 38C8 20 22 6 42 5c0 18-10 32-32 33Z" /><path stroke="#4D2A69" strokeWidth="2.5" d="M5 44 36 11" /></> },
  { id: 'apple', name: ['mela', 'apple'], art: <><path fill="#D7263D" d="M24 14c-9-5-18 0-18 11s9 19 18 16c9 3 18-5 18-16s-9-16-18-11Z" /><path stroke="#5A3517" strokeWidth="3" d="M24 14c0-5 2-8 5-10" /></> },
  { id: 'map', name: ['mappa', 'map'], art: <><path fill="#8CC084" d="m4 10 13-5 14 5 13-5v33l-13 5-14-5-13 5Z" /><path fill="none" stroke="#33691E" strokeWidth="2.5" d="M17 5v33M31 10v33" /></> },
]
