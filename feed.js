import { INDEX_VERSION } from "./core/constants.js";
import { escapeHTML } from "./core/format.js";
import { authorProfileUrl } from "./core/likes.js";
import { addHistory, removeHistory } from "./core/search.js";
import { createExportController } from "./feed/export.js";
import { createPhotosController } from "./feed/photos.js";
import { createPostsController } from "./feed/posts.js";
import {
  appState,
  applyIndexModel,
  invalidatePipelineCache,
  rebuildView,
} from "./feed/state.js";
import { createSyncController } from "./feed/sync.js";

const HISTORY_KEY = "finder-history";
const THEME_KEY = "finder-theme";
const RENDER_DEBOUNCE_MS = 0;

/** @param {string} s */
const $ = (s) => /** @type {HTMLElement} */ (document.querySelector(s));

const els = {
  clearDialog: /** @type {HTMLDialogElement} */ ($("#clear-dialog")),
  q: /** @type {HTMLInputElement} */ ($("#q")),
  feedScroll: $("#feed-scroll"),
  results: $("#results"),
  gallery: $("#gallery"),
  empty: $("#empty"),
  count: $("#mc"),
  status: $("#sb-status"),
  history: $("#history"),
  sort: $("#sort"),
  viewMode: $("#view-mode"),
  theme: $("#theme-btn"),
  exportWrap: $("#export-wrap"),
  exportButton: /** @type {HTMLButtonElement} */ ($("#export")),
  exportMenu: $("#export-menu"),
  toast: $("#toast"),
  toastText: $("#toast-txt"),
  lightbox: $("#lightbox"),
  lightboxImage: /** @type {HTMLImageElement} */ ($("#lb-image")),
  lightboxAuthor: $("#lb-author"),
  lightboxHandle: $("#lb-handle"),
  lightboxCount: $("#lb-count"),
  lightboxDownload: /** @type {HTMLButtonElement} */ ($("#lb-download")),
  photoActions: $("#photo-actions"),
  photoSelect: /** @type {HTMLButtonElement} */ ($("#photo-select")),
  photoSelection: $("#photo-selection"),
  photoSelectedCount: $("#photo-selected-count"),
  photoDownload: /** @type {HTMLButtonElement} */ ($("#photo-download")),
  photoZip: /** @type {HTMLButtonElement} */ ($("#photo-zip")),
  photoCancel: /** @type {HTMLButtonElement} */ ($("#photo-cancel")),
};

const SUN = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="4.5"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M19 5l-1.5 1.5M6.5 17.5L5 19"/></svg>';
const MOON = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 13A8.5 8.5 0 1 1 11 3a6.5 6.5 0 0 0 10 10z"/></svg>';

/** @type {ReturnType<typeof setTimeout> | null} */
let toastTimer = null;
/** @type {ReturnType<typeof setTimeout> | null} */
let historyTimer = null;

const appNow = () => (window.__XLS_NOW ? new Date(window.__XLS_NOW) : new Date());

/** @returns {string[]} */
function getHistory() {
  try { return JSON.parse(localStorage.getItem(HISTORY_KEY) || "[]"); } catch { return []; }
}

/** @param {string[]} items */
const setHistory = (items) => localStorage.setItem(HISTORY_KEY, JSON.stringify(items));

function renderHistory() {
  const items = getHistory();
  els.history.innerHTML = items.length
    ? '<div class="h-lbl">recent<span class="clr" id="h-clear">clear</span></div>' +
      items.map((q) => `<div class="h-item" data-q="${escapeHTML(q)}"><svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M12 7v5l3 2"/><circle cx="12" cy="12" r="9"/></svg><span>${escapeHTML(q)}</span><span class="x" data-del="${escapeHTML(q)}">✕</span></div>`).join("")
    : "";
}

function maybeShowHistory() {
  if (document.activeElement === els.q && !els.q.value.trim() && getHistory().length) {
    renderHistory();
    els.history.classList.add("show");
  } else {
    els.history.classList.remove("show");
  }
}

