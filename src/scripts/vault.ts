// Isomorphic vault crypto: runs at build (Node) and in the browser.
// AES-GCM for content, PBKDF2 for password-derived wrapping keys.
// A random per-post data key K encrypts the content AND every asset beside the
// post, so one key seals the whole post; K is then wrapped once under the
// master key and (optionally) once under a per-post key.

export const KDF_ITERATIONS = 600_000;

export type Wrap = {
  salt: string; // b64, PBKDF2 salt
  iv: string; // b64
  ct: string; // b64, encrypted K
  iter: number;
};

export type VaultPayload = {
  v: 1;
  slug: string;
  ct: string; // b64, encrypted content
  iv: string; // b64
  master: Wrap; // K wrapped under master password
  post: Wrap | null; // K wrapped under per-post password, if set
};

const enc = new TextEncoder();

// Fixed, non-secret salt for the master wrap. Constant across every page so
// the same password always derives the same master key, which lets the
// session cache one key and unlock any post without re-prompting.
// Per-post wraps still get a fresh random salt.
const MASTER_SALT = enc.encode("dgd.dev/vault/master-salt");


export function b64(bytes: Uint8Array): string {
  let s = "";
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

export function unb64(s: string): Uint8Array {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function randomBytes(n: number): Uint8Array {
  return crypto.getRandomValues(new Uint8Array(n));
}

// Derive an extractable AES-GCM key so the master key can be cached in
// sessionStorage and reused to unwrap other posts without re-prompting.
export async function deriveKey(
  password: string,
  salt: Uint8Array,
  iterations = KDF_ITERATIONS,
): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey(
    "raw",
    enc.encode(password),
    "PBKDF2",
    false,
    ["deriveKey"],
  );
  return crypto.subtle.deriveKey(
    { name: "PBKDF2", salt, iterations, hash: "SHA-256" },
    base,
    { name: "AES-GCM", length: 256 },
    true,
    ["encrypt", "decrypt"],
  );
}

export async function exportRaw(key: CryptoKey): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.exportKey("raw", key));
}

export async function importRaw(bytes: Uint8Array): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", bytes, { name: "AES-GCM" }, true, [
    "encrypt",
    "decrypt",
  ]);
}

export async function encryptBytes(
  bytes: Uint8Array,
  key: CryptoKey,
): Promise<{ iv: string; ct: string }> {
  const iv = randomBytes(12);
  const ct = new Uint8Array(
    await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, bytes),
  );
  return { iv: b64(iv), ct: b64(ct) };
}

export async function decryptBytes(
  ct: string,
  iv: string,
  key: CryptoKey,
): Promise<Uint8Array> {
  const pt = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: unb64(iv) },
    key,
    unb64(ct),
  );
  return new Uint8Array(pt);
}

async function wrapKeyBytes(
  raw: Uint8Array,
  password: string,
  salt: Uint8Array = randomBytes(16),
): Promise<Wrap> {
  const key = await deriveKey(password, salt);
  const { iv, ct } = await encryptBytes(raw, key);
  return { salt: b64(salt), iv, ct, iter: KDF_ITERATIONS };
}

// Build-time only. Returns the payload embedded in the page together with the
// per-post key, which the caller reuses to encrypt that post's assets.
export async function buildPayload(
  slug: string,
  html: string,
  opts: { master: string; post?: string },
): Promise<{ payload: VaultPayload; key: CryptoKey }> {
  const key = await crypto.subtle.generateKey(
    { name: "AES-GCM", length: 256 },
    true,
    ["encrypt", "decrypt"],
  );
  const { iv, ct } = await encryptBytes(enc.encode(html), key);
  const raw = await exportRaw(key);

  return {
    key,
    payload: {
      v: 1,
      slug,
      ct,
      iv,
      master: await wrapKeyBytes(raw, opts.master, MASTER_SALT),
      post: opts.post ? await wrapKeyBytes(raw, opts.post) : null,
    },
  };
}

// Byte blobs are big, so assets skip the base64 the JSON payload uses (which
// would inflate a clip by a third): iv(12) || ciphertext+tag, as raw bytes.
export async function encryptAsset(
  bytes: Uint8Array,
  key: CryptoKey,
): Promise<Uint8Array> {
  const iv = randomBytes(12);
  const ct = new Uint8Array(
    await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, bytes),
  );
  const out = new Uint8Array(iv.length + ct.length);
  out.set(iv);
  out.set(ct, iv.length);
  return out;
}

export async function decryptAsset(
  buf: Uint8Array,
  key: CryptoKey,
): Promise<Uint8Array> {
  const pt = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: buf.subarray(0, 12) },
    key,
    buf.subarray(12),
  );
  return new Uint8Array(pt);
}

// Extension -> MIME type for the Blob handed to img/video/audio.
const MIME: Record<string, string> = {
  jpg: "image/jpeg",
  jpeg: "image/jpeg",
  png: "image/png",
  webp: "image/webp",
  gif: "image/gif",
  avif: "image/avif",
  mp4: "video/mp4",
  webm: "video/webm",
  mov: "video/quicktime",
  mp3: "audio/mpeg",
  m4a: "audio/mp4",
  ogg: "audio/ogg",
  wav: "audio/wav",
};

export function mimeFor(path: string): string {
  const ext = path.split(".").pop()?.toLowerCase() ?? "";
  return MIME[ext] ?? "application/octet-stream";
}
