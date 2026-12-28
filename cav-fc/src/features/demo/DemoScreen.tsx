import { useState } from 'react';
import { ClassPickerModal } from '../auth/ClassPickerModal';
import { formatClass, type ClassSection, type ClassYear } from '../auth/classValidation';

// Modalità DEMO: attiva solo senza variabili Supabase. Nessun dato viene salvato.
export function DemoScreen() {
  const [showPicker, setShowPicker] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);

  return (
    <main className="app-shell">
      <div role="status" className="demo-banner">DEMO · Dati dimostrativi · Nessun dato viene salvato</div>
      <h1 className="app-title">CAV-FC</h1>
      <p className="app-tagline">MORE THAN A TEAM. IT’S OUR SCHOOL.</p>
      {notice && <p role="status">{notice}</p>}
      <button type="button" className="app-demo-btn" onClick={() => setShowPicker(true)}>
        Anteprima popup classe (DEMO)
      </button>
      {showPicker && (
        <ClassPickerModal
          onSave={async (y: ClassYear, s: ClassSection) => {
            setShowPicker(false);
            setNotice(`Anteprima: classe ${formatClass(y, s)}. Nessun dato salvato in modalità DEMO.`);
          }}
        />
      )}
    </main>
  );
}
