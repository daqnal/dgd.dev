// Playback logic for the MusicEmbed card.
//
// Lives in a module rather than inline in the component because vault posts are
// rendered through AstroContainer, which ships neither component <style> nor
// <script>; the vault route therefore has to pull this in explicitly.
//
// The click handler is delegated on document so it also covers embeds that
// appear after load (decrypted vault posts are injected via innerHTML, and
// scripts inside injected HTML never execute).

import { isSealed, unsealNow } from "./vault-assets";

function rootFrom(target: EventTarget | null): HTMLElement | null {
  if (!(target instanceof Element)) return null;
  return (
    target.closest(".music-button")?.closest<HTMLElement>(".music-embed") ??
    null
  );
}

function stop(root: HTMLElement): void {
  // DOM first: assigning currentTime can throw (media in a bad state), and a
  // throw part-way would otherwise leave the card stuck looking like it plays.
  root.classList.remove("playing");
  root.style.setProperty("--music-progress", "0%");
  root.querySelector(".music-button")?.setAttribute("aria-label", "Play");

  const audio = root.querySelector<HTMLAudioElement>("audio");
  if (!audio) return;
  audio.pause();
  audio.currentTime = 0;
}

function play(root: HTMLElement): void {
  const audio = root.querySelector<HTMLAudioElement>("audio");
  if (!audio) return;

  // Only one embed plays at a time.
  for (const other of document.querySelectorAll<HTMLElement>(
    ".music-embed.playing",
  )) {
    if (other !== root) stop(other);
  }

  if (!audio.dataset.wired) {
    audio.dataset.wired = "1";
    audio.addEventListener("timeupdate", () => {
      if (isFinite(audio.duration) && audio.duration > 0) {
        root.style.setProperty(
          "--music-progress",
          `${(audio.currentTime / audio.duration) * 100}%`,
        );
      }
    });
    audio.addEventListener("ended", () => stop(root));
  }

  root.classList.add("playing");
  root.querySelector(".music-button")?.setAttribute("aria-label", "Stop");

  // Vault audio arrives encrypted; decrypt it before playback can start. The
  // rest waits on that so currentTime is never set on a source-less element.
  (isSealed(audio) ? unsealNow(audio) : Promise.resolve())
    .then(() => {
      audio.currentTime = 0; // always start from the beginning of the preview
      audio.volume = 0.1;
      return audio.play();
    })
    .catch(() => stop(root));
}

let installed = false;

export function initMusicEmbeds(): void {
  if (installed) return;
  installed = true;
  document.addEventListener("click", (event) => {
    const root = rootFrom(event.target);
    if (root) root.classList.contains("playing") ? stop(root) : play(root);
  });
}
