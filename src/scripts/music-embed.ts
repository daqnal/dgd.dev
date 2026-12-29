const CACHE_PREFIX = "music-embed:v1:";
const CACHE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
const FETCH_TIMEOUT_MS = 5000;
const SEARCH_LIMIT = 10;
const SVG_NS = "http://www.w3.org/2000/svg";
const TARGET_VOLUME = 0.5;
const FADE_IN_MS = 300;
const FADE_OUT_MS = 220;

type Track = {
  art: string;
  preview: string;
  url: string;
};

function normalize(value: string): string {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

// 3 = exact, 2 = candidate contains authored (e.g. "Song (Remastered)"),
// 1 = authored contains candidate. 0 = no match.
function containsScore(authored: string, candidate: string): number {
  const a = normalize(authored);
  const c = normalize(candidate);
  if (!a || !c) return 0;
  if (a === c) return 3;
  if (c.includes(a)) return 2;
  if (a.includes(c)) return 1;
  return 0;
}

function isHttpsUrl(value: unknown): value is string {
  if (typeof value !== "string") return false;
  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

function cacheKey(title: string, artist: string, country: string): string {
  return `${CACHE_PREFIX}${country}:${normalize(artist)}|${normalize(title)}`;
}

function readCache(key: string): Track | null {
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as { at?: number; track?: Track };
    if (!parsed.track || typeof parsed.at !== "number") return null;
    if (Date.now() - parsed.at > CACHE_TTL_MS) {
      localStorage.removeItem(key);
      return null;
    }
    if (!isHttpsUrl(parsed.track.art) || !isHttpsUrl(parsed.track.preview)) {
      return null;
    }
    return parsed.track;
  } catch {
    return null;
  }
}

function writeCache(key: string, track: Track): void {
  try {
    localStorage.setItem(key, JSON.stringify({ at: Date.now(), track }));
  } catch {
    // storage unavailable or full; caching is best-effort
  }
}

type ApiResult = {
  trackName?: unknown;
  artistName?: unknown;
  artworkUrl100?: unknown;
  previewUrl?: unknown;
  trackViewUrl?: unknown;
  kind?: unknown;
};

function pickTrack(
  results: ApiResult[],
  title: string,
  artist: string,
): Track | null {
  let best: Track | null = null;
  let bestScore = 0;
  for (const r of results) {
    if (r.kind !== "song") continue;
    if (typeof r.trackName !== "string" || typeof r.artistName !== "string")
      continue;
    if (!isHttpsUrl(r.previewUrl) || !isHttpsUrl(r.artworkUrl100)) continue;
    const titleScore = containsScore(title, r.trackName);
    const artistScore = containsScore(artist, r.artistName);
    // Reject covers / unrelated results with the same title.
    if (titleScore < 2 || artistScore < 1) continue;
    const total = titleScore * 2 + artistScore;
    if (total > bestScore) {
      bestScore = total;
      best = {
        art: r.artworkUrl100,
        preview: r.previewUrl,
        url: isHttpsUrl(r.trackViewUrl) ? r.trackViewUrl : "",
      };
    }
  }
  return best;
}

const inflight = new Map<string, Promise<Track | null>>();

async function searchItunes(
  title: string,
  artist: string,
  country: string,
): Promise<Track | null> {
  const key = cacheKey(title, artist, country);
  const cached = readCache(key);
  if (cached) return cached;
  const pending = inflight.get(key);
  if (pending) return pending;

  const run = (async (): Promise<Track | null> => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), FETCH_TIMEOUT_MS);
    try {
      const url = new URL("https://itunes.apple.com/search");
      url.searchParams.set("term", `${artist} ${title}`);
      url.searchParams.set("entity", "song");
      url.searchParams.set("limit", String(SEARCH_LIMIT));
      url.searchParams.set("country", country);
      const res = await fetch(url.toString(), {
        signal: controller.signal,
        headers: { Accept: "application/json" },
      });
      if (!res.ok) return null;
      const data = (await res.json()) as { results?: ApiResult[] };
      const track = pickTrack(
        Array.isArray(data.results) ? data.results : [],
        title,
        artist,
      );
      if (track) writeCache(key, track);
      return track;
    } catch {
      return null;
    } finally {
      clearTimeout(timer);
    }
  })();

  inflight.set(key, run);
  try {
    return await run;
  } finally {
    inflight.delete(key);
  }
}

