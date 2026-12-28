// Le azioni della Home: ogni area ha colore, icona e una riga che dice a cosa serve.
export interface HomeAction {
  key: string;
  title: string;
  desc: string;
  tone: 'gold' | 'red' | 'blue' | 'green' | 'violet' | 'slate';
  icon: string;
  onClick: () => void;
  hero?: boolean;
}

export const ACTION_ICONS = {
  checkin: 'M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h2v2h-2zM18 18h2v2h-2zM18 14h2M14 20h2',
  player: 'M8 4 3 7l2 4 2-1v10h10V10l2 1 2-4-5-3a4 3 0 0 1-8 0z',
  captain: 'M12 3 4 6v6c0 5 3.500 8 8 9 4.500-1 8-4 8-9V6zM15 9.500a4 4 0 1 0 0 5',
  staff: 'M9 4h6v3H9zM9 5.500H5V21h14V5.500h-4M8 12h8M8 16h5',
  roles: 'M12 3l2.600 5.600 6 .700-4.500 4.100 1.200 6-5.300-3-5.300 3 1.200-6L3.400 9.300l6-.700z',
  admin: 'M6 11V8a6 6 0 0 1 12 0v3M5 11h14v10H5zM12 15v3',
  account: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c0-4 3.500-6 8-6s8 2 8 6',
  help: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM9.500 9.500a2.500 2.500 0 1 1 3.500 2.300c-.700.400-1 .900-1 1.700M12 16.500v.500',
} as const;

export function HomeActions({ label, title, actions }: { label: string; title?: string; actions: HomeAction[] }) {
  if (actions.length === 0) return null;
  const plain = actions.filter((a) => !a.hero);
  return (
    <div className="db-tilegroup">
      {title && <h2 className="db-section-title">{title}</h2>}
      <nav className="db-actions" aria-label={label}>
        {actions.map((a) => {
          // l'ultima tessera di una fila dispari occupa tutta la riga
          const wide = !a.hero && plain.length % 2 === 1 && plain[plain.length - 1] === a;
          return (
            <button key={a.key} type="button" onClick={a.onClick}
              className={`db-action tone-${a.tone}${a.hero ? ' is-hero' : ''}${wide ? ' is-wide' : ''}`}>
              <span className="db-action-icon">
                <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9"
                  strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d={a.icon} /></svg>
              </span>
              <span className="db-action-title">{a.title}</span>
              <span className="db-action-desc">{a.desc}</span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