/** @param {"light" | "dark"} theme */
function applyTheme(theme) {
  document.documentElement.setAttribute("data-theme", theme);
  els.theme.innerHTML = theme === "dark" ? MOON : SUN;
  localStorage.setItem(THEME_KEY, theme);
  try { chrome.storage.local.set({ [THEME_KEY]: theme }); } catch (_) {}
}

function updateSyncButtons() {
  const syncButton = $("#open-likes");
  const empty = appState.allLikes.length === 0;
  const running = Boolean(appState.syncState.running);
  if (running && els.clearDialog.open) els.clearDialog.close();
  $("#export-wrap").style.display = empty ? "none" : "";
  $(".filters").style.display = empty ? "none" : "";
  syncButton.textContent = running ? "stop" : "sync";
  syncButton.title = running ? "Stop sync" : "Sync likes";
  exporter.setDisabled(running);
  els.exportButton.title = running ? "Syncing…" : "Data";
}

function updateStatus() {
  const localCount = appState.mode === "photos"
    ? `${photos.hasItems ? photos.itemCount : 0} photos`
    : `${appState.allLikes.length} liked`;
  if (appState.syncState.running) {
    els.status.textContent = appState.syncState.message || "Syncing…";
  } else if (appState.syncState.error) {
    els.status.textContent = appState.syncState.error;
  } else if (appState.syncState.done && appState.syncState.message) {
    els.status.textContent = `${localCount} · ${appState.syncState.message}`;
  } else {
    els.status.textContent = localCount;
  }
  els.status.closest(".sb-status")?.classList.toggle("is-syncing", Boolean(appState.syncState.running));
  updateSyncButtons();
  sync.scheduleReconcile();
}

function updateCount() {
  if (!appState.q) {
    els.count.textContent = "";
    els.count.style.display = "none";
    return;
  }
  els.count.innerHTML = appState.mode === "photos"
    ? `<b>${photos.itemCount}</b> photos`
    : `<b>${appState.active >= 0 ? appState.active + 1 : 0}</b> / ${appState.view.length}`;
  els.count.style.display = "";
}

/** @param {string} message */
function showToast(message) {
  els.toastText.textContent = message;
  els.toast.classList.add("show");
  if (toastTimer !== null) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => els.toast.classList.remove("show"), 1600);
}

/** @param {import("./core/likes.js").LikeView | import("./core/likes.js").MediaSourceView} tweet */
function openTweet(tweet) {
  if (!tweet?.url) return;
  setHistory(addHistory(getHistory(), appState.q));
  chrome.tabs.create({ url: tweet.url, active: true });
}

/** @param {import("./core/likes.js").LikeView} tweet */
function openAuthor(tweet) {
  const url = authorProfileUrl(tweet?.author?.handle);
  if (!url) return;
  setHistory(addHistory(getHistory(), appState.q));
  chrome.tabs.create({ url, active: true });
}

/**
 * @param {import("./core/likes.js").LikeView} tweet
 * @param {HTMLElement} button
 */
function copyLink(tweet, button) {
  const done = () => {
    button.classList.add("ok");
    button.textContent = "✓ copied";
    showToast("Link copied");
    setTimeout(() => {
      button.classList.remove("ok");
      button.textContent = "⧉ copy link";
    }, 1400);
  };
  if (navigator.clipboard?.writeText) navigator.clipboard.writeText(tweet.url).then(done, done);
  else done();
}

