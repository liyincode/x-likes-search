import { escapeHTML, relativeDate } from "../core/format.js";
import { flattenPhotoItems, mediaUrl } from "../core/likes.js";

const GALLERY_BATCH_SIZE = 60;

/** @typedef {import("../core/likes.js").GalleryPhotoItem} GalleryPhotoItem */
/** @typedef {import("../core/likes.js").LikeView | import("../core/likes.js").MediaSourceView} OpenableTweet */
/** @typedef {typeof import("./state.js").appState} AppState */

/**
 * @param {{
 *   state: AppState,
 *   els: {
 *     feedScroll: HTMLElement, results: HTMLElement, gallery: HTMLElement, empty: HTMLElement,
 *     lightbox: HTMLElement, lightboxImage: HTMLImageElement, lightboxAuthor: HTMLElement,
 *     lightboxHandle: HTMLElement, lightboxCount: HTMLElement, lightboxDownload: HTMLButtonElement,
 *     photoActions: HTMLElement, photoSelect: HTMLButtonElement, photoSelection: HTMLElement,
 *     photoSelectedCount: HTMLElement, photoDownload: HTMLButtonElement, photoZip: HTMLButtonElement, photoCancel: HTMLButtonElement,
 *   },
 *   appNow(): Date,
 *   openTweet(tweet: OpenableTweet): void,
 *   downloadPhotos(items: GalleryPhotoItem[]): Promise<{ started: number, failed: GalleryPhotoItem[] }>,
 *   exportPhotos(items: GalleryPhotoItem[], signal: AbortSignal, progress: (current: number) => void): Promise<{ failed: GalleryPhotoItem[] }>,
 * }} options
 */
