import { useEffect, useState, type ReactNode } from 'react';
import { CATEGORIES, PRODUCT_BY_ID, PRODUCTS, type Category, type Product } from '../data/products';
import { cardUrl } from '../lib/assets';
import { Heart, Icon } from './Icons';

interface ListProps {
  saved: string[];
  onSave: (id: string) => void;
  onSelect: (id: string) => void;
}

function Shell({ label, onClose, children }: { label: string; onClose: () => void; children: ReactNode }) {
  useEffect(() => {
    const key = (e: KeyboardEvent) => {
      // Se è aperta una scheda, Esc chiude prima quella.
      if (e.key === 'Escape' && !document.querySelector('.sheet')) onClose();
    };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  }, [onClose]);

  return (
    <section className="panel" role="dialog" aria-label={label}>
      <button className="icon-btn panel-close" onClick={onClose} aria-label="Chiudi">
        <Icon name="close" />
      </button>
      <div className="panel-scroll">{children}</div>
    </section>
  );
}

function Grid({ items, saved, onSave, onSelect }: ListProps & { items: Product[] }) {
  return (
    <ul className="grid">
      {items.map((p, i) => (
        <li key={p.id} style={{ animationDelay: `${Math.min(i, 12) * 35}ms` }}>
          <button className="card" onClick={() => onSelect(p.id)}>
            <img src={cardUrl(p.id)} alt="" loading="lazy" />
            <span>{p.name}</span>
          </button>
          <button
            className="card-heart"
            aria-pressed={saved.includes(p.id)}
            aria-label={`${saved.includes(p.id) ? 'Togli dalla raccolta' : 'Aggiungi alla raccolta'}: ${p.name}`}
            onClick={() => onSave(p.id)}
          >
            <Heart filled={saved.includes(p.id)} />
          </button>
        </li>
      ))}
    </ul>
  );
}

export function GiftFinder({ onClose, ...list }: ListProps & { onClose: () => void }) {
  const [category, setCategory] = useState<Category | null>(null);
  const items = category ? PRODUCTS.filter((p) => p.categories.includes(category)) : PRODUCTS;
  const current = CATEGORIES.find((c) => c.id === category);

  return (
    <Shell label="Trova un regalo speciale" onClose={onClose}>
      <header className="panel-head">
        <p className="eyebrow">Idee per chi ami</p>
        <h2>Trova un regalo speciale</h2>
        <p>{current ? current.hint : 'Scegli un percorso oppure sfoglia tutta la bancarella.'}</p>
      </header>
      <div className="filters" role="group" aria-label="Categorie">
        <button aria-pressed={!category} onClick={() => setCategory(null)}>
          Tutto
        </button>
        {CATEGORIES.map((c) => (
          <button key={c.id} aria-pressed={category === c.id} onClick={() => setCategory(c.id)}>
            {c.label}
          </button>
        ))}
      </div>
      <Grid key={category ?? 'all'} items={items} {...list} />
    </Shell>
  );
}

export function Collection({ onClose, onBrowse, ...list }: ListProps & { onClose: () => void; onBrowse: () => void }) {
  const items = list.saved.map((id) => PRODUCT_BY_ID.get(id)!);
  return (
    <Shell label="La mia raccolta" onClose={onClose}>
      <header className="panel-head">
        <p className="eyebrow">Per questa visita</p>
        <h2>La mia raccolta</h2>
        <p>
          {items.length
            ? 'Mostrala alla bancarella del Cavour per ritrovare quello che ti è piaciuto. Resta salvata finché tieni aperta questa scheda.'
            : 'Non hai ancora salvato nulla. Tocca il cuore su un oggetto per ritrovarlo qui.'}
        </p>
      </header>
      {items.length ? (
        <Grid items={items} {...list} />
      ) : (
        <button className="btn" onClick={onBrowse}>
          Sfoglia le idee regalo
        </button>
      )}
    </Shell>
  );
}
