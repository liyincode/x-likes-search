import { buildLikesCSV, photoDownload } from "../core/export.js";
import { buildPhotoArchive } from "../core/photo-archive.js";

/** @typedef {import("../core/likes.js").GalleryPhotoItem} GalleryPhotoItem */
/** @typedef {typeof import("./state.js").appState} AppState */

/**
 * @param {Blob} blob
 * @param {string} filename
 */
function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/**
 * @param {{
 *   state: AppState,
 *   els: { wrap: HTMLElement, button: HTMLButtonElement, menu: HTMLElement },
 *   showToast(message: string): void,
 * }} options
 */
export function createExportController({ state, els, showToast }) {
  function closeMenu(restoreFocus = false) {
    if (els.menu.hidden) return;
    els.menu.hidden = true;
    els.button.setAttribute("aria-expanded", "false");
    if (restoreFocus) els.button.focus();
  }

  function openMenu() {
    if (els.button.disabled) return;
    const csvButton = /** @type {HTMLButtonElement | null} */ (els.menu.querySelector('[data-export="csv"]'));
    if (csvButton) csvButton.disabled = state.view.length === 0;
    els.menu.hidden = false;
    els.button.setAttribute("aria-expanded", "true");
  }

  function exportCSV() {
    const date = new Date().toISOString().slice(0, 10);
    const blob = new Blob([buildLikesCSV(state.view)], { type: "text/csv;charset=utf-8" });
    downloadBlob(blob, `x-likes-results-${date}.csv`);
    showToast(`Exported ${state.view.length} results as CSV`);
  }

  function exportJSON() {
    const date = new Date().toISOString().slice(0, 10);
    const blob = new Blob([JSON.stringify(state.rawLikes, null, 2)], { type: "application/json" });
    downloadBlob(blob, `x-likes-${date}.json`);
    showToast("Exported JSON");
  }

  /**
   * @param {GalleryPhotoItem[]} items
   * @returns {Promise<{ started: number, failed: GalleryPhotoItem[] }>}
   */
  async function downloadPhotos(items) {
    let started = 0;
    /** @type {GalleryPhotoItem[]} */
    const failed = [];
    for (const item of items) {
      const { url, filename } = photoDownload(item);
      try {
        await chrome.downloads.download({ url, filename, conflictAction: "uniquify", saveAs: false });
        started += 1;
      } catch (_) {
        failed.push(item);
      }
    }
    showToast(failed.length
      ? `Started ${started} downloads · ${failed.length} failed`
      : `Started ${started} photo ${started === 1 ? "download" : "downloads"}`);
    return { started, failed };
  }

  /**
   * @param {GalleryPhotoItem[]} items
   * @param {AbortSignal} signal
   * @param {(current: number) => void} progress
   */
  async function exportPhotos(items, signal, progress) {
    try {
      const { blob, failed } = await buildPhotoArchive(items, signal, progress);
      if (blob) {
        downloadBlob(blob, `x-likes-photos-${new Date().toISOString().slice(0, 10)}.zip`);
        showToast(failed.length
          ? `${items.length - failed.length} in ZIP · ${failed.length} failed`
          : "ZIP ready · Unzip and open index.html");
      } else {
        showToast("Couldn’t fetch original photos · Try again");
      }
      return { failed };
    } catch (error) {
      if (!signal.aborted) showToast(error instanceof RangeError
        ? "ZIP too large · Select fewer photos"
        : "Couldn’t create ZIP · Try again");
      return { failed: items };
    }
  }

  /** @param {boolean} disabled */
  function setDisabled(disabled) {
    els.button.disabled = disabled;
    if (disabled) closeMenu();
  }

  els.button.addEventListener("click", () => (els.menu.hidden ? openMenu() : closeMenu()));
  els.button.addEventListener("keydown", (event) => {
    if (event.key !== "ArrowDown") return;
    event.preventDefault();
    openMenu();
    /** @type {HTMLButtonElement | null} */ (els.menu.querySelector("button:not(:disabled)"))?.focus();
  });
  els.menu.addEventListener("click", (event) => {
    const button = event.target instanceof Element ? event.target.closest("button[data-export]") : null;
    if (!(button instanceof HTMLButtonElement) || button.disabled) return;
    if (button.dataset.export === "csv") exportCSV();
    else if (button.dataset.export === "json") exportJSON();
    closeMenu(true);
  });
  els.menu.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      closeMenu(true);
      return;
    }
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    const items = [...els.menu.querySelectorAll("button:not(:disabled)")];
    const current = document.activeElement ? items.indexOf(document.activeElement) : -1;
    const next = (current + (event.key === "ArrowDown" ? 1 : -1) + items.length) % items.length;
    if (items[next] instanceof HTMLElement) items[next].focus();
  });
  document.addEventListener("pointerdown", (event) => {
    if (event.target instanceof Node && !els.wrap.contains(event.target)) closeMenu();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key !== "Escape" || els.menu.hidden) return;
    event.preventDefault();
    event.stopImmediatePropagation();
    closeMenu(true);
  });

  return { closeMenu, downloadPhotos, exportPhotos, setDisabled };
}
