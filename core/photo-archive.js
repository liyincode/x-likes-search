import { escapeHTML } from "./format.js";
import { mediaUrl } from "./likes.js";
import { createZip } from "./zip.js";

/** @typedef {import("./likes.js").GalleryPhotoItem} GalleryPhotoItem */

const formats = new Map([
  ["image/jpeg", "jpg"], ["image/png", "png"], ["image/webp", "webp"],
  ["image/gif", "gif"], ["image/avif", "avif"],
]);

/** @param {GalleryPhotoItem} item @param {AbortSignal} signal */
async function fetchOriginal(item, signal) {
  const url = new URL(mediaUrl(item.media.url, "orig"));
  if (url.origin !== "https://pbs.twimg.com" || !url.pathname.startsWith("/media/")) {
    throw new Error("Invalid photo URL");
  }
  const response = await fetch(url, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(30000)]),
    credentials: "omit", referrerPolicy: "no-referrer", redirect: "error",
  });
  const extension = formats.get(response.headers.get("content-type")?.split(";")[0].trim().toLowerCase() || "");
  if (response.status !== 200 || !extension) throw new Error("Photo unavailable");
  const bytes = new Uint8Array(await response.arrayBuffer());
  if (!bytes.length) throw new Error("Empty photo");
  return { bytes, extension };
}

/** @param {GalleryPhotoItem} item @param {string} path @param {string} handle */
function photoCard(item, path, handle) {
  const { author, tweetId } = item.tweet;
  const post = `https://x.com/${handle || "i"}/status/${tweetId}`;
  const label = handle ? "@" + handle : author.name;
  return `<figure>
    <button class="photo" aria-haspopup="dialog"><img loading="lazy" src="${path}" alt="${escapeHTML(item.media.altText || "Photo by " + label)}"></button>
    <figcaption><span>${escapeHTML(label)}</span><a href="${post}" target="_blank" rel="noopener noreferrer">View post ↗</a></figcaption>
  </figure>`;
}

