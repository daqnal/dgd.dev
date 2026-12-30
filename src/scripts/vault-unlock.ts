// Browser side of the vault: reads the encrypted payload, drives the unlock
// form, and injects the decrypted HTML into the target element.
import {
  b64,
  decryptBytes,
  deriveKey,
  exportRaw,
  importRaw,
  unb64,
  type VaultPayload,
  type Wrap,
} from "./vault";
import { initVaultAssets } from "./vault-assets";

const SESSION_MASTER = "vault:masterKey";
const keyFor = (slug: string) => `vault:key:${slug}`;

// Returns the unwrapped data key K, or null if this key doesn't fit the wrap.
async function tryUnwrap(wrap: Wrap | null, key: CryptoKey): Promise<Uint8Array | null> {
  if (!wrap) return null;
  try {
    return await decryptBytes(wrap.ct, wrap.iv, key);
  } catch {
    return null;
  }
}

async function render(
  payload: VaultPayload,
  dataKeyBytes: Uint8Array,
  target: Element,
): Promise<boolean> {
  try {
    const key = await importRaw(dataKeyBytes);
    const html = new TextDecoder().decode(
      await decryptBytes(payload.ct, payload.iv, key),
    );
    target.innerHTML = html;
    // Assets were sealed with this same key at build time. They are fetched
    // from an explicit base because relative resolution depends on the page URL
    // having a trailing slash, which /vault/a/b does not.
    initVaultAssets(target, key, `${import.meta.env.BASE_URL}vault/${payload.slug}/`);
    return true;
  } catch {
    return false;
  }
}

export function initVaultGate(): void {
  const payloadEl = document.getElementById("vault-payload");
  const gate = document.getElementById("vault-gate");
  const form = document.getElementById("vault-form") as HTMLFormElement | null;
  const input = document.getElementById("vault-password") as HTMLInputElement | null;
  const errorEl = document.getElementById("vault-error");
  const statusEl = document.getElementById("vault-status");
  if (!payloadEl || !gate || !form || !input) return;

  const { payload, target } = JSON.parse(payloadEl.textContent || "{}") as {
    payload: VaultPayload;
    target: string;
  };
  const targetEl = document.querySelector(target);
  if (!targetEl) return;

  const setStatus = (msg: string) => {
    if (statusEl) statusEl.textContent = msg;
  };
  const setError = (msg: string) => {
    if (errorEl) errorEl.textContent = msg;
  };

  async function attempt(password: string): Promise<boolean> {
    // Master first: success also caches the master key for other posts.
    const masterKey = await deriveKey(
      password,
      unb64(payload.master.salt),
      payload.master.iter,
    );
    const kFromMaster = await tryUnwrap(payload.master, masterKey);
    if (kFromMaster && (await render(payload, kFromMaster, targetEl!))) {
      sessionStorage.setItem(SESSION_MASTER, b64(await exportRaw(masterKey)));
      return true;
    }

    if (payload.post) {
      const postKey = await deriveKey(
        password,
        unb64(payload.post.salt),
        payload.post.iter,
      );
      const kFromPost = await tryUnwrap(payload.post, postKey);
      if (kFromPost && (await render(payload, kFromPost, targetEl!))) {
        sessionStorage.setItem(keyFor(payload.slug), b64(kFromPost));
        return true;
      }
    }
    return false;
  }

  async function autoUnlock(): Promise<boolean> {
    const cachedMaster = sessionStorage.getItem(SESSION_MASTER);
    if (cachedMaster) {
      const masterKey = await importRaw(unb64(cachedMaster));
      const k = await tryUnwrap(payload.master, masterKey);
      if (k && (await render(payload, k, targetEl!))) return true;
      sessionStorage.removeItem(SESSION_MASTER);
    }

    const cachedPost = sessionStorage.getItem(keyFor(payload.slug));
    if (cachedPost) {
      if (await render(payload, unb64(cachedPost), targetEl!)) return true;
      sessionStorage.removeItem(keyFor(payload.slug));
    }
    return false;
  }

  form.addEventListener("submit", async (e) => {
    e.preventDefault();
    setError("");
    setStatus("Decrypting…");
    const ok = await attempt(input.value);
    setStatus("");
    if (!ok) {
      setError("Wrong password.");
      input.select();
      return;
    }
    gate.hidden = true;
  });

  (async () => {
    if (await autoUnlock()) {
      gate.hidden = true;
      return;
    }
    input.focus();
  })();
}
