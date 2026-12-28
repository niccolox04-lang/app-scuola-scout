import assert from "node:assert";
import { scan } from "../src/meter/scan.ts";
const r = scan("Arma virumque cano, Troiae qui primus ab oris");
assert.ok(r.cands.length >= 1, "nessuna scansione");
assert.strictEqual(r.cands[0].pattern.join(""), "LSSLSSLLLLLSSLX", "Aen. I 1: scansione canonica attesa");
assert.ok(scan("Roma").error, "una parola non e' un esametro");
console.log("test metrica: OK");
