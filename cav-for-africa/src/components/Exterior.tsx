import { useEffect, useRef } from 'react';
import { sceneUrl } from '../lib/assets';
import { reducedMotion } from '../lib/device';

interface Props {
  entering: boolean;
  onEnter: () => void;
}

/** Scena 1: la facciata del liceo, con parallasse e ingresso dal portone. */
export default function Exterior({ entering, onEnter }: Props) {
  const root = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (reducedMotion()) return;
    let frame = 0;
    let x = 0;
    let y = 0;
    const apply = () => {
      frame = 0;
      root.current?.style.setProperty('--px', x.toFixed(3));
      root.current?.style.setProperty('--py', y.toFixed(3));
    };
    const move = (e: PointerEvent) => {
      x = (e.clientX / window.innerWidth) * 2 - 1;
      y = (e.clientY / window.innerHeight) * 2 - 1;
      frame ||= requestAnimationFrame(apply);
    };
    const tilt = (e: DeviceOrientationEvent) => {
      if (e.gamma === null || e.beta === null) return;
      x = Math.max(-1, Math.min(1, e.gamma / 25));
      y = Math.max(-1, Math.min(1, (e.beta - 55) / 25));
      frame ||= requestAnimationFrame(apply);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('deviceorientation', tilt);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('deviceorientation', tilt);
      cancelAnimationFrame(frame);
    };
  }, []);

  return (
    <div className="exterior" data-entering={entering} ref={root}>
      <div className="ext-bg" style={{ backgroundImage: `url(${sceneUrl('facciata-x3.webp')})` }} aria-hidden />
      <div className="ext-light" aria-hidden />

      <main className="ext-content">
        <header className="ext-copy">
          <p className="eyebrow">Liceo Cavour · Torino</p>
          <h1>
            <span>Cavour</span> <em>for</em> <span>Africa</span>
          </h1>
          <p className="ext-sub">Ogni oggetto racconta una storia.</p>
          <p className="ext-intro">
            Un progetto di solidarietà promosso dalla comunità del Liceo Cavour, per avvicinare culture, persone e tradizioni.
          </p>
          <button className="btn btn-enter" onClick={onEnter} disabled={entering}>
            <span>Entra nel Cavour</span>
            <svg viewBox="0 0 24 24" aria-hidden>
              <path d="M5 12h13M13 6l6 6-6 6" />
            </svg>
          </button>
        </header>

        <figure className="ext-frame">
          <div className="ext-photo">
            <img
              src={sceneUrl('facciata-x3.webp')}
              alt="La facciata del Liceo Cavour di Torino, con il portone d'ingresso e la bandiera"
              width={822}
              height={552}
            />
          </div>
          <figcaption>La facciata del Liceo Cavour</figcaption>
        </figure>
      </main>
    </div>
  );
}
