// Build-only helpers. Never imported by client scripts, so the master
// password can never be inlined into the bundle.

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
