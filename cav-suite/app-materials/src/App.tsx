import { useEffect, useState } from "react";
import type { Session } from "@supabase/supabase-js";
import { supabase, scambiaCodiceDalHub, vaiAlHub } from "./lib/supabase";
import { Shell } from "./components/Shell";
import { Tutorial } from "./components/Tutorial";
import Valutazione from "./components/Valutazione";
import Admin from "./pages/Admin";
import { Library } from "./pages/Library";
import { Upload } from "./pages/Upload";
import { MaterialDetail } from "./pages/MaterialDetail";
import { Account } from "./pages/Account";
import { Collections } from "./pages/Collections";
import { Study } from "./pages/Study";

function useHash() {
  const [hash, setHash] = useState(window.location.hash);
  useEffect(() => {
    const f = () => setHash(window.location.hash);
    window.addEventListener("hashchange", f);
    return () => window.removeEventListener("hashchange", f);
  }, []);
  return hash;
}

export default function App() {
  // undefined = in verifica; null = nessuna sessione; Session = accesso attivo
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const hash = useHash();

  useEffect(() => {
    let sub: { unsubscribe: () => void } | undefined;
    (async () => {
      await scambiaCodiceDalHub();
      const { data } = await supabase.auth.getSession();
      setSession(data.session);
      document.documentElement.dataset.ok = '1';
      sub = supabase.auth.onAuthStateChange((_e, s) => setSession(s)).data.subscription;
    })();
    return () => sub?.unsubscribe();
  }, []);

  if (session === undefined) return <div className="center muted" style={{ padding: 40 }}>Verifica accesso…</div>;

  const parts = hash.replace(/^#\/?/, "").split("/");
  const route = parts[0] || "";
  const id = parts[1] || "";

  // Senza accesso si va al sito principale: l'accesso e' gia' fatto li', non va ripetuto qui
  if (!session) { vaiAlHub(); return null; }

  let page;
  switch (route) {
    case "upload": page = <Upload />; break;
    case "material": page = <MaterialDetail id={id} />; break;
    case "account": page = <Account />; break;
    case "admin": page = <Admin />; break;
    case "favorites": page = <Library onlyFavorites />; break;
    case "raccolte": page = <Collections />; break;
    case "studia": page = <Study />; break;
    case "raccolta": page = <Collections id={id} />; break;
    default: page = <Library />;
  }
  const activeTab = route === "admin" ? "account" : route === "material" ? "library" : route === "raccolta" ? "raccolte" : ["upload", "account", "favorites", "raccolte", "studia"].includes(route) ? route : "library";
  return (<>
    <Shell route={activeTab}>{page}</Shell>
    <Tutorial />
    <Valutazione />
  </>);
}
