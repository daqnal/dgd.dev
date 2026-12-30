#!/usr/bin/env node
// Fetch a song's cover art and preview clip by provider id.
//   node scripts/fetch-song.mjs <id> <provider> <outputDir>   provider: itunes | deezer
// Writes <outputDir>/<song-slug>/{cover.jpg,preview.mp3}.

import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

const UA =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120 Safari/537.36";

async function request(url) {
  const res = await fetch(url, {
    headers: { "user-agent": UA },
    signal: AbortSignal.timeout(30000), // Apple's preview CDN is occasionally slow
  });
  if (!res.ok) throw new Error(`${url} -> ${res.status} ${res.statusText}`);
  return res;
}

const getJson = async (url) => (await request(url)).json();

const download = async (url, dest) =>
  writeFile(dest, Buffer.from(await (await request(url)).arrayBuffer()));

// "Such Clever Follies" -> "such-clever-follies"; "Don't Stop" -> "dont-stop"
function slug(value) {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/['’]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

const providers = {
  async itunes(id) {
    const track = (await getJson(`https://itunes.apple.com/lookup?id=${id}`)).results?.[0];
    if (!track?.previewUrl) throw new Error(`no iTunes track with id ${id}`);
    return {
      title: track.trackName,
      artist: track.artistName,
      cover: track.artworkUrl100, // 100px, small enough for the embed card
      preview: track.previewUrl, // AAC/m4a, named preview.mp3 for the component
    };
  },
  async deezer(id) {
    const track = await getJson(`https://api.deezer.com/track/${id}`);
    if (!track?.preview) throw new Error(`no Deezer track with id ${id}`);
    return {
      title: track.title,
      artist: track.artist?.name,
      cover: track.album?.cover_medium ?? track.album?.cover_big,
      preview: track.preview,
    };
  },
};

const [id, provider, outputDir] = process.argv.slice(2);
const lookup = providers[provider?.toLowerCase()];
if (!id || !lookup || !outputDir) {
  console.error(
    "usage: node scripts/fetch-song.mjs <id> <provider> <outputDir>   (provider: itunes | deezer)",
  );
  process.exit(2);
}

try {
  const { title, artist, cover, preview } = await lookup(id);
  const dir = join(outputDir, slug(title) || String(id));
  await mkdir(dir, { recursive: true });
  await download(cover, join(dir, "cover.jpg"));
  await download(preview, join(dir, "preview.mp3"));
  console.log(`${provider}: "${title}" by ${artist} -> ${dir}`);
} catch (err) {
  console.error(`error: ${err.message}`);
  process.exit(1);
}
