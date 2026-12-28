import { describe, expect, it } from "vitest";
import { checkPassword, isEmail } from "../src/auth/passwords";
import { base32Decode, base32Encode, hotp, verifyTotp } from "../src/auth/totp";
import { pbkdf2, randomToken, safeEqual } from "../src/auth/crypto";

const RFC = base32Encode(new TextEncoder().encode("12345678901234567890"));
describe("TOTP (vettori RFC 4226/6238)", () => {
  it("HOTP", async () => { expect(await hotp(RFC, 0)).toBe("755224"); expect(await hotp(RFC, 1)).toBe("287082"); expect(await hotp(RFC, 9)).toBe("520489"); });
  it("TOTP a 59 s (8 cifre RFC → ultime 6 = 287082)", async () => { expect(await verifyTotp(RFC, "287082", 59_000)).toBe(1); });
  it("rifiuta codici errati e riuso", async () => {
    expect(await verifyTotp(RFC, "000000", 59_000)).toBeNull();
    expect(await verifyTotp(RFC, "287082", 59_000, 1)).toBeNull();
    expect(await verifyTotp(RFC, "abc", 59_000)).toBeNull();
  });
  it("base32 va e viene", () => { expect(Array.from(base32Decode(base32Encode(Uint8Array.from([1, 2, 3, 250]))))).toEqual([1, 2, 3, 250]); });
});
describe("password", () => {
  it("rifiuta corte, comuni, legate all'email", () => {
    expect(checkPassword("corta1!").ok).toBe(false);
    expect(checkPassword("liceocavour1").ok).toBe(false);
    expect(checkPassword("mario.rossi-2010-x", { email: "mario.rossi@scuola.it" }).ok).toBe(false);
    expect(checkPassword("aaaaaaaaaaaa").ok).toBe(false);
  });
  it("accetta passphrase lunghe senza regole di composizione", () => {
    const r = checkPassword("cavallo batteria graffetta nuvola"); expect(r.ok).toBe(true); expect(r.score).toBe(4);
  });
  it("email", () => { expect(isEmail("a@b.it")).toBe(true); expect(isEmail("a@b")).toBe(false); expect(isEmail("a b@c.it")).toBe(false); });
});
describe("crypto", () => {
  it("pbkdf2 deterministico con stesso sale, diverso con sale diverso", async () => {
    const s = new Uint8Array(16).fill(7);
    expect(await pbkdf2("x-password", s, 1000)).toBe(await pbkdf2("x-password", s, 1000));
    expect(await pbkdf2("x-password", s, 1000)).not.toBe(await pbkdf2("x-password", new Uint8Array(16).fill(8), 1000));
    expect(safeEqual("a", "a")).toBe(true); expect(safeEqual("a", "b")).toBe(false); expect(randomToken().length).toBeGreaterThan(40);
  });
});