/** @param {string[]} cards */
function galleryHTML(cards) {
  // Only the fixed viewer script may run. Post metadata stays in escaped HTML.
  const nonce = crypto.randomUUID();
  return `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="referrer" content="no-referrer">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src 'self' file:; style-src 'unsafe-inline'; script-src 'nonce-${nonce}'; base-uri 'none'">
<title>Favs · Photos</title>
<style>
  :root { color-scheme: light dark; --muted: #585f70; --link: #245dd4; background: #f8f9fc; color: #161923 }
  @media (prefers-color-scheme: dark) {
    :root { --muted: #a7aebd; --link: #8cb4ff; background: #0e1016; color: #f4f5fa }
  }
  body { max-width: 1240px; margin: auto; padding: clamp(16px,4vw,48px); font: 14px system-ui,sans-serif }
  h1 { display: flex; align-items: baseline; gap: 12px; font-size: 24px; letter-spacing: -.04em; margin: 0 0 24px }
  small { color: var(--muted); font: 13px ui-monospace,monospace; letter-spacing: normal }
  main { display: grid; grid-template-columns: repeat(auto-fill, minmax(min(100%,260px),1fr)); gap: 24px 16px }
  figure { margin: 0; min-width: 0 }
  button { border: 0; padding: 0; color: inherit; cursor: pointer }
  .photo { display: block; width: 100%; border-radius: 12px; overflow: hidden; background: #80808018; cursor: zoom-in }
  .photo img { display: block; width: 100%; aspect-ratio: 1; object-fit: cover }
  figcaption { display: flex; align-items: baseline; gap: 12px; justify-content: space-between; margin: 10px 2px 0; color: var(--muted) }
  span { overflow: hidden; white-space: nowrap; text-overflow: ellipsis }
  a { color: var(--link); white-space: nowrap; text-decoration: none }
  a:hover { text-decoration: underline }
  .photo:hover, :focus-visible { outline: 2px solid var(--link); outline-offset: 2px }
  html:has(dialog[open]) { overflow: hidden }
  dialog { --link: #8cb4ff; width: min(1040px,94vw); height: min(880px,90dvh); max-width: none; max-height: none;
    border: 1px solid #ffffff24; border-radius: 16px; padding: 0; background: #07080b; color: white }
  dialog[open] { display: grid; grid-template-rows: minmax(0,1fr) auto }
  dialog::backdrop { background: #07080bd9; backdrop-filter: blur(10px) }
  .stage { position: relative; display: grid; place-items: center; grid-template: 100% / 100%; cursor: zoom-out }
  .stage img { max-width: 100%; max-height: 100%; cursor: default }
  .stage button { position: absolute; width: 42px; height: 42px; border-radius: 50%; background: #0009;
    border: 1px solid #ffffff38; font: 22px/1 system-ui }
  .stage button:hover { background: #000d }
  #close { top: 12px; right: 12px; font-size: 26px }
  #prev { left: 12px }
  #next { right: 12px }
  footer { display: flex; align-items: center; gap: 16px; padding: 18px; background: #171920 }
  output { margin-left: auto; white-space: nowrap; color: #b3b9c7; font: 13px ui-monospace,monospace }
  @media (max-width: 640px) {
    dialog { width: 100vw; height: 100dvh; border: 0; border-radius: 0 }
    footer { padding: 16px 12px; gap: 10px }
  }
</style>
<h1>Favs <small>${cards.length} ${cards.length === 1 ? "photo" : "photos"}</small></h1>
<main>${cards.join("\n")}</main>
<dialog aria-label="Photo preview">
  <div class="stage">
    <img alt="">
    <button id="close" aria-label="Close photo preview" autofocus>×</button>
    <button id="prev" aria-label="Previous photo">←</button>
    <button id="next" aria-label="Next photo">→</button>
  </div>
  <footer><span></span><output></output><a target="_blank" rel="noopener noreferrer">View post ↗</a></footer>
</dialog>
<script nonce="${nonce}">
  const photos = document.querySelectorAll("figure");
  const viewer = document.querySelector("dialog");
  const stage = viewer.querySelector(".stage");
  const image = stage.querySelector("img");
  const prev = viewer.querySelector("#prev");
  const next = viewer.querySelector("#next");
  let current = 0;

  function show(index) {
    current = (index + photos.length) % photos.length;
    const photo = photos[current];
    const thumbnail = photo.querySelector("img");
    image.alt = thumbnail.alt;
    image.src = thumbnail.src;
    viewer.querySelector("span").textContent = photo.querySelector("span").textContent;
    viewer.querySelector("a").href = photo.querySelector("a").href;
    viewer.querySelector("output").textContent = (current + 1) + " / " + photos.length;
  }

  photos.forEach((photo, index) => {
    photo.querySelector("button").onclick = () => {
      show(index);
      viewer.showModal();
    };
  });
  prev.hidden = next.hidden = photos.length === 1;
  prev.onclick = () => show(current - 1);
  next.onclick = () => show(current + 1);
  viewer.querySelector("#close").onclick = () => viewer.close();
  viewer.onclick = (event) => {
    if (event.target === viewer || event.target === stage) viewer.close();
  };
  viewer.onkeydown = (event) => {
    if (event.key === "ArrowLeft") show(current - 1);
    else if (event.key === "ArrowRight") show(current + 1);
    else return;
    event.preventDefault();
  };
</script>
</html>`;
}

/**
 * @param {GalleryPhotoItem[]} items
 * @param {AbortSignal} signal
 * @param {(current: number) => void} progress
 */
export async function buildPhotoArchive(items, signal, progress) {
  const zip = createZip();
  const paths = new Set();
  const cards = [];
  const failed = [];
  for (const [index, item] of items.entries()) {
    signal.throwIfAborted();
    progress(index + 1);
    const { tweetId, author } = item.tweet;
    let photo;
    try {
      if (!/^\d+$/.test(tweetId)) throw new Error("Missing source post");
      photo = await fetchOriginal(item, signal);
    } catch {
      signal.throwIfAborted();
      failed.push(item);
      continue;
    }
    const handle = /^\w+$/.test(author.handle) ? author.handle : "";
    const stem = `photos/${handle || "photo"}-${tweetId}-${item.mediaIndex + 1}`;
    let path = `${stem}.${photo.extension}`;
    for (let n = 2; paths.has(path); n++) path = `${stem}-${n}.${photo.extension}`;
    zip.add(path, photo.bytes);
    paths.add(path);
    cards.push(photoCard(item, path, handle));
  }
  if (!cards.length) return { blob: null, failed };
  zip.add("index.html", new TextEncoder().encode(galleryHTML(cards)));
  return { blob: zip.finish(), failed };
}
