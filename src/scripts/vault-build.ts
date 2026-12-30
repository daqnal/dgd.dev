// Build-only helpers. Never imported by client scripts, so the master
// password can never be inlined into the bundle.

import { existsSync } from "node:fs";
import { mkdir, readdir, readFile, rmdir, rm, writeFile } from "node:fs/promises";
import { dirname, join, relative } from "node:path";
import { encryptAsset } from "./vault";

export function masterPassword(): string {
  const env = import.meta.env as Record<string, string | undefined>;
  const pw =
    env.VAULT_MASTER_PASSWORD ??
    (typeof process !== "undefined"
      ? process.env.VAULT_MASTER_PASSWORD
      : undefined);
  if (!pw) {
    throw new Error(
      "VAULT_MASTER_PASSWORD is not set. Put it in .env or export it before building.",
    );
  }
  return pw;
}

export function esc(s: string): string {
  return s.replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );
}

// "blog-ideas/index" -> "Blog Ideas"
export function titleFromId(id: string): string {
  const seg = id.split("/").filter((s) => s !== "index").pop() ?? id;
  return seg
    .replace(/[-_]/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase());
}

const MARKDOWN = /\.(?:md|mdx)$/i;

// Where a post keeps its assets: index.md(x) sits beside them, while a lone
// post.md keeps them in a directory named after itself.
export function assetRoot(filePath: string): string | null {
  const base = filePath.split("/").pop() ?? "";
  if (/^index\.(?:md|mdx)$/i.test(base)) return dirname(filePath);
  const dir = filePath.replace(MARKDOWN, "");
  return existsSync(dir) ? dir : null;
}

async function collect(dir: string): Promise<string[]> {
  const found: string[] = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    if (entry.name.startsWith(".")) continue;
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      // A nested post encrypts its own assets under its own key.
      const kids = await readdir(path);
      if (kids.includes("index.md") || kids.includes("index.mdx")) continue;
      found.push(...(await collect(path)));
    } else if (!MARKDOWN.test(entry.name)) {
      found.push(path);
    }
  }
  return found;
}

// Deletes leftover ciphertext under a post's output dir before it is rewritten,
// so removing or renaming an asset cannot leave dead bytes in dist (which would
// also be encrypted under an older key and confusing to debug). Only *.enc is
// touched, and directories holding a nested post are left alone since that post
// seals its own assets.
async function sweep(dir: string): Promise<void> {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) {
      const kids = await readdir(path);
      if (kids.includes("index.md") || kids.includes("index.mdx")) continue;
      await sweep(path);
    } else if (entry.name.endsWith(".enc")) {
      await rm(path);
    }
  }
  // Drop directories that are now empty (rmdir fails harmlessly if not).
  try {
    await rmdir(dir);
  } catch {}
}

// Encrypts a post's sibling assets, mirroring their relative paths with a .enc
// suffix, and returns what it wrote. Markdown is skipped: it already travels
// inside the encrypted payload. A file is also skipped when its
// `<stem>.web<suffix>` sibling exists, since that optimised one is what the post
// references (and shipping both would double the payload for nothing).
export async function encryptPostAssets(
  postDir: string,
  outDir: string,
  key: CryptoKey,
): Promise<string[]> {
  if (existsSync(outDir)) await sweep(outDir);

  const files = await collect(postDir);
  const present = new Set(files);
  const written: string[] = [];

  for (const file of files) {
    const parts = /^(.+)\.([^.]+)$/.exec(file);
    if (parts && present.has(`${parts[1]}.web.${parts[2]}`)) continue;

    const rel = relative(postDir, file);
    const dest = join(outDir, `${rel}.enc`);
    await mkdir(dirname(dest), { recursive: true });
    await writeFile(dest, await encryptAsset(await readFile(file), key));
    written.push(rel);
  }

  return written;
}
