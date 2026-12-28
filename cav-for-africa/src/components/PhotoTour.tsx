import { useEffect, useMemo, useState } from 'react';
import { PRODUCTS, PRODUCT_BY_ID } from '../data/products';
import { ITEM_META, PHOTO_IDS, PHOTO_META, photoUrl, thumbUrl } from '../lib/assets';
import { Icon } from './Icons';

const TITLES: Record<string, string> = {
  p01: 'Lo scaffale e i cesti',
  p02: 'Il tavolo grande',
  p03: 'Karité, cuoio e legno',
  p04: 'Batik e telo blu',
  p05: 'Ventagli e bambole',
  p06: 'I tavoli dei gioielli',
  p07: 'Tamburi, cesti e perle',
  p08: 'Collane e bracciali',
  p09: 'Cuoio, ceramica, rose del deserto',
  p10: 'Cesti di bracciali e anelli',
  p11: 'Tessuti e profumi',
  p12: 'Pendenti e collane',
  p13: 'L’insegna Cavour for Africa',
  p14: 'La grande coperta',
  p15: 'Stoffe e dipinto',
  p16: 'Borse, incensi e bambole',
  p17: 'Borse e incensi, seconda inquadratura',
};

/** Coppie (foto, prodotti che vi compaiono), ricavate dai ritagli. */
function spotsFor(photo: string) {
  return PRODUCTS.filter((p) => ITEM_META[p.id]?.src === photo).map((p) => {
    const [l, t, r, b] = ITEM_META[p.id].bbox;
    const { w, h } = PHOTO_META[photo];
    return { id: p.id, x: ((l + r) / 2 / w) * 100, y: ((t + b) / 2 / h) * 100 };
  });
}

interface Props {
  notice?: string;
  onClose?: () => void;
  onSelect: (id: string) => void;
  selected: string | null;
}

/** Visita fotografica: foto originali con punti cliccabili. Vale anche senza 3D. */
export default function PhotoTour({ notice, onClose, onSelect, selected }: Props) {
  const [photo, setPhoto] = useState(() => (selected ? ITEM_META[selected].src : 'p02'));
  const spots = useMemo(() => spotsFor(photo), [photo]);
  const index = PHOTO_IDS.indexOf(photo);
  const step = (d: number) => setPhoto(PHOTO_IDS[(index + d + PHOTO_IDS.length) % PHOTO_IDS.length]);

  useEffect(() => {
    if (!onClose) return;
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !document.querySelector('.sheet')) onClose();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [onClose]);

  return (
    // Senza 3D è la pagina di base: resta sotto la barra di navigazione.
    <section className={onClose ? 'panel tour' : 'panel tour tour-base'} aria-label="La bancarella in fotografia">
      {onClose && (
        <button className="icon-btn panel-close" onClick={onClose} aria-label="Chiudi le fotografie">
          <Icon name="close" />
        </button>
      )}
      <div className="panel-scroll">
        <header className="panel-head">
          <p className="eyebrow">Le fotografie originali</p>
          <h2>{TITLES[photo]}</h2>
          {notice && <p className="notice">{notice}</p>}
          <p>{spots.length ? 'Tocca un punto luminoso per scoprire l’oggetto.' : 'Uno sguardo d’insieme sulla bancarella.'}</p>
        </header>

        <div className="tour-stage">
          <button className="icon-btn" onClick={() => step(-1)} aria-label="Foto precedente">
            <Icon name="prev" />
          </button>
          <figure key={photo} style={{ aspectRatio: `${PHOTO_META[photo].w} / ${PHOTO_META[photo].h}` }} data-tall={PHOTO_META[photo].h > PHOTO_META[photo].w}>
            <img src={photoUrl(photo)} alt={`Fotografia della bancarella: ${TITLES[photo]}`} />
            {spots.map((s) => (
              <button
                key={s.id}
                className="spot"
                style={{ left: `${s.x}%`, top: `${s.y}%` }}
                onClick={() => onSelect(s.id)}
                aria-label={PRODUCT_BY_ID.get(s.id)!.name}
              >
                <span>{PRODUCT_BY_ID.get(s.id)!.name}</span>
              </button>
            ))}
          </figure>
          <button className="icon-btn" onClick={() => step(1)} aria-label="Foto successiva">
            <Icon name="next" />
          </button>
        </div>

        <ul className="filmstrip">
          {PHOTO_IDS.map((id, i) => (
            <li key={id}>
              <button aria-current={id === photo} aria-label={`Foto ${i + 1}: ${TITLES[id]}`} onClick={() => setPhoto(id)}>
                <img src={thumbUrl(id)} alt="" loading="lazy" />
              </button>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
