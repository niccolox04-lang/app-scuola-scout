import type { Dispatch, SetStateAction } from "react";
import Path from "./Path";
import { openBot, type State } from "./store";
export default function PathHub(p: { s: State; setS: Dispatch<SetStateAction<State>>; go?: (t: string) => void }) {
  return <div className="space-y-3"><Path s={p.s} setS={p.setS} />
    <button className="rounded-xl w-full p-3 text-left" onClick={() => { openBot(p.setS, "gramm", "Interrogami: fammi una verifica di 8 domande sugli argomenti che sto studiando e sui miei errori recenti (title «Verifica»), con voto finale."); p.go?.("Grammar Lab"); }}>🎓 <b>Fatti interrogare da Gramma</b> — verifica su misura, con voto indicativo</button></div>;
}
