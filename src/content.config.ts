import { defineCollection, z } from "astro:content";
import { glob } from "astro/loaders";

const postsCollection = defineCollection({
  loader: glob({ pattern: "**/[^_]*.{md,mdx}", base: "./src/content/posts" }),
  schema: z.object({
    title: z.string(),
    pubDate: z.coerce.date().optional(),
    desc: z.string().optional(),
    tags: z.array(z.string()),
    draft: z.boolean(),
    index: z.boolean().optional().default(true),
    showHeader: z.boolean().optional().default(true),
  }),
});

const vaultCollection = defineCollection({
  loader: glob({ pattern: "**/[^_]*.{md,mdx}", base: "./src/content/vault" }),
  schema: z.object({
    title: z.string().optional(),
    pubDate: z.coerce.date().optional(),
    desc: z.string().optional(),
    tags: z.array(z.string()).optional().default([]),
    index: z.boolean().optional().default(true),
    showHeader: z.boolean().optional().default(true),
    // Per-post unlock password. Never shipped: used only at build time to
    // wrap the content key. Omit to require the master password alone.
    password: z.string().optional(),
  }),
});

export const collections = {
  posts: postsCollection,
  vault: vaultCollection,
};
