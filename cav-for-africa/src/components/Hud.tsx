import { useEffect, useRef, useState } from 'react';
import { PRODUCTS, type ZoneId } from '../data/products';
import { cardUrl } from '../lib/assets';
import type { At, Scene } from '../lib/route';
import type { RigControls } from '../three/CameraRig';
import { STATION_LABELS, type Station } from '../three/floorplan';
import { Heart, Icon } from './Icons';
import Minimap from './Minimap';

export const ZONES: { id: ZoneId | null; label: string }[] = [
  { id: null, label: 'Tutta la bancarella' },
  { id: 'tessuti', label: 'Tessuti' },
  { id: 'scaffale', label: 'Scaffale' },
  { id: 'tavolo', label: 'Tavolo grande' },
  { id: 'borse', label: 'Borse e incensi' },
  { id: 'gioielli', label: 'Gioielli' },
];

interface TopProps {
  scene: Scene;
  savedCount: number;
  onHome: () => void;
  onAtrium: () => void;
  onGifts: () => void;
  onSaved: () => void;
  onPhotos: () => void;
}

export function TopBar({ scene, savedCount, onHome, onAtrium, onGifts, onSaved, onPhotos }: TopProps) {
  return (
    <nav className="topbar" aria-label="Navigazione principale">
      <button className="icon-btn" onClick={scene === 'bancarella' ? onAtrium : onHome} aria-label={scene === 'bancarella' ? 'Torna all’atrio' : 'Torna all’esterno'}>
        <Icon name="back" />
      </button>
      <button className="brand" onClick={onHome}>
        Cavour <em>for</em> Africa
      </button>
      <span className="spacer" />
      <button className="navlink" onClick={onPhotos} aria-label="Le fotografie originali">
        <Icon name="photo" />
        <span>Fotografie</span>
      </button>
      <button className="navlink" onClick={onSaved} aria-label={`La mia raccolta: ${savedCount} oggetti`}>
        <Heart filled={savedCount > 0} />
        <span>Raccolta</span>
        <b>{savedCount}</b>
      </button>
      <button className="navlink navlink-accent" onClick={onGifts} aria-label="Trova un regalo speciale">
        <Icon name="gift" />
        <span>Trova un regalo</span>
      </button>
    </nav>
  );
}

/** Pulsante che ripete il movimento finché resta premuto. */
function Hold({ label, move, turn, controls, children }: { label: string; move: number; turn: number; controls: React.RefObject<RigControls | null>; children: string }) {
  const stop = () => controls.current?.drive(0, 0);
  return (
    <button
      aria-label={label}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        controls.current?.drive(move, turn);
      }}
      onPointerUp={stop}
      onPointerCancel={stop}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') controls.current?.drive(move, turn);
      }}
      onKeyUp={stop}
    >
      {children}
    </button>
  );
}

interface WalkProps {
  at: At | null;
  onStation: (station: Station) => void;
  onEnterStall: () => void;
  onPlan: () => void;
  controls: React.RefObject<RigControls | null>;
}

