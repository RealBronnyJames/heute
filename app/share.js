// Gemeinsam für App und Scriptable-Widget: Verschlüsselung (ChaCha20-Poly1305, RFC 8439) und Ablage im privaten GitHub-Repository.
// Scriptable kennt weder TextEncoder noch btoa noch WebCrypto, deshalb ist hier alles in reinem JavaScript.
const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';
export const b64enc = (b) => {
  let out = '';
  for (let i = 0; i < b.length; i += 3) {
    const n = (b[i] << 16) | ((b[i + 1] ?? 0) << 8) | (b[i + 2] ?? 0);
    out += B64[n >> 18] + B64[(n >> 12) & 63] + (i + 1 < b.length ? B64[(n >> 6) & 63] : '=') + (i + 2 < b.length ? B64[n & 63] : '=');
  }
  return out;
};
export const b64dec = (s) => {
  const clean = s.replace(/[\s=]/g, '');
  const out = new Uint8Array(Math.floor((clean.length * 3) / 4));
  let bits = 0, n = 0, p = 0;
  for (const c of clean) {
    const v = B64.indexOf(c);
    if (v < 0) throw new Error('Kein Base64');
    n = ((n << 6) | v) & 0xffffff;
    bits += 6;
    if (bits >= 8) { bits -= 8; out[p++] = (n >> bits) & 255; }
  }
  return out;
};
export const utf8enc = (s) => Uint8Array.from(unescape(encodeURIComponent(s)), (c) => c.charCodeAt(0));
export const utf8dec = (b) => {
  let s = '';
  for (let i = 0; i < b.length; i++) s += String.fromCharCode(b[i]);
  return decodeURIComponent(escape(s));
};

const word = (b, i) => (b[i] | (b[i + 1] << 8) | (b[i + 2] << 16) | (b[i + 3] << 24)) >>> 0;
const rotl = (x, n) => (x << n) | (x >>> (32 - n));
function chachaBlock(key, counter, nonce) {
  const s = new Uint32Array(16);
  s.set([0x61707865, 0x3320646e, 0x79622d32, 0x6b206574]);
  for (let i = 0; i < 8; i++) s[4 + i] = word(key, i * 4);
  s[12] = counter;
  for (let i = 0; i < 3; i++) s[13 + i] = word(nonce, i * 4);
  const x = Uint32Array.from(s);
  const q = (a, b, c, d) => {
    x[a] += x[b]; x[d] = rotl(x[d] ^ x[a], 16);
    x[c] += x[d]; x[b] = rotl(x[b] ^ x[c], 12);
    x[a] += x[b]; x[d] = rotl(x[d] ^ x[a], 8);
    x[c] += x[d]; x[b] = rotl(x[b] ^ x[c], 7);
  };
  for (let i = 0; i < 10; i++) {
    q(0, 4, 8, 12); q(1, 5, 9, 13); q(2, 6, 10, 14); q(3, 7, 11, 15);
    q(0, 5, 10, 15); q(1, 6, 11, 12); q(2, 7, 8, 13); q(3, 4, 9, 14);
  }
  const out = new Uint8Array(64);
  for (let i = 0; i < 16; i++) {
    const v = x[i] + s[i];
    out[i * 4] = v; out[i * 4 + 1] = v >>> 8; out[i * 4 + 2] = v >>> 16; out[i * 4 + 3] = v >>> 24;
  }
  return out;
}
function chacha(key, nonce, data) {
  const out = new Uint8Array(data.length);
  for (let i = 0; i < data.length; i += 64) {
    const k = chachaBlock(key, 1 + i / 64, nonce);
    for (let j = i; j < Math.min(i + 64, data.length); j++) out[j] = data[j] ^ k[j - i];
  }
  return out;
}
const little = (b) => {
  let n = 0n;
  for (let i = b.length - 1; i >= 0; i--) n = (n << 8n) | BigInt(b[i]);
  return n;
};
function poly1305(key, msg) {
  const r = little(key.slice(0, 16)) & 0x0ffffffc0ffffffc0ffffffc0fffffffn;
  const P = (1n << 130n) - 5n;
  let a = 0n;
  for (let i = 0; i < msg.length; i += 16) {
    const part = msg.slice(i, i + 16);
    a = ((a + little(part) + (1n << BigInt(8 * part.length))) * r) % P;
  }
  a += little(key.slice(16, 32));
  return Uint8Array.from({ length: 16 }, (_, i) => Number((a >> BigInt(8 * i)) & 255n));
}
function tagOf(key, nonce, aad, ct) {
  const up = (n) => Math.ceil(n / 16) * 16;
  const msg = new Uint8Array(up(aad.length) + up(ct.length) + 16);
  msg.set(aad);
  msg.set(ct, up(aad.length));
  const end = msg.length - 16;
  for (let i = 0; i < 4; i++) { msg[end + i] = aad.length >>> (8 * i); msg[end + 8 + i] = ct.length >>> (8 * i); }
  return poly1305(chachaBlock(key, 0, nonce).slice(0, 32), msg);
}
export function seal(key, nonce, name, text) {
  const ct = chacha(key, nonce, utf8enc(text));
  return b64enc([...nonce, ...ct, ...tagOf(key, nonce, utf8enc(name), ct)]);
}
export function unseal(key, name, box) {
  const b = b64dec(box);
  if (b.length < 28) throw new Error('Daten beschädigt');
  const nonce = b.slice(0, 12), ct = b.slice(12, -16), tag = b.slice(-16);
  const want = tagOf(key, nonce, utf8enc(name), ct);
  let diff = 0;
  for (let i = 0; i < 16; i++) diff |= tag[i] ^ want[i];
  if (diff) throw new Error('Schlüssel passt nicht');
  return utf8dec(chacha(key, nonce, ct));
}

