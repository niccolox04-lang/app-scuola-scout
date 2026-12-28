import { Brand } from './Brand';
import './shell.css';

export type NavKey = 'home' | 'matches' | 'fantasy' | 'ranking' | 'club';

const ITEMS: Array<{ key: NavKey; label: string; icon: string }> = [
  { key: 'home', label: 'Home', icon: 'M3 11 12 3l9 8M5 10v10h5v-6h4v6h5V10' },
  { key: 'matches', label: 'Partite', icon: 'M4 5h16v15H4zM4 10h16M8 3v4M16 3v4' },
  { key: 'fantasy', label: 'Fanta', icon: 'M12 3l2.6 5.6 6.1.7-4.5 4.2 1.2 6L12 16.5 6.6 19.5l1.2-6L3.3 9.3l6.1-.7z' },
  { key: 'ranking', label: 'Classifica', icon: 'M7 4h10v5a5 5 0 0 1-10 0zM7 6H4c0 3 1 4 3 4M17 6h3c0 3-1 4-3 4M12 14v4M8 20h8' },
  { key: 'club', label: 'Club', icon: 'M4 5h16v11H10l-5 4v-4H4zM8 9h8M8 12h5' },
];

export function NavBar({ active, onChange }: { active: NavKey; onChange: (k: NavKey) => void }) {
  return (
    <nav className="nb-bar" aria-label="Navigazione principale">
      <div className="nb-brand"><Brand size={34} /></div>
      {ITEMS.map((it) => (
        <button
          key={it.key}
          type="button"
          className="nb-item"
          aria-current={active === it.key ? 'page' : undefined}
          onClick={() => onChange(it.key)}
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8"
            strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={it.icon} /></svg>
          <span>{it.label}</span>
        </button>
      ))}
    </nav>
  );
}
