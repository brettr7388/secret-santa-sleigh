// Pure logic: the draw, the per-person sealing, and the link format. Runs in browsers and Node.
export const MIN_PEOPLE = 3;
export const MAX_PEOPLE = 30;
export const MAX_NAME = 24;
export const MAX_WISH = 120;
const ALPHABET = "23456789ABCDEFGHJKLMNPQRSTUVWXYZ"; // 32 symbols, 5 bits each
const PBKDF2_ROUNDS = 100000;

const rnd = (n) => {
  // uniform integer in [0, n) by rejection sampling
  const limit = Math.floor(0x100000000 / n) * n;
  const buf = new Uint32Array(1);
  for (;;) {
    crypto.getRandomValues(buf);
    if (buf[0] < limit) return buf[0] % n;
  }
};

/** Uniformly random permutation p of 0..n-1 with p[i] !== i for all i (giver i buys for p[i]). */
export function derange(n, rand = rnd) {
  if (!Number.isInteger(n) || n < 2) throw new Error("need at least 2 people");
  for (;;) {
    const p = Array.from({ length: n }, (_, i) => i);
    for (let i = n - 1; i > 0; i--) {
      const j = rand(i + 1);
      [p[i], p[j]] = [p[j], p[i]];
    }
    if (p.every((to, i) => to !== i)) return p;
  }
}

export function cleanPeople(people) {
  const out = people
    .map((p) => ({ name: (p.name || "").trim().replace(/\s+/g, " "), wish: (p.wish || "").trim() }))
    .filter((p) => p.name || p.wish);
  if (out.some((p) => !p.name)) throw new Error("every row needs a name");
  if (out.length < MIN_PEOPLE) throw new Error("add at least " + MIN_PEOPLE + " people");
  if (out.length > MAX_PEOPLE) throw new Error("max " + MAX_PEOPLE + " people");
  const seen = new Set();
  for (const p of out) {
    if (p.name.length > MAX_NAME) throw new Error('"' + p.name + '" is too long (max ' + MAX_NAME + ")");
    if (p.wish.length > MAX_WISH) throw new Error("wishlist for " + p.name + " is too long (max " + MAX_WISH + ")");
    const k = p.name.toLowerCase();
    if (seen.has(k)) throw new Error('two people are called "' + p.name + '"');
    seen.add(k);
  }
  return out;
}

const b64 = {
  enc(bytes) {
    let s = "";
    for (const b of bytes) s += String.fromCharCode(b);
    return btoa(s).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
  },
  dec(str) {
    const s = atob(str.replace(/-/g, "+").replace(/_/g, "/"));
    return Uint8Array.from(s, (c) => c.charCodeAt(0));
  },
};

export function newCode() {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  const c = Array.from(bytes, (b) => ALPHABET[b & 31]).join("");
  return c.slice(0, 4) + "-" + c.slice(4);
}
export const normalizeCode = (s) => (s || "").toUpperCase().replace(/[^A-Z0-9]/g, "");

async function keyFor(code, salt) {
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(normalizeCode(code)), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations: PBKDF2_ROUNDS, hash: "SHA-256" },
    base,
    { name: "AES-GCM", length: 256 },
    false,
    ["encrypt", "decrypt"],
  );
}

/**
 * Runs the draw and seals each person's assignment with their own code.
 * payload = what goes in the shared link (names + ciphertexts only, no matches in the clear).
 * codes   = one secret code per person, in the same order.
 */
export async function makeGroup({ title, budget, people }, rand) {
  const ppl = cleanPeople(people);
  const to = derange(ppl.length, rand);
  const codes = ppl.map(newCode);
  const sealed = await Promise.all(
    ppl.map(async (p, i) => {
      const salt = crypto.getRandomValues(new Uint8Array(16));
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const msg = JSON.stringify({ to: ppl[to[i]].name, wish: ppl[to[i]].wish });
      const ct = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await keyFor(codes[i], salt), new TextEncoder().encode(msg));
      return { n: p.name, s: b64.enc(salt), i: b64.enc(iv), c: b64.enc(new Uint8Array(ct)) };
    }),
  );
  return { payload: { v: 1, t: (title || "").trim().slice(0, 40), b: (budget || "").trim().slice(0, 20), p: sealed }, codes };
}

export async function openMatch(payload, index, code) {
  const p = payload.p[index];
  try {
    const pt = await crypto.subtle.decrypt({ name: "AES-GCM", iv: b64.dec(p.i) }, await keyFor(code, b64.dec(p.s)), b64.dec(p.c));
    const m = JSON.parse(new TextDecoder().decode(pt));
    return { to: String(m.to), wish: String(m.wish || "") };
  } catch {
    throw new Error("wrong code");
  }
}

export const encodeGroup = (payload) => b64.enc(new TextEncoder().encode(JSON.stringify(payload)));

export function decodeGroup(str) {
  let o;
  try {
    o = JSON.parse(new TextDecoder().decode(b64.dec(str)));
  } catch {
    throw new Error("this link is broken");
  }
  const ok = o && o.v === 1 && Array.isArray(o.p) && o.p.length >= MIN_PEOPLE && o.p.every((x) => x && ["n", "s", "i", "c"].every((k) => typeof x[k] === "string"));
  if (!ok) throw new Error("this link is broken");
  return { v: 1, t: String(o.t || ""), b: String(o.b || ""), p: o.p };
}