export function createPhotosController({ state, els, appNow, openTweet, downloadPhotos, exportPhotos }) {
  /** @type {GalleryPhotoItem[]} */
  let galleryItems = [];
  let galleryRendered = 0;
  let lightboxIndex = -1;
  let lightboxDownloading = false;
  let selecting = false;
  /** @type {AbortController | null} */
  let activeDownload = null;
  /** @type {Set<string>} */
  let selectedKeys = new Set();
  /** @type {Element | null} */
  let lightboxReturnFocus = null;

  /** @param {GalleryPhotoItem} item */
  const itemKey = (item) => `${item.likedTweet.tweetId}:${item.mediaIndex}`;

  /**
   * @param {GalleryPhotoItem} item
   * @param {number} index
   */
  function galleryCardHTML(item, index) {
    const alt = item.media.altText || `Photo by ${item.tweet.author.name}`;
    const selected = selectedKeys.has(itemKey(item));
    const cls = selecting ? ` is-selecting${selected ? " is-selected" : ""}` : "";
    const pressed = selecting ? ` aria-pressed="${selected}"` : "";
    return `<button class="gallery-card${cls}" data-gallery-i="${index}" aria-label="${escapeHTML(alt)}"${pressed}>
      <img src="${escapeHTML(mediaUrl(item.media.url, "small"))}" alt="${escapeHTML(alt)}" loading="lazy" referrerpolicy="no-referrer" />
      <span class="gallery-placeholder">image unavailable</span>
      <span class="gallery-check" aria-hidden="true">✓</span>
      <span class="gallery-meta"><strong>${escapeHTML(item.tweet.author.name)}</strong><span>${escapeHTML(relativeDate(item.tweet.date, appNow()))}</span></span>
    </button>`;
  }

  function appendBatch() {
    if (galleryRendered >= galleryItems.length) return;
    const end = Math.min(galleryRendered + GALLERY_BATCH_SIZE, galleryItems.length);
    const parts = [];
    for (let i = galleryRendered; i < end; i += 1) parts.push(galleryCardHTML(galleryItems[i], i));
    els.gallery.insertAdjacentHTML("beforeend", parts.join(""));
    galleryRendered = end;
  }

  function updateSelectionControls() {
    const count = selectedKeys.size;
    els.photoActions.hidden = state.mode !== "photos" || !galleryItems.length;
    els.photoSelect.hidden = selecting;
    els.photoSelection.hidden = !selecting;
    if (!activeDownload) els.photoSelectedCount.textContent = `${count} selected`;
    els.photoDownload.disabled = els.photoZip.disabled = count === 0 || !!activeDownload;
  }

  function updateRenderedSelection() {
    els.gallery.classList.toggle("is-selecting", selecting);
    els.gallery.querySelectorAll("[data-gallery-i]").forEach((card) => {
      const item = galleryItems[Number(/** @type {HTMLElement} */ (card).dataset.galleryI)];
      const selected = Boolean(item && selectedKeys.has(itemKey(item)));
      card.classList.toggle("is-selecting", selecting);
      card.classList.toggle("is-selected", selecting && selected);
      if (selecting) card.setAttribute("aria-pressed", String(selected));
      else card.removeAttribute("aria-pressed");
    });
    updateSelectionControls();
  }

  function cancelSelection() {
    activeDownload?.abort();
    activeDownload = null;
    selecting = false;
    selectedKeys.clear();
    updateRenderedSelection();
  }

  /** @param {boolean} zip */
  async function downloadSelection(zip) {
    if (activeDownload || !selectedKeys.size) return;
    const items = galleryItems.filter((item) => selectedKeys.has(itemKey(item)));
    activeDownload = new AbortController();
    const { signal } = activeDownload;
    updateSelectionControls();
    els.photoSelectedCount.textContent = "downloading…";
    const result = zip
      ? await exportPhotos(items, signal, (current) => {
        els.photoSelectedCount.textContent = `packing ${current}/${items.length}`;
      })
      : await downloadPhotos(items);
    if (signal.aborted) return;
    activeDownload = null;
    selectedKeys = new Set(result.failed.map(itemKey));
    if (selectedKeys.size) {
      // A sync may have removed a selected post while its original was being fetched.
      const available = new Set(galleryItems.map(itemKey));
      for (const key of selectedKeys) if (!available.has(key)) selectedKeys.delete(key);
    }
    selecting = selectedKeys.size > 0;
    updateRenderedSelection();
  }

  function renderLightbox() {
    const item = galleryItems[lightboxIndex];
    if (!item) { close(); return; }
    els.lightbox.querySelector(".lb-stage")?.classList.remove("is-error");
    els.lightboxImage.alt = item.media.altText || `Photo by ${item.tweet.author.name}`;
    els.lightboxImage.src = mediaUrl(item.media.url, "large");
    els.lightboxAuthor.textContent = item.tweet.author.name;
    els.lightboxHandle.textContent = item.tweet.author.handle ? `@${item.tweet.author.handle}` : "";
    els.lightboxCount.textContent = `${lightboxIndex + 1} / ${galleryItems.length}`;
  }

  /** @param {number} index */
  function open(index) {
    if (!galleryItems[index]) return;
    lightboxReturnFocus = document.activeElement;
    lightboxIndex = index;
    els.lightbox.hidden = false;
    renderLightbox();
    const closeBtn = els.lightbox.querySelector(".lb-close");
    if (closeBtn instanceof HTMLElement) closeBtn.focus();
  }

  function close() {
    if (els.lightbox.contains(document.activeElement)) {
      if (lightboxReturnFocus instanceof HTMLElement && lightboxReturnFocus.isConnected) lightboxReturnFocus.focus();
      else if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
    }
    lightboxIndex = -1;
    els.lightbox.hidden = true;
    els.lightboxImage.removeAttribute("src");
    lightboxReturnFocus = null;
  }

  /** @param {number} delta */
  function move(delta) {
    if (lightboxIndex < 0 || !galleryItems.length) return;
    lightboxIndex = (lightboxIndex + delta + galleryItems.length) % galleryItems.length;
    renderLightbox();
  }

  function rebuild() {
    galleryItems = state.mode === "photos" ? flattenPhotoItems(state.view) : [];
    if (!galleryItems.length && activeDownload) cancelSelection();
    if (lightboxIndex >= galleryItems.length) close();
    updateSelectionControls();
  }

  /** @param {boolean} resetScroll */
  function render(resetScroll) {
    els.results.style.display = "none";
    if (!galleryItems.length) return false;
    els.empty.innerHTML = "";
    els.gallery.hidden = false;
    els.gallery.innerHTML = "";
    galleryRendered = 0;
    appendBatch();
    updateRenderedSelection();
    if (resetScroll) els.feedScroll.scrollTop = els.gallery.offsetTop;
    return true;
  }

  function clear() {
    els.gallery.innerHTML = "";
    galleryRendered = 0;
    updateSelectionControls();
  }

  function onScroll() {
    if (els.feedScroll.scrollHeight - els.feedScroll.scrollTop - els.feedScroll.clientHeight < 500) appendBatch();
  }

  els.gallery.addEventListener("error", (e) => {
    if (e.target instanceof Element && e.target.tagName === "IMG") e.target.closest(".gallery-card")?.classList.add("is-error");
  }, true);
  els.gallery.addEventListener("click", (e) => {
    const card = e.target instanceof Element ? e.target.closest("[data-gallery-i]") : null;
    if (!(card instanceof HTMLElement)) return;
    const index = Number(card.dataset.galleryI);
    if (!selecting) { open(index); return; }
    const item = galleryItems[index];
    if (!item || activeDownload) return;
    const key = itemKey(item);
    if (selectedKeys.has(key)) selectedKeys.delete(key);
    else selectedKeys.add(key);
    updateRenderedSelection();
  });
  els.lightbox.addEventListener("click", (e) => {
    const target = e.target instanceof Element ? e.target : null;
    if (target?.closest("[data-lightbox-close]")) { close(); return; }
    const nav = target?.closest("[data-lightbox-move]");
    if (nav instanceof HTMLElement) move(Number(nav.dataset.lightboxMove));
  });
  els.lightboxImage.addEventListener("error", () => {
    els.lightbox.querySelector(".lb-stage")?.classList.add("is-error");
  });
  /** @type {HTMLElement} */ (document.querySelector("#lb-open")).addEventListener("click", () => {
    if (galleryItems[lightboxIndex]) openTweet(galleryItems[lightboxIndex].tweet);
  });
  els.lightboxDownload.addEventListener("click", async () => {
    if (lightboxDownloading || !galleryItems[lightboxIndex]) return;
    lightboxDownloading = true;
    els.lightboxDownload.disabled = true;
    try { await downloadPhotos([galleryItems[lightboxIndex]]); }
    finally { lightboxDownloading = false; els.lightboxDownload.disabled = false; }
  });
  els.photoSelect.addEventListener("click", () => {
    if (!galleryItems.length) return;
    selecting = true;
    selectedKeys.clear();
    updateRenderedSelection();
  });
  els.photoCancel.addEventListener("click", cancelSelection);
  els.photoDownload.addEventListener("click", () => downloadSelection(false));
  els.photoZip.addEventListener("click", () => downloadSelection(true));

  return {
    GALLERY_BATCH_SIZE,
    cancelSelection,
    clear,
    close,
    get hasItems() { return galleryItems.length > 0; },
    get isDownloading() { return !!activeDownload; },
    get itemCount() { return galleryItems.length; },
    get likeCount() { return new Set(galleryItems.map((item) => item.likedTweet.tweetId)).size; },
    get isOpen() { return lightboxIndex >= 0; },
    move,
    onScroll,
    rebuild,
    render,
  };
}
