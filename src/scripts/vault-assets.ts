// Browser side of vault assets.
//
// Every file beside a vault post is encrypted at build with that post's data
// key, so nothing is readable until the page is unlocked. A decrypted Blob
// cannot answer range requests, so media is fetched and decrypted in full the
// first time it is actually asked for, rather than all at unlock.
import { decryptAsset, mimeFor } from "./vault";

const SELECTOR = "img[src], video[src], audio[src], source[src]";
const ABSOLUTE = /^(?:[a-z][a-z0-9+.-]*:|\/|#)/i;

const sealed = new WeakMap<HTMLElement, string>();
let key: CryptoKey | null = null;
// Absolute base for this post's assets, e.g. "/vault/retro/fall-2026/".
let base = "/";

async function unseal(el: HTMLElement): Promise<void> {
  const path = sealed.get(el);
  if (!path || !key) return;
  sealed.delete(el);
  // Resolved against an explicit base, never the document URL: a page served
  // as /vault/retro/fall-2026 (no trailing slash) would otherwise turn
  // "images/x.jpg" into /vault/retro/images/x.jpg.
  const url = `${base}${path.replace(/^\.\.?\//, "")}.enc`;
  try {
    const res = await fetch(url);
    if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
    const bytes = await decryptAsset(
      new Uint8Array(await res.arrayBuffer()),
      key,
    );
    el.setAttribute(
      "src",
      URL.createObjectURL(new Blob([bytes], { type: mimeFor(path) })),
    );
    // Media whose (stripped) source already failed is sitting in an error state;
    // setting a new src is enough by spec, but an explicit load() makes the
    // browser re-run resource selection every time.
    if (el.tagName !== "IMG") (el as HTMLMediaElement).load();
  } catch (err) {
    // Never silent: otherwise a stale ciphertext (encrypted under a different
    // key than this page) is indistinguishable from a network failure.
    console.warn(`[vault] could not unseal ${url}:`, err);
    sealed.set(el, path); // stay loadable so a later interaction can retry
  }
}

// True while this element still holds ciphertext instead of a source.
export function isSealed(el: HTMLElement): boolean {
  return sealed.has(el);
}

export async function unsealNow(el: HTMLElement): Promise<void> {
  if (sealed.has(el)) await unseal(el);
}

export function initVaultAssets(
  root: ParentNode,
  dataKey: CryptoKey,
  assetBase: string,
): void {
  key = dataKey;
  base = assetBase;

  for (const el of root.querySelectorAll<HTMLElement>(SELECTOR)) {
    const src = el.getAttribute("src");
    // Absolute paths are public files (icons, fonts) and stay untouched.
    if (!src || ABSOLUTE.test(src)) continue;

    // Drop the plaintext URL first: it does not exist on the server, and
    // leaving it would download the ciphertext a second time for nothing.
    el.removeAttribute("src");
    sealed.set(el, src);

    if (el.tagName === "IMG") {
      void unseal(el); // images have to be there
      continue;
    }

    // Media is heavy: decrypt on the first interaction instead.
    // pointerdown fires before the native controls consume the click, so a tap
    // anywhere on the player (including its play button) starts the load.
    const start = () => {
      if (!sealed.has(el)) return;
      void unseal(el).then(() => (el as HTMLMediaElement).play());
    };
    el.addEventListener("pointerdown", start);
    el.addEventListener("click", start);
  }
}