function renderEmptyState() {
  els.results.style.display = "none";
  els.gallery.hidden = true;
  photos.clear();
  if (appState.mode === "photos" && appState.allLikes.length) {
    els.empty.innerHTML = Number(appState.indexState.indexVersion || 0) < INDEX_VERSION
      ? '<div class="empty"><div class="big">Photos need indexing</div><p>Run sync once to index photos.</p></div>'
      : appState.q
      ? `<div class="empty"><div class="big">No matching photos</div><p><span class="q">"${escapeHTML(appState.q)}"</span></p></div>`
      : '<div class="empty"><div class="big">No photos</div></div>';
    return;
  }
  posts.clear();
  els.empty.innerHTML = appState.allLikes.length
    ? `<div class="empty"><div class="big">No matches</div><p><span class="q">"${escapeHTML(appState.q)}"</span></p></div>`
    : '<div class="empty"><div class="big">No likes indexed yet</div><p>Open <a href="https://x.com/i/history/likes" target="_blank" rel="noreferrer">X Likes</a>, then click <b>sync</b>.</p></div>';
}

function renderCurrentMode(resetScroll = true) {
  rebuildView();
  photos.rebuild();
  document.body.dataset.mode = appState.mode;
  updateStatus();
  updateCount();
  const rendered = appState.mode === "photos" ? photos.render(resetScroll) : posts.render(resetScroll);
  if (!rendered) renderEmptyState();
}

/**
 * @param {import("./core/likes.js").LikeIndex} index
 * @param {boolean} [resetScroll]
 */
function applyIndex(index, resetScroll = true) {
  if (!photos.isDownloading) photos.cancelSelection();
  if (els.clearDialog.open) els.clearDialog.close();
  applyIndexModel(index);
  renderCurrentMode(resetScroll);
}

const posts = createPostsController({ state: appState, els, appNow, updateCount, openTweet, openAuthor, copyLink });
const exporter = createExportController({
  state: appState,
  els: { wrap: els.exportWrap, button: els.exportButton, menu: els.exportMenu },
  showToast,
});
const photos = createPhotosController({
  state: appState,
  els,
  appNow,
  openTweet,
  downloadPhotos: exporter.downloadPhotos,
  exportPhotos: exporter.exportPhotos,
});
const sync = createSyncController({
  state: appState,
  showToast,
  updateStatus,
  applyIndex,
  renderCurrentMode,
});

