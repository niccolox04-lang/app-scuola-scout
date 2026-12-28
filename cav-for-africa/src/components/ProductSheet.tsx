import { useEffect, useRef, useState } from 'react';
import { CATEGORIES, PRODUCT_BY_ID, PRODUCTS } from '../data/products';
import { cardUrl, ITEM_META, photoUrl } from '../lib/assets';
import { Heart, Icon } from './Icons';

interface Props {
  id: string;
  saved: boolean;
  onSave: () => void;
  onClose: () => void;
  onSelect: (id: string) => void;
}

export default function ProductSheet({ id, saved, onSave, onClose, onSelect }: Props) {
  const product = PRODUCT_BY_ID.get(id)!;
  const [full, setFull] = useState(false);
  const closeRef = useRef<HTMLButtonElement>(null);

  const siblings = PRODUCTS.filter((p) => p.zone === product.zone);
  const index = siblings.findIndex((p) => p.id === id);
  const step = (d: number) => onSelect(siblings[(index + d + siblings.length) % siblings.length].id);

  useEffect(() => {
    setFull(false);
  }, [id]);

  useEffect(() => {
    closeRef.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight') step(1);
      if (e.key === 'ArrowLeft') step(-1);
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });

  return (
    <aside className="sheet" role="dialog" aria-modal="false" aria-labelledby="sheet-title">
      <button ref={closeRef} className="icon-btn sheet-close" onClick={onClose} aria-label="Chiudi la scheda">
        <Icon name="close" />
      </button>

      <div className="sheet-scroll" key={id}>
        <figure className="sheet-photo" data-full={full}>
          <img
            src={full ? photoUrl(ITEM_META[id].src) : cardUrl(id)}
            alt={full ? `Fotografia originale in cui compare: ${product.name}` : product.name}
          />
          <button className="chip" onClick={() => setFull(!full)}>
            {full ? 'Mostra il dettaglio' : 'Mostra la foto intera'}
          </button>
        </figure>

        <div className="sheet-body">
          <ul className="tags">
            {product.categories.map((c) => (
              <li key={c}>{CATEGORIES.find((x) => x.id === c)!.label}</li>
            ))}
          </ul>
          <h2 id="sheet-title">{product.name}</h2>
          <p>{product.description}</p>

          {(product.price || product.provenance) && (
            <dl>
              {product.price && (
                <>
                  <dt>Prezzo</dt>
                  <dd>{product.price}</dd>
                </>
              )}
              {product.provenance && (
                <>
                  <dt>Provenienza</dt>
                  <dd>{product.provenance}</dd>
                </>
              )}
            </dl>
          )}

          <p className="invite">Ti interessa questo articolo? Vieni a scoprirlo alla bancarella del Cavour.</p>
        </div>
      </div>

      <footer className="sheet-foot">
        <button className="icon-btn" onClick={() => step(-1)} aria-label="Oggetto precedente">
          <Icon name="prev" />
        </button>
        <button className="btn btn-save" aria-pressed={saved} onClick={onSave}>
          <Heart filled={saved} />
          {saved ? 'Nella raccolta' : 'Salva'}
        </button>
        <button className="icon-btn" onClick={() => step(1)} aria-label="Oggetto successivo">
          <Icon name="next" />
        </button>
      </footer>
    </aside>
  );
}
