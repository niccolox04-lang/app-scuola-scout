// Motore a regole per l'esametro latino. Non indovina: usa solo lunghezze CERTE (posizione, dittonghi, macron, elisione)
// e restituisce TUTTE le scansioni compatibili. Se piu' di una, la scansione e' dichiarata non univoca.
export type Syl = { text: string; force: "L" | "S" | null; elided: boolean; wordEnd: boolean };
export type Cand = { pattern: string[]; feet: string; caesura: string };
const V = "aeiouy";
const stripMarks = (c: string) => c.normalize("NFD").replace(/[\u0300-\u036f]/g, "");

export function parseLine(line: string): Syl[] {
  const words = line.toLowerCase().replace(/[^\p{L}\s]/gu, " ").split(/\s+/).filter(Boolean);
  type Tok = { k: "V" | "C"; t: string; n: number; force: "L" | "S" | null; wordEnd: boolean; elided: boolean; mcl?: string };
  const toks: Tok[] = [];
  words.forEach((w, wi) => {
    const chars = [...w.normalize("NFD").replace(/([a-z])([\u0300-\u036f]*)/gu, "$1$2")].reduce<{ b: string; m: string }[]>((acc, c) => {
      if (/[\u0304\u0306]/.test(c)) { if (acc.length) acc[acc.length - 1].m = c; } else if (!/[\u0300-\u036f]/.test(c)) acc.push({ b: c, m: "" });
      return acc;
    }, []);
    const isV = (i: number) => {
      const c = chars[i]?.b; if (!c || !V.includes(c)) return false;
      if (c === "u" && chars[i - 1]?.b === "q") return false;
      if ((c === "i") && V.includes(chars[i + 1]?.b ?? "-") && (i === 0 || V.includes(chars[i - 1]?.b ?? "-"))) return false;
      return true;
    };
    const start = toks.length;
    for (let i = 0; i < chars.length; i++) {
      const c = chars[i].b;
      if (isV(i)) {
        const nx = chars[i + 1]?.b, pair = c + (nx ?? "");
        if (["ae", "au", "oe"].includes(pair) && isV(i + 1)) { toks.push({ k: "V", t: pair, n: 1, force: "L", wordEnd: false, elided: false }); i++; }
        else toks.push({ k: "V", t: c, n: 1, force: chars[i].m === "\u0304" ? "L" : chars[i].m === "\u0306" ? "S" : null, wordEnd: false, elided: false });
      } else if (c === "h") continue;
      else {
        const weight = c === "x" || c === "z" ? 2 : (c === "i" && i > 0 && V.includes(chars[i - 1].b) && V.includes(chars[i + 1]?.b ?? "-")) ? 2 : 1;
        toks.push({ k: "C", t: c === "q" && chars[i + 1]?.b === "u" ? "qu" : c, n: weight, force: null, wordEnd: false, elided: false });
        if (c === "q" && chars[i + 1]?.b === "u") i++;
      }
    }
    const last = [...toks.keys()].slice(start).reverse().find((k) => toks[k].k === "V");
    if (last !== undefined) toks[last].wordEnd = true;
    // elisione: sillaba finale (o vocale + m) davanti a vocale/h+vocale della parola seguente
    const nxt = words[wi + 1]?.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
    if (nxt && last !== undefined) {
      const startsV = V.includes(nxt[0]) || (nxt[0] === "h" && V.includes(nxt[1] ?? ""));
      const after = toks.slice(last + 1), onlyM = after.length === 1 && after[0].t === "m", none = after.length === 0;
      if (startsV && (none || onlyM)) { toks[last].elided = true; if (onlyM) toks.pop(); }
    }
  });
  const syl: Syl[] = []; const live = toks.filter((t) => !(t.k === "V" && t.elided) ).length; void live;
  toks.forEach((t, i) => {
    if (t.k !== "V") return;
    if (t.elided) { syl.push({ text: t.t, force: null, elided: true, wordEnd: true }); return; }
    let j = i + 1; const cl: Tok[] = [];
    while (j < toks.length && !(toks[j].k === "V" && !toks[j].elided)) { if (toks[j].k === "C") cl.push(toks[j]); j++; }
    const cnt = cl.reduce((a, c) => a + c.n, 0);
    const mcl = cl.length === 2 && "bcdgptf".includes(cl[0].t) && "lr".includes(cl[1].t);
    let force = t.force;
    if (cnt >= 2 && !mcl && j < toks.length) force = "L";
    syl.push({ text: t.t, force, elided: false, wordEnd: t.wordEnd });
  });
  return syl;
}

export function scan(line: string): { syl: Syl[]; cands: Cand[]; error?: string } {
  const all = parseLine(line), syl = all.filter((s) => !s.elided), n = syl.length;
  if (n < 12 || n > 17) return { syl: all, cands: [], error: `Trovo ${n} sillabe metriche: un esametro ne ha da 12 a 17. Controlla il testo.` };
  const cands: Cand[] = [];
  for (let m = 0; m < 32; m++) {
    const foot = [0, 1, 2, 3, 4].map((i) => ((m >> i) & 1 ? "S" : "D"));
    const pat: string[] = [], bounds: number[] = [];
    foot.forEach((f) => { pat.push(...(f === "D" ? ["L", "S", "S"] : ["L", "L"])); bounds.push(pat.length); });
    pat.push("L", "X"); if (pat.length !== n) continue;
    if (!pat.every((p, i) => p === "X" || !syl[i].force || syl[i].force === p)) continue;
    const feetStr = foot.join("") + "S";
    const starts = [0, ...bounds]; const third = starts[2], fourth = starts[3];
    let caesura = "non determinata";
    if (syl[third]?.wordEnd) caesura = "tritemimera? (dopo il 1° tempo forte del II piede)";
    if (syl[third + 1] && syl[third].wordEnd) caesura = "pentemimera (dopo la sillaba lunga del III piede)";
    else if (syl[fourth]?.wordEnd) caesura = "eftemimera (dopo la sillaba lunga del IV piede)";
    cands.push({ pattern: pat, feet: feetStr, caesura });
  }
  cands.sort((a, b) => (a.feet[4] === "D" ? 0 : 1) - (b.feet[4] === "D" ? 0 : 1));
  return { syl: all, cands };
}
