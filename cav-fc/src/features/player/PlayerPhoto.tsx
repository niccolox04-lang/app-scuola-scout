import { useEffect, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { signedPhotoUrl } from '../../services/photoService';
import '../team/teamops.css';

// Mostra la fotografia solo se esiste un URL valido; altrimenti non occupa spazio.
export function PlayerPhoto({ client, path, alt }: { client: SupabaseClient; path: string | null; alt: string }) {
  const [url, setUrl] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setUrl(null);
    if (!path) return;
    signedPhotoUrl(client, path).then((u) => { if (active) setUrl(u); }).catch(() => { if (active) setUrl(null); });
    return () => { active = false; };
  }, [client, path]);

  if (!url) return null;
  return <img className="ph-img" src={url} alt={alt} width={96} height={96} loading="lazy" />;
}
