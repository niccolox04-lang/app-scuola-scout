import { useEffect, useMemo, useRef, useState } from 'react';
import { filterCommands, type Command } from './commands';
import './palette.css';

export function CommandPalette({ commands }: { commands: Command[] }) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [index, setIndex] = useState(0);
  const input = useRef<HTMLInputElement>(null);
  const results = useMemo(() => filterCommands(commands, query), [commands, query]);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const t = e.target as HTMLElement | null;
      const typing = !!t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable);
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setOpen((o) => !o); }
      else if (e.key === '/' && !typing) { e.preventDefault(); setOpen(true); }
    }
    function onOpen() { setOpen(true); }
    window.addEventListener('keydown', onKey);
    window.addEventListener('cavfc:palette', onOpen);
    return () => { window.removeEventListener('keydown', onKey); window.removeEventListener('cavfc:palette', onOpen); };
  }, []);

  useEffect(() => {
    if (open) { setQuery(''); setIndex(0); setTimeout(() => input.current?.focus(), 0); }
  }, [open]);
  useEffect(() => setIndex(0), [query]);

  if (!open) return null;
  const run = (c: Command | undefined) => { if (!c) return; setOpen(false); c.run(); };
  let lastGroup = '';

  return (
    <div className="cmdp-backdrop" onMouseDown={(e) => { if (e.target === e.currentTarget) setOpen(false); }}>
      <div className="cmdp" role="dialog" aria-modal="true" aria-label="Cerca e vai a…"
        onKeyDown={(e) => {
          if (e.key === 'Escape') setOpen(false);
          else if (e.key === 'ArrowDown') { e.preventDefault(); setIndex((i) => Math.min(i + 1, results.length - 1)); }
          else if (e.key === 'ArrowUp') { e.preventDefault(); setIndex((i) => Math.max(i - 1, 0)); }
          else if (e.key === 'Enter') { e.preventDefault(); run(results[index]); }
        }}>
        <input ref={input} className="cmdp-input" type="search" placeholder="Cerca una pagina o un’azione…" value={query}
          aria-label="Cerca" aria-controls="cmdp-list" onChange={(e) => setQuery(e.target.value)} />
        <ul id="cmdp-list" className="cmdp-list" role="listbox">
          {results.length === 0 && <li className="cmdp-empty">Nessun risultato per “{query}”.</li>}
          {results.map((c, i) => {
            const head = c.group !== lastGroup ? (lastGroup = c.group) : null;
            return (
              <li key={c.id} role="presentation">
                {head && <span className="cmdp-group">{head}</span>}
                <button type="button" role="option" aria-selected={i === index} className="cmdp-item"
                  onMouseEnter={() => setIndex(i)} onClick={() => run(c)}>
                  <span>{c.label}</span>{c.hint && <small>{c.hint}</small>}
                </button>
              </li>
            );
          })}
        </ul>
        <p className="cmdp-foot"><kbd>↑</kbd><kbd>↓</kbd> scegli · <kbd>Invio</kbd> apri · <kbd>Esc</kbd> chiudi</p>
      </div>
    </div>
  );
}
