import { ROLE_LABEL } from '../team/roles';
import { FOOT_LABEL } from './playerProfileForm';
import './player.css';

export interface CardData {
  name: string;
  number: number | null;
  role: string | null;
  secondaryRole: string | null;
  heightCm: number | null;
  preferredFoot: string | null;
  traits: string | null;
  bio: string | null;
}

// Foto non mostrata: l'upload non è ancora configurato. Compare l'iniziale.
export function PlayerCard({ data, detailed }: { data: CardData; detailed: boolean }) {
  const initial = data.name.trim().charAt(0).toUpperCase() || '?';
  return (
    <article className="pc-card">
      <div className="pc-avatar" aria-hidden="true">{initial}</div>
      <div className="pc-body">
        <div className="pc-head">
          <span className="pc-number">{data.number ?? '—'}</span>
          <div className="pc-names">
            <h3 className="pc-name">{data.name}</h3>
            {data.role && <span className="pc-role">{ROLE_LABEL[data.role] ?? data.role}</span>}
          </div>
        </div>
        {detailed && (
          <dl className="pc-facts">
            {data.secondaryRole && (<><dt>Ruolo secondario</dt><dd>{ROLE_LABEL[data.secondaryRole] ?? data.secondaryRole}</dd></>)}
            {data.heightCm && (<><dt>Altezza</dt><dd>{data.heightCm} cm</dd></>)}
            {data.preferredFoot && (<><dt>Piede</dt><dd>{FOOT_LABEL[data.preferredFoot] ?? data.preferredFoot}</dd></>)}
            {data.traits && (<><dt>Caratteristiche</dt><dd>{data.traits}</dd></>)}
          </dl>
        )}
        {detailed && data.bio && <p className="pc-bio">{data.bio}</p>}
      </div>
    </article>
  );
}
