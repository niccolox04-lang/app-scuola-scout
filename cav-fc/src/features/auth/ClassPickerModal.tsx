import { useState, type FormEvent } from 'react';
import {
  CLASS_SECTIONS,
  CLASS_YEARS,
  formatClass,
  isClassSection,
  isClassYear,
  type ClassSection,
  type ClassYear,
} from './classValidation';
import './ClassPickerModal.css';

interface Props {
  onSave: (year: ClassYear, section: ClassSection) => Promise<void>;
  busy?: boolean;
  error?: string | null;
}

// Popup obbligatorio (sezione 6.4): nessuna chiusura, nessun campo di testo libero.
export function ClassPickerModal({ onSave, busy = false, error = null }: Props) {
  const [year, setYear] = useState<ClassYear | null>(null);
  const [section, setSection] = useState<ClassSection | null>(null);

  const valid = isClassYear(year) && isClassSection(section);
  const preview = isClassYear(year) && isClassSection(section)
    ? formatClass(year, section)
    : '—';

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy || !isClassYear(year) || !isClassSection(section)) return;
    await onSave(year, section);
  }

  return (
    <div className="cp-backdrop">
      <div
        className="cp-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="cp-title"
        aria-describedby="cp-sub"
      >
        <h2 id="cp-title" className="cp-title">IN CHE CLASSE SEI?</h2>
        <p id="cp-sub" className="cp-sub">
          Completa il tuo profilo per entrare nella community CAV-FC.
        </p>

        <form onSubmit={handleSubmit}>
          <fieldset className="cp-group" disabled={busy}>
            <legend className="cp-legend">Anno</legend>
            <div className="cp-options">
              {CLASS_YEARS.map((y) => (
                <button
                  key={y}
                  type="button"
                  className="cp-option"
                  aria-pressed={year === y}
                  onClick={() => setYear(y)}
                >
                  {y}
                </button>
              ))}
            </div>
          </fieldset>

          <fieldset className="cp-group" disabled={busy}>
            <legend className="cp-legend">Sezione</legend>
            <div className="cp-options">
              {CLASS_SECTIONS.map((s) => (
                <button
                  key={s}
                  type="button"
                  className="cp-option"
                  aria-pressed={section === s}
                  onClick={() => setSection(s)}
                >
                  {s}
                </button>
              ))}
            </div>
          </fieldset>

          <div className="cp-preview" aria-live="polite">
            <span className="cp-preview-label">La tua classe</span>
            <span className="cp-preview-value">{preview}</span>
          </div>

          {error && (
            <p className="cp-error" role="alert">
              {error}
            </p>
          )}

          <button type="submit" className="cp-submit" disabled={!valid || busy}>
            {busy ? 'SALVATAGGIO…' : 'ENTRA NELLA COMMUNITY'}
          </button>
        </form>
      </div>
    </div>
  );
}
