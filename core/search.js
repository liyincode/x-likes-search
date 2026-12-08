import { escapeHTML } from "./format.js";

/** @typedef {import("./likes.js").LikeView} LikeView */
/** @typedef {"newest" | "oldest" | "author"} SortMode */

/** @param {string} query */
function words(query) {
  return String(query || "").trim().toLowerCase().split(/\s+/).filter(Boolean);
}

/** @param {LikeView} tweet */
function haystack(tweet) {
  return tweet.searchHay ||
    `${tweet.text || ""} ${tweet.author?.name || ""} ${tweet.author?.handle || ""}`.toLowerCase();
}

/** @param {LikeView} tweet */
function timeOf(tweet) {
  return tweet.dateMs ?? (Date.parse(tweet.date || "") || 0);
}

/**
 * @param {LikeView} tweet
 * @param {string} query
 */
export function matches(tweet, query) {
  const terms = words(query);
  if (!terms.length) return true;
  const hay = haystack(tweet);
  return terms.every((term) => hay.includes(term));
}

/**
 * @param {LikeView[]} list
 * @param {string} query
 */
export function filterLikes(list, query) {
  const terms = words(query);
  if (!terms.length) return list;
  const out = [];
  for (let i = 0; i < list.length; i += 1) {
    const hay = haystack(list[i]);
    let ok = true;
    for (let j = 0; j < terms.length; j += 1) {
      if (!hay.includes(terms[j])) {
        ok = false;
        break;
      }
    }
    if (ok) out.push(list[i]);
  }
  return out;
}

/**
 * @param {LikeView[]} list
 * @param {string} query
 */
export function countMatches(list, query) {
  return filterLikes(list, query).length;
}

let cachedHighlightQuery = "";
/** @type {RegExp | null} */
let cachedHighlightPattern = null;

/**
 * @param {unknown} text
 * @param {string} query
 */
export function highlight(text, query) {
  const raw = String(text ?? "");
  const q = String(query || "").trim();
  if (!q) return escapeHTML(raw);
  if (q !== cachedHighlightQuery) {
    cachedHighlightQuery = q;
    const terms = words(q).sort((a, b) => b.length - a.length);
    cachedHighlightPattern = terms.length
      ? new RegExp(`(${terms.map((t) => t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")).join("|")})`, "gi")
      : null;
  }
  return cachedHighlightPattern
    ? escapeHTML(raw).replace(cachedHighlightPattern, "<mark>$1</mark>")
    : escapeHTML(raw);
}

/**
 * @param {LikeView[]} list
 * @param {SortMode} mode
 */
export function sortList(list, mode) {
  const out = list.slice();
  if (mode === "oldest") {
    out.sort((a, b) => timeOf(a) - timeOf(b));
  } else if (mode === "author") {
    out.sort((a, b) => (a.author.name || "").localeCompare(b.author.name || "") || timeOf(b) - timeOf(a));
  } else {
    out.sort((a, b) => timeOf(b) - timeOf(a));
  }
  return out;
}

/**
 * @param {LikeView[]} all
 * @param {SortMode} [sort]
 */
export function pipeline(all, sort = "newest") {
  return sortList(all, sort);
}

/**
 * @param {string[]} existing
 * @param {string} query
 */
export function addHistory(existing, query) {
  const value = String(query || "").trim();
  if (value.length < 2) return existing.slice();
  const lower = value.toLowerCase();
  return [value, ...existing.filter((item) => item.toLowerCase() !== lower)].slice(0, 6);
}

/**
 * @param {string[]} existing
 * @param {string} query
 */
export function removeHistory(existing, query) {
  return existing.filter((item) => item !== query);
}