export function AtriumBar({ at, onStation, onEnterStall, onPlan, controls }: WalkProps) {
  const [intro, setIntro] = useState(at === null || at === 'ingresso');
  const plan = at === 'pianta';
  const scroller = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (at && at !== 'ingresso') setIntro(false);
  }, [at]);

  const button = (id: Station) => {
    const label = STATION_LABELS.find((s) => s.id === id)!.label;
    return (
      <button key={id} aria-current={at === id} onClick={() => onStation(id)}>
        {label}
      </button>
    );
  };

  return (
    <>
      {intro && !plan && (
        <aside className="intro-card">
          <p className="intro-lead">Ogni oggetto racconta una storia.</p>
          <p>
            Cavour for Africa nasce per avvicinare culture, persone e tradizioni attraverso un progetto di solidarietà promosso dalla comunità
            del Liceo Cavour.
          </p>
          <div>
            <button className="btn" onClick={onEnterStall}>
              Avvicinati alla bancarella
            </button>
            <button className="btn btn-ghost" onClick={() => setIntro(false)}>
              Esplora l’atrio
            </button>
          </div>
        </aside>
      )}

      {!plan && !intro && (
        <>
          <Minimap />
          <p className="walk-hint">Trascina per guardare · tocca il pavimento per camminare</p>
          <div className="walk-pad" role="group" aria-label="Cammina">
            <Hold label="Gira a sinistra" move={0} turn={1} controls={controls}>
              ↺
            </Hold>
            <Hold label="Avanti" move={1} turn={0} controls={controls}>
              ↑
            </Hold>
            <Hold label="Gira a destra" move={0} turn={-1} controls={controls}>
              ↻
            </Hold>
            <Hold label="Indietro" move={-1} turn={0} controls={controls}>
              ↓
            </Hold>
          </div>
        </>
      )}

      <div className="dock" ref={scroller} role="group" aria-label="Dove vuoi andare">
        {button('ingresso')}
        {button('atrio')}
        <button className="dock-stall" onClick={onEnterStall}>
          Bancarella
        </button>
        {button('scale')}
        {button('ovest')}
        {button('est')}
        <button aria-pressed={plan} onClick={onPlan}>
          {plan ? 'Chiudi la pianta' : 'Pianta'}
        </button>
      </div>

      {plan && (
        <p className="plan-note">
          Vista dall’alto. Disposizione a croce: ingresso a sud, scale a nord, corridoi a est e a ovest. Misure stimate, non è un rilievo.
        </p>
      )}
    </>
  );
}

interface StallProps {
  zone: ZoneId | null;
  onZone: (zone: ZoneId | null) => void;
  onSelect: (id: string) => void;
  controls: React.RefObject<RigControls | null>;
}

export function StallBar({ zone, onZone, onSelect, controls }: StallProps) {
  const chips = useRef<HTMLDivElement>(null);
  const [hint, setHint] = useState(true);
  const items = zone ? PRODUCTS.filter((p) => p.zone === zone) : [];

  useEffect(() => {
    // La voce attiva resta visibile anche sugli schermi stretti.
    const box = chips.current;
    const active = box?.querySelector<HTMLElement>('[aria-current="true"]');
    if (box && active) box.scrollTo({ left: active.offsetLeft - box.clientWidth / 2 + active.clientWidth / 2, behavior: 'smooth' });
  }, [zone]);

  useEffect(() => {
    const timer = window.setTimeout(() => setHint(false), 6000);
    return () => window.clearTimeout(timer);
  }, []);

  return (
    <div className="stall-bar">
      <div className="view-tools">
        <button className="icon-btn" onClick={() => controls.current?.zoom(0.82)} aria-label="Avvicina">
          <Icon name="plus" />
        </button>
        <button className="icon-btn" onClick={() => controls.current?.zoom(1.22)} aria-label="Allontana">
          <Icon name="minus" />
        </button>
        <button
          className="icon-btn"
          onClick={() => {
            controls.current?.reset();
            onZone(null);
          }}
          aria-label="Visuale generale"
        >
          <Icon name="all" />
        </button>
      </div>

      {hint && <p className="hint">Trascina per guardare · pizzica o usa la rotella per avvicinarti</p>}

      {items.length > 0 && (
        <ul className="shelf-strip" key={zone} aria-label="Oggetti in questa zona">
          {items.map((p) => (
            <li key={p.id}>
              <button onClick={() => onSelect(p.id)} aria-label={p.name} title={p.name}>
                <img src={cardUrl(p.id)} alt="" loading="lazy" />
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="zone-chips" ref={chips} role="group" aria-label="Zone della bancarella">
        {ZONES.map((z) => (
          <button key={z.id ?? 'all'} aria-current={zone === z.id} onClick={() => onZone(z.id)}>
            {z.label}
          </button>
        ))}
      </div>
    </div>
  );
}