export const makeCode = (cfg) => `heute1.${b64enc(utf8enc(JSON.stringify({ repo: cfg.repo, token: cfg.token, key: cfg.key })))}`;
export const REPO = /^[A-Za-z0-9-]{1,39}\/[\w.-]{1,100}$/;
export function readCode(code) {
  const m = /^heute1\.([A-Za-z0-9+/=]+)$/.exec(String(code ?? '').trim());
  if (!m) throw new Error('Kein Kopplungscode');
  const { repo, token, key } = JSON.parse(utf8dec(b64dec(m[1])));
  if (!REPO.test(repo) || !/^\w{10,300}$/.test(token) || b64dec(key).length !== 32) throw new Error('Kein Kopplungscode');
  return { repo, token, key };
}

/** http(method, url, headers, body) liefert { status, json }. Jede Datei hat genau einen Schreiber: "app" die App, "haken" das Widget. */
export function remote(cfg, http, nonce) {
  const key = b64dec(cfg.key);
  const url = (name) => `https://api.github.com/repos/${cfg.repo}/contents/${name}.txt`;
  const headers = { Authorization: `Bearer ${cfg.token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
  const check = (r) => {
    if (r.status >= 200 && r.status < 300) return r.json;
    const e = new Error(`GitHub ${r.status}`);
    e.status = r.status;
    throw e;
  };
  const get = async (name) => {
    // Der Zeitstempel umgeht zwischengespeicherte Antworten.
    const r = await http('GET', `${url(name)}?t=${Date.now()}`, headers);
    return r.status === 404 ? null : check(r);
  };
  const box = (file) => utf8dec(b64dec(file.content));
  return {
    async read(name) {
      const f = await get(name);
      return f && { sha: f.sha, box: box(f), data: JSON.parse(unseal(key, name, box(f))) };
    },
    async write(name, data, sha) {
      const content = b64enc(utf8enc(seal(key, nonce(), name, JSON.stringify(data))));
      const put = (s) => http('PUT', url(name), { ...headers, 'Content-Type': 'application/json' }, JSON.stringify({ message: 'Abgleich', content, ...(s ? { sha: s } : {}) }));
      let r = await put(sha);
      if (r.status === 409 || r.status === 422) r = await put((await get(name))?.sha);
      return check(r).content.sha;
    },
  };
}