function wireEvents() {
  $("#full-sync").addEventListener("click", () => {
    exporter.closeMenu(true);
    void sync.startFull();
  });
  $("#clear-posts").addEventListener("click", () => {
    exporter.closeMenu(true);
    const count = appState.allLikes.length;
    $("#clear-title").textContent = `Clear ${count.toLocaleString()} local ${count === 1 ? "post" : "posts"}?`;
    els.clearDialog.returnValue = "";
    els.clearDialog.showModal();
  });
  els.clearDialog.addEventListener("close", () => {
    if (els.clearDialog.returnValue === "clear") void sync.clearLocalPosts();
  });
  els.theme.addEventListener("click", () => {
    applyTheme(document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark");
  });

  els.q.addEventListener("input", () => {
    photos.cancelSelection();
    appState.q = els.q.value.trim();
    appState.active = -1;
    renderCurrentMode(true);
    maybeShowHistory();
    if (historyTimer !== null) clearTimeout(historyTimer);
    historyTimer = setTimeout(() => {
      if (appState.q.length >= 2 && appState.view.length) setHistory(addHistory(getHistory(), appState.q));
    }, 1100);
  });
  els.q.addEventListener("focus", maybeShowHistory);
  els.q.addEventListener("blur", () => setTimeout(() => els.history.classList.remove("show"), 150));

  els.history.addEventListener("mousedown", (event) => {
    const target = event.target instanceof Element ? event.target : null;
    if (!target) return;
    const del = target.closest("[data-del]");
    if (del) {
      event.preventDefault();
      setHistory(removeHistory(getHistory(), del.getAttribute("data-del") || ""));
      renderHistory();
      return;
    }
    if (target.id === "h-clear") {
      event.preventDefault();
      setHistory([]);
      maybeShowHistory();
      return;
    }
    const item = target.closest(".h-item");
    if (!item) return;
    event.preventDefault();
    photos.cancelSelection();
    els.q.value = item.getAttribute("data-q") || "";
    appState.q = els.q.value;
    appState.active = -1;
    els.history.classList.remove("show");
    renderCurrentMode(true);
    els.q.focus();
  });

  document.addEventListener("keydown", (event) => {
    if (event.defaultPrevented || event.isComposing || els.clearDialog.open) return;
    if (photos.isOpen) {
      if (event.key === "Escape") { event.preventDefault(); photos.close(); }
      else if (event.key === "ArrowLeft") { event.preventDefault(); photos.move(-1); }
      else if (event.key === "ArrowRight") { event.preventDefault(); photos.move(1); }
      return;
    }
    if (event.key === "/" && document.activeElement !== els.q) {
      event.preventDefault();
      els.q.focus();
      els.q.select();
      return;
    }
    if (event.key === "Escape") {
      if (els.history.classList.contains("show")) { els.history.classList.remove("show"); event.preventDefault(); return; }
      if (!els.photoSelection.hidden) { photos.cancelSelection(); event.preventDefault(); return; }
      if (!els.q.value) return;
      event.preventDefault();
      photos.cancelSelection();
      els.q.value = "";
      appState.q = "";
      appState.active = -1;
      renderCurrentMode(true);
      return;
    }
    if (event.target instanceof Element && event.target.closest("#export-wrap")) return;
    if (appState.mode !== "posts") return;
    if (event.key === "ArrowDown") { event.preventDefault(); posts.move(1); }
    else if (event.key === "ArrowUp") { event.preventDefault(); posts.move(-1); }
    else if (event.key === "Enter") {
      if ((event.metaKey || event.ctrlKey) && appState.active >= 0) openTweet(appState.view[appState.active]);
      else if (event.target instanceof Element && event.target.closest("a[href]")) return;
      else { event.preventDefault(); posts.move(1); }
    }
  });

  els.sort.addEventListener("click", (event) => {
    const button = event.target instanceof Element ? event.target.closest("button") : null;
    const sort = button?.dataset.sort;
    if (sort !== "newest" && sort !== "oldest" && sort !== "author") return;
    photos.cancelSelection();
    appState.sort = sort;
    [...els.sort.children].forEach((item) => item.setAttribute("aria-pressed", String(item === button)));
    invalidatePipelineCache();
    renderCurrentMode(true);
  });

  els.viewMode.addEventListener("click", (event) => {
    const button = event.target instanceof Element ? event.target.closest("button[data-mode]") : null;
    const mode = button instanceof HTMLElement ? button.dataset.mode : "";
    if ((mode !== "posts" && mode !== "photos") || mode === appState.mode) return;
    photos.cancelSelection();
    appState.mode = mode;
    appState.active = -1;
    [...els.viewMode.children].forEach((item) => item.setAttribute("aria-pressed", String(item === button)));
    photos.close();
    renderCurrentMode(true);
  });

  els.feedScroll.addEventListener("scroll", () => {
    if (appState.mode === "photos") photos.onScroll();
    else posts.schedulePaint();
  });
  $("#open-likes").addEventListener("click", sync.toggle);
  chrome.storage.onChanged.addListener(sync.onStorageChanged);
  window.addEventListener("pagehide", sync.dispose);
}

applyTheme(localStorage.getItem(THEME_KEY) === "light" ? "light" : "dark");
wireEvents();
sync.loadIndex();
sync.loadIndexState();
sync.refresh();

window.__feedApp = {
  state: appState,
  get allLikes() { return appState.allLikes; },
  get view() { return appState.view; },
  load: sync.loadIndex,
  render: renderCurrentMode,
  RENDER_DEBOUNCE_MS,
  INDEX_REFRESH_MS: sync.INDEX_REFRESH_MS,
  SYNC_RECONCILE_MS: sync.SYNC_RECONCILE_MS,
  GALLERY_BATCH_SIZE: photos.GALLERY_BATCH_SIZE,
};
