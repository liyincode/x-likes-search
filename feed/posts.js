import { avatarColors, escapeHTML, fullDate, initials, relativeDate } from "../core/format.js";
import { authorProfileUrl } from "../core/likes.js";
import { highlight } from "../core/search.js";
import { buildRowOffsets, ROW_ACTIVE_EXPANDED, ROW_COLLAPSED, visibleRange } from "../core/virtual-list.js";

/** @typedef {import("../core/likes.js").LikeView} LikeView */
/** @typedef {typeof import("./state.js").appState} AppState */

/**
 * @param {{
 *   state: AppState,
 *   els: { feedScroll: HTMLElement, results: HTMLElement, gallery: HTMLElement, empty: HTMLElement },
 *   appNow(): Date,
 *   updateCount(): void,
 *   openTweet(tweet: LikeView): void,
 *   openAuthor(tweet: LikeView): void,
 *   copyLink(tweet: LikeView, button: HTMLElement): void,
 * }} options
 */
export function createPostsController({ state, els, appNow, updateCount, openTweet, openAuthor, copyLink }) {
  let paintRaf = 0;
  /** @type {import("../core/virtual-list.js").RowLayout} */
  let rowLayout = { tops: [], heights: [], totalHeight: 0 };
  /** @type {HTMLElement | null} */
  let virtualSpacer = null;
  /** @type {HTMLElement | null} */
  let virtualWindow = null;
  let resultsWired = false;
  let activeRowHeight = ROW_ACTIVE_EXPANDED;
  /** @type {string | null} */
  let activeRowHeightId = null;

  /**
   * @param {LikeView} tweet
   * @param {number} index
   */
  function rowHTML(tweet, index) {
    const colors = avatarColors(tweet.author.hue);
    const img = tweet.author.avatar ? `<img src="${escapeHTML(tweet.author.avatar)}" alt="" referrerpolicy="no-referrer" />` : "";
    const profileUrl = authorProfileUrl(tweet.author.handle);
    const cleanHandle = tweet.author.handle.trim().replace(/^@+/, "");
    const avatarStyle = `background:linear-gradient(135deg,${colors.bg},${colors.bg2})`;
    const avatarLabel = cleanHandle ? `Open @${cleanHandle} on X` : "";
    const avatar = profileUrl
      ? `<a class="av" href="${escapeHTML(profileUrl)}" target="_blank" rel="noopener noreferrer" aria-label="${escapeHTML(avatarLabel)}" title="${escapeHTML(avatarLabel)}" style="${avatarStyle}">${img}<span class="av-fallback" aria-hidden="true">${initials(tweet.author.name)}</span></a>`
      : `<div class="av" style="${avatarStyle}">${img}<span class="av-fallback">${initials(tweet.author.name)}</span></div>`;
    const stats = tweet.stats
      ? `<span class="stats">${Number.isFinite(tweet.stats.likes) ? `<span>♡ ${tweet.stats.likes}</span>` : ""}${Number.isFinite(tweet.stats.reposts) ? `<span>⇄ ${tweet.stats.reposts}</span>` : ""}</span>`
      : "";
    return `<div class="row${index === state.active ? " active" : ""}" data-i="${index}" data-id="${escapeHTML(tweet.tweetId)}">
      ${avatar}
      <div class="meta">
        <div class="line1"><span class="nm">${highlight(tweet.author.name, state.q)}</span><span class="hd">@${highlight(tweet.author.handle, state.q)}</span></div>
        <div class="snip">${highlight(tweet.text, state.q) || '<span style="opacity:.55">(no text)</span>'}</div>
        <div class="expand"><div class="row-actions">${stats}<span style="flex:1"></span><button class="mini copy-btn">⧉ copy link</button><button class="mini primary open-btn">open on X ↗</button></div></div>
      </div>
      <div class="when" title="${escapeHTML(fullDate(tweet.date))}">${relativeDate(tweet.date, appNow())}</div>
    </div>`;
  }

  function ensureVirtualDOM() {
    if (virtualSpacer && virtualWindow && els.results.contains(virtualSpacer)) return;
    els.results.innerHTML = '<div class="virtual-spacer" aria-hidden="true"></div><div class="virtual-window"></div>';
    virtualSpacer = /** @type {HTMLElement} */ (els.results.querySelector(".virtual-spacer"));
    virtualWindow = /** @type {HTMLElement} */ (els.results.querySelector(".virtual-window"));
    if (resultsWired) return;
    resultsWired = true;
    els.results.addEventListener("error", (e) => {
      if (e.target instanceof Element && e.target.tagName === "IMG") e.target.remove();
    }, true);
    els.results.addEventListener("click", (e) => {
      const target = e.target instanceof Element ? e.target : null;
      const row = target?.closest(".row");
      if (!(row instanceof HTMLElement)) return;
      const idx = Number(row.dataset.i);
      const avatarLink = target?.closest("a.av");
      if (avatarLink) {
        e.stopPropagation();
        if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
          e.preventDefault();
          openAuthor(state.view[idx]);
        }
        return;
      }
      const openBtn = target?.closest(".open-btn");
      if (openBtn) { e.stopPropagation(); openTweet(state.view[idx]); return; }
      const copyBtn = target?.closest(".copy-btn");
      if (copyBtn instanceof HTMLElement) { e.stopPropagation(); copyLink(state.view[idx], copyBtn); return; }
      setActive(state.active === idx ? -1 : idx, false);
    });
    els.results.addEventListener("dblclick", (e) => {
      const target = e.target instanceof Element ? e.target : null;
      if (target?.closest("a.av")) return;
      const row = target?.closest(".row");
      if (row instanceof HTMLElement) openTweet(state.view[Number(row.dataset.i)]);
    });
  }

  function rebuildRowLayout() {
    const id = state.active >= 0 ? state.view[state.active]?.tweetId || String(state.active) : null;
    if (id !== activeRowHeightId) {
      activeRowHeightId = id;
      activeRowHeight = ROW_ACTIVE_EXPANDED;
    }
    rowLayout = buildRowOffsets(state.view.length, state.active, ROW_COLLAPSED, activeRowHeight);
    if (virtualSpacer) virtualSpacer.style.height = `${rowLayout.totalHeight}px`;
  }

  function listViewport() {
    if (!els.feedScroll || !els.results) return { scrollTop: 0, vh: 400 };
    const scrollRect = els.feedScroll.getBoundingClientRect();
    const resultsRect = els.results.getBoundingClientRect();
    const scrollTop = Math.max(0, els.feedScroll.scrollTop - els.results.offsetTop);
    const vh = Math.max(120, Math.min(resultsRect.bottom, scrollRect.bottom) - Math.max(resultsRect.top, scrollRect.top));
    return { scrollTop, vh };
  }

  /** @param {boolean} resetScroll */
  function paint(resetScroll) {
    if (state.mode !== "posts" || !state.view.length || !virtualWindow) return;
    rebuildRowLayout();
    if (resetScroll) els.feedScroll.scrollTop = els.results.offsetTop;
    const { scrollTop, vh } = listViewport();
    const { start, end } = visibleRange(scrollTop, vh, rowLayout);
    if (end < start) {
      virtualWindow.innerHTML = "";
      virtualWindow.style.transform = "translateY(0)";
      return;
    }
    const parts = [];
    for (let i = start; i <= end; i += 1) parts.push(rowHTML(state.view[i], i));
    virtualWindow.style.transform = `translateY(${rowLayout.tops[start]}px)`;
    virtualWindow.innerHTML = parts.join("");
    const activeRow = virtualWindow.querySelector(".row.active");
    if (activeRow) {
      const measured = Math.max(ROW_ACTIVE_EXPANDED, Math.ceil(activeRow.getBoundingClientRect().height));
      if (Math.abs(measured - activeRowHeight) > 1) {
        activeRowHeight = measured;
        rebuildRowLayout();
      }
    }
  }

  /**
   * @param {number} index
   * @param {boolean} scroll
   */
  function setActive(index, scroll) {
    if (state.mode !== "posts") return;
    state.active = index;
    if (!state.view.length) return;
    paint(false);
    updateCount();
    if (!scroll || state.active < 0) return;
    const rowTop = rowLayout.tops[state.active];
    const rowHeight = rowLayout.heights[state.active];
    const resultsTop = els.results.offsetTop;
    const { scrollTop: listTop, vh } = listViewport();
    const margin = 80;
    if (rowTop < listTop + margin) els.feedScroll.scrollTop = Math.max(0, resultsTop + rowTop - margin);
    else if (rowTop + rowHeight > listTop + vh - margin) els.feedScroll.scrollTop = resultsTop + rowTop + rowHeight - vh + margin;
  }

  /** @param {number} delta */
  function move(delta) {
    if (state.mode !== "posts" || !state.view.length) return;
    const len = state.view.length;
    setActive(state.active < 0 ? 0 : (state.active + delta + len) % len, true);
  }

  /** @param {boolean} resetScroll */
  function render(resetScroll) {
    els.gallery.hidden = true;
    if (!state.view.length) return false;
    els.empty.innerHTML = "";
    els.results.style.display = "";
    ensureVirtualDOM();
    paint(resetScroll);
    return true;
  }

  function clear() {
    els.results.innerHTML = "";
    virtualSpacer = null;
    virtualWindow = null;
  }

  function schedulePaint() {
    if (state.mode !== "posts") return;
    cancelAnimationFrame(paintRaf);
    paintRaf = requestAnimationFrame(() => paint(false));
  }

  window.addEventListener("resize", schedulePaint);
  return { clear, move, render, schedulePaint };
}