function icon(kind: "play" | "pause"): SVGSVGElement {
  const svg = document.createElementNS(SVG_NS, "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  svg.setAttribute("focusable", "false");
  const path = document.createElementNS(SVG_NS, "path");
  path.setAttribute(
    "d",
    kind === "play" ? "M8 5v14l11-7z" : "M6 5h4v14H6zm8 0h4v14h-4z",
  );
  svg.appendChild(path);
  return svg;
}

// Only one preview plays at a time.
let current: MusicEmbedElement | null = null;

class MusicEmbedElement extends HTMLElement {
  private title = "";
  private artist = "";
  private country = "us";
  private startTime = 0;
  private wantPlaying = false;
  private fadeTimer: number | null = null;
  private fadeGen = 0;
  private progressFrame: number | null = null;
  private lastPercent = -1;
  private track: Track | null = null;
  private audio: HTMLAudioElement | null = null;
  private playButton: HTMLButtonElement | null = null;
  private progress: HTMLElement | null = null;
  private fill: HTMLElement | null = null;
  private card: HTMLElement | null = null;
  private loadToken = 0;

  connectedCallback(): void {
    if (this.dataset.ready === "1") return;
    this.dataset.ready = "1";
    this.title = this.dataset.title?.trim() ?? "";
    this.artist = this.dataset.artist?.trim() ?? "";
    const cc = this.dataset.country?.trim().toLowerCase() ?? "";
    this.country = /^[a-z]{2}$/.test(cc) ? cc : "us";
    const start = Number(this.dataset.start);
    this.startTime = Number.isFinite(start) && start > 0 ? start : 0;
    this.renderFallback();
    if (!this.title || !this.artist) return;

    const token = ++this.loadToken;
    void searchItunes(this.title, this.artist, this.country).then((track) => {
      if (token !== this.loadToken || !track) return;
      this.track = track;
      this.renderCard(track);
    });
  }

  disconnectedCallback(): void {
    this.loadToken++;
    this.teardownAudio();
    if (current === this) current = null;
  }

  stopPlayback(): void {
    this.wantPlaying = false;
    this.playButton?.classList.remove("is-loading");
    this.setPlaying(false);
    const audio = this.audio;
    if (!audio || audio.paused) return;
    this.fadeOutAndPause(audio);
  }

  private textBlock(): HTMLElement {
    const text = document.createElement("div");
    text.className = "me-text";
    const title = document.createElement("span");
    title.className = "me-title";
    title.textContent = this.title;
    const artist = document.createElement("span");
    artist.className = "me-artist";
    artist.textContent = this.artist;
    text.append(title, artist);
    return text;
  }

  private resetRefs(): void {
    this.playButton = null;
    this.progress = null;
    this.fill = null;
    this.lastPercent = -1;
  }

  private renderFallback(): void {
    const wrap = document.createElement("div");
    wrap.className = "me me--fallback";
    wrap.appendChild(this.textBlock());
    this.replaceChildren(wrap);
    this.card = wrap;
    this.resetRefs();
  }

  private renderCard(track: Track): void {
    const wrap = document.createElement("div");
    wrap.className = "me";

    const art = document.createElement("img");
    art.className = "me-art";
    art.src = track.art;
    art.alt = "";
    art.width = 100;
    art.height = 100;
    art.decoding = "async";
    art.referrerPolicy = "no-referrer";
    art.addEventListener("error", () => this.fail(), { once: true });

    const button = document.createElement("button");
    button.type = "button";
    button.className = "me-play";
    button.setAttribute(
      "aria-label",
      `Play preview of ${this.title} by ${this.artist}`,
    );
    button.appendChild(icon("play"));
    button.addEventListener("click", () => this.toggle());
    this.playButton = button;

    const progress = document.createElement("div");
    progress.className = "me-progress";
    progress.setAttribute("role", "progressbar");
    progress.setAttribute("aria-label", `Preview progress for ${this.title}`);
    progress.setAttribute("aria-valuemin", "0");
    progress.setAttribute("aria-valuemax", "100");
    progress.setAttribute("aria-valuenow", "0");
    const fill = document.createElement("div");
    fill.className = "me-progress-fill";
    progress.appendChild(fill);
    this.progress = progress;
    this.fill = fill;

    wrap.append(art, this.textBlock(), button, progress);
    this.replaceChildren(wrap);
    this.card = wrap;
  }

  private createAudio(): void {
    if (!this.track) return;
    const audio = new Audio();
    audio.preload = "none";
    audio.src = this.track.preview;
    audio.volume = 0;
    audio.addEventListener("loadedmetadata", () => this.seekToStart(audio));
    audio.addEventListener("playing", () => {
      if (!this.wantPlaying) {
        this.fadeOutAndPause(audio);
        return;
      }
      this.playButton?.classList.remove("is-loading");
      this.card?.classList.add("is-active");
      this.setPlaying(true);
      this.startProgressLoop();
    });
    audio.addEventListener("waiting", () => {
      if (!audio.paused) this.playButton?.classList.add("is-loading");
    });
    audio.addEventListener("pause", () => {
      this.wantPlaying = false;
      this.playButton?.classList.remove("is-loading");
      this.setPlaying(false);
      this.stopProgressLoop();
    });
    audio.addEventListener("ended", () => {
      this.wantPlaying = false;
      this.cancelFade();
      this.stopProgressLoop();
      audio.volume = 0;
      this.playButton?.classList.remove("is-loading");
      this.setPlaying(false);
      this.card?.classList.remove("is-active");
      this.setProgress(0);
    });
    audio.addEventListener("error", () => {
      if (this.audio === audio) this.fail();
    });
    this.audio = audio;
  }

  // Smoothly ramp volume over durationMs. Resolves once the ramp finishes or is
  // superseded by another fade. Reduced-motion users get an instant change.
  private fadeTo(target: number, durationMs: number): Promise<void> {
    this.cancelFade();
    const audio = this.audio;
    if (!audio) return Promise.resolve();
    const reduce =
      typeof matchMedia === "function" &&
      matchMedia("(prefers-reduced-motion: reduce)").matches;
    const from = audio.volume;
    if (reduce || Math.abs(from - target) < 0.001 || durationMs <= 0) {
      audio.volume = target;
      return Promise.resolve();
    }
    const gen = this.fadeGen;
    const startedAt = performance.now();
    return new Promise((resolve) => {
      this.fadeTimer = window.setInterval(() => {
        if (gen !== this.fadeGen || this.audio !== audio) {
          this.cancelFade();
          resolve();
          return;
        }
        const t = Math.min(1, (performance.now() - startedAt) / durationMs);
        audio.volume = Math.min(1, Math.max(0, from + (target - from) * t));
        if (t >= 1) {
          this.cancelFade();
          resolve();
        }
      }, 20);
    });
  }

  private cancelFade(): void {
    this.fadeGen++;
    if (this.fadeTimer !== null) {
      clearInterval(this.fadeTimer);
      this.fadeTimer = null;
    }
  }

  private fadeOutAndPause(audio: HTMLAudioElement): void {
    void this.fadeTo(0, FADE_OUT_MS).then(() => {
      if (this.audio === audio && !this.wantPlaying) audio.pause();
    });
  }

  private startProgressLoop(): void {
    this.stopProgressLoop();
    const tick = () => {
      const audio = this.audio;
      if (!audio || audio.paused) {
        this.progressFrame = null;
        return;
      }
      this.updateProgress(audio);
      this.progressFrame = requestAnimationFrame(tick);
    };
    this.progressFrame = requestAnimationFrame(tick);
  }

  private stopProgressLoop(): void {
    if (this.progressFrame !== null) {
      cancelAnimationFrame(this.progressFrame);
      this.progressFrame = null;
    }
  }

  private updateProgress(audio: HTMLAudioElement): void {
    const duration = audio.duration;
    if (!Number.isFinite(duration) || duration <= 0) return;
    const start = this.effectiveStart(duration);
    const span = duration - start;
    if (span > 0) this.setProgress((audio.currentTime - start) / span);
  }

  private toggle(): void {
    if (!this.track) return;
    if (!this.audio) this.createAudio();
    const audio = this.audio;
    if (!audio) return;
    if (this.wantPlaying) {
      this.stopPlayback();
      return;
    }
    this.startPlayback(audio);
  }

  private startPlayback(audio: HTMLAudioElement): void {
    if (current && current !== this) current.stopPlayback();
    current = this;
    // Restart at the configured start point when replaying, or if the
    // preview is paused before the start (e.g. ended reset it to 0).
    if (
      audio.readyState >= 1 &&
      this.startTime > 0 &&
      (audio.ended || audio.currentTime < this.startTime - 0.05)
    ) {
      this.seekToStart(audio);
    }
    this.wantPlaying = true;
    this.playButton?.classList.add("is-loading");
    const alreadyPlaying = !audio.paused;
    if (!alreadyPlaying) audio.volume = 0;
    void this.fadeTo(TARGET_VOLUME, FADE_IN_MS);
    if (alreadyPlaying) {
      // Interrupted a fade-out: playback never stopped, so no "playing" event.
      this.playButton?.classList.remove("is-loading");
      this.card?.classList.add("is-active");
      this.setPlaying(true);
      this.startProgressLoop();
    }
    audio.play().catch(() => {
      if (this.audio !== audio) return;
      this.wantPlaying = false;
      this.cancelFade();
      audio.volume = TARGET_VOLUME;
      this.playButton?.classList.remove("is-loading");
      if (audio.error) this.fail();
      else this.setPlaying(false);
    });
  }

  // A start point at or past the end of the preview is ignored so the preview
  // still plays from the beginning.
  private effectiveStart(duration: number): number {
    if (this.startTime <= 0 || !Number.isFinite(duration)) return 0;
    return this.startTime >= duration - 0.5 ? 0 : this.startTime;
  }

  private seekToStart(audio: HTMLAudioElement): void {
    const start = this.effectiveStart(audio.duration);
    if (start <= 0) return;
    try {
      audio.currentTime = start;
    } catch {
      // metadata not ready yet or seek unsupported; loadedmetadata/play retry
    }
  }

  private setPlaying(playing: boolean): void {
    const button = this.playButton;
    if (!button) return;
    button.setAttribute(
      "aria-label",
      `${playing ? "Pause" : "Play"} preview of ${this.title} by ${this.artist}`,
    );
    button.replaceChildren(icon(playing ? "pause" : "play"));
  }

  private setProgress(ratio: number): void {
    const clamped = Math.min(1, Math.max(0, ratio));
    if (this.fill) this.fill.style.width = `${(clamped * 100).toFixed(2)}%`;
    const percent = Math.round(clamped * 100);
    if (percent !== this.lastPercent) {
      this.lastPercent = percent;
      this.progress?.setAttribute("aria-valuenow", String(percent));
    }
  }

  private fail(): void {
    this.teardownAudio();
    if (current === this) current = null;
    this.track = null;
    this.renderFallback();
  }

  private teardownAudio(): void {
    this.wantPlaying = false;
    this.cancelFade();
    this.stopProgressLoop();
    const audio = this.audio;
    this.audio = null;
    if (!audio) return;
    audio.pause();
    audio.removeAttribute("src");
    audio.load();
  }
}

if (!customElements.get("music-embed")) {
  customElements.define("music-embed", MusicEmbedElement);
}