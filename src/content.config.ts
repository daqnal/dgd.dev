import { defineCollection, z } from "astro:content";
import { glob } from "astro/loaders";

const postsCollection = defineCollection({
  loader: glob({ pattern: "**/[^_]*.md", base: "./src/posts" }),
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

export const collections = {
  posts: postsCollection,
};
