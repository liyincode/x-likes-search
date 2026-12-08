import {
  INDEX_VERSION,
  STATE_KEY,
  STORAGE_KEY,
  SYNC_KEY,
  TEMPLATE_KEY,
} from "../core/constants.js";
import { mergeLikes } from "../core/likes.js";
import { setStorageRequired } from "../core/storage.js";
import { parseLikesResponse } from "../core/x-likes-parser.js";

/** @typedef {import("../core/likes.js").LikeIndex} LikeIndex */
/** @typedef {{ url: string, headers?: Record<string, string>, method?: string }} RequestTemplate */
/** @typedef {{ completed?: boolean, indexVersion?: number, [key: string]: unknown }} IndexState */
/** @typedef {{ running?: boolean, done?: boolean, complete?: boolean, error?: string | null, message?: string, [key: string]: unknown }} SyncState */
/** @typedef {{ get(keys: string | string[]): Promise<Record<string, unknown>>, set(items: Record<string, unknown>): Promise<void> }} SyncStorage */
/**
 * @typedef {{
 *   storage: SyncStorage,
 *   fetchImpl: typeof fetch,
 *   now?: () => number,
 *   logger?: Pick<Console, "debug" | "error" | "warn">,
 *   setTimeoutImpl?: (handler: () => void, timeout: number) => number,
 *   clearTimeoutImpl?: (id: number) => void,
 *   retryBackoff?: number[],
 *   fetchTimeoutMs?: number,
 *   pageDelayMs?: number,
 *   tailConfirmDelayMs?: number,
 * }} SyncDependencies
 */

const SKIP_HEADERS = new Set([
  "host", "cookie", "content-length", "accept-encoding",
  "connection", "user-agent", "origin", "referer",
]);
const INDEX_FLUSH_PAGES = 5;

/** @param {Record<string, string>} headers */
function sanitizeHeaders(headers) {
  /** @type {Record<string, string>} */
  const out = {};
  for (const [k, v] of Object.entries(headers || {})) {
    if (!SKIP_HEADERS.has(k.toLowerCase())) out[k] = v;
  }
  return out;
}

/** @param {SyncDependencies} deps */
export function createSyncEngine(deps) {
  const {
    storage,
    fetchImpl,
    now = Date.now,
    logger = console,
    setTimeoutImpl = setTimeout,
    clearTimeoutImpl = clearTimeout,
    retryBackoff = [2000, 5000, 10000, 20000],
    fetchTimeoutMs = 30000,
    pageDelayMs = 700,
    tailConfirmDelayMs = 1000,
  } = deps;

  let syncing = false;
  let clearing = false;
  let stopRequested = false;
  /** @type {SyncState | null} */
  let liveSyncState = null;
  /** @type {AbortController | null} */
  let activeController = null;

  /** @param {number} ms */
  const sleep = (ms) => new Promise((r) => setTimeoutImpl(() => r(undefined), ms));

  /** @param {number} ms */
  async function interruptibleSleep(ms) {
    for (let waited = 0; waited < ms && !stopRequested; waited += 500) {
      await sleep(Math.min(500, ms - waited));
    }
  }

  /** @param {SyncState} patch */
  async function setSyncState(patch) {
    const base = liveSyncState || /** @type {SyncState} */ ((await storage.get(SYNC_KEY))[SYNC_KEY] || {});
    liveSyncState = { ...base, ...patch };
    await setStorageRequired(storage, { [SYNC_KEY]: liveSyncState });
    return liveSyncState;
  }

  async function markIncomplete() {
    const prev = /** @type {IndexState} */ ((await storage.get(STATE_KEY))[STATE_KEY] || {});
    await setStorageRequired(storage, { [STATE_KEY]: { ...prev, completed: false } });
  }

  /** @param {unknown} error */
  async function reportFailure(error) {
    const message = String(error instanceof Error ? error.message : error || "Sync failed.");
    liveSyncState = { ...(liveSyncState || {}), running: false, done: true, complete: false, error: message, message };
    try { await markIncomplete(); } catch (e) { logger.error("Could not mark sync incomplete.", e); }
    try { await storage.set({ [SYNC_KEY]: liveSyncState }); } catch (e) { logger.error("Could not persist sync error.", e); }
  }

  /**
   * @param {string} requestUrl
   * @param {string} method
   * @param {Record<string, string>} headers
   * @param {number} pageNum
   * @returns {Promise<Record<string, unknown>>}
   */
  async function fetchPage(requestUrl, method, headers, pageNum) {
    for (let attempt = 0; ; attempt += 1) {
      if (stopRequested) throw new Error("stopped");
      const controller = new AbortController();
      activeController = controller;
      const timeoutId = setTimeoutImpl(() => controller.abort(), fetchTimeoutMs);
      /** @type {Response} */
      let res;
      let text = "";
      try {
        res = await fetchImpl(requestUrl, { method, headers, credentials: "include", signal: controller.signal });
        text = await res.text();
      } catch (caught) {
        if (stopRequested) throw new Error("stopped");
        const err = caught instanceof Error ? caught : new Error(String(caught));
        const reason = err.name === "AbortError" ? "request timed out" : `network error: ${err.message}`;
        if (attempt >= retryBackoff.length) throw new Error(reason);
        await setSyncState({ running: true, message: `Page ${pageNum + 1} · ${reason} · retry ${attempt + 1}/${retryBackoff.length}…` });
        await interruptibleSleep(retryBackoff[attempt]);
        continue;
      } finally {
        clearTimeoutImpl(timeoutId);
        if (activeController === controller) activeController = null;
      }

      /** @type {Record<string, unknown>} */
      let body;
      try { body = /** @type {Record<string, unknown>} */ (JSON.parse(text)); } catch { body = { _raw: text }; }
      if (res.ok || body?.data) return body;

      if ((res.status === 429 || res.status >= 500) && attempt < retryBackoff.length) {
        const retryAfter = Number(res.headers.get("retry-after"));
        const waitMs = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : retryBackoff[attempt];
        await setSyncState({ running: true, message: `Page ${pageNum + 1}: HTTP ${res.status} — retry ${attempt + 1}/${retryBackoff.length}…` });
        await interruptibleSleep(waitMs);
        continue;
      }
      const hint = res.status === 401 || res.status === 403 ? " — auth/template may be stale, refresh your X likes page once" : "";
      throw new Error(`HTTP ${res.status}${hint}`);
    }
  }

  /**
   * @param {RequestTemplate} template
   * @param {boolean} full
   */
  async function syncLoop(template, full) {
    let url;
    try {
      url = new URL(template.url);
    } catch {
      await setSyncState({ running: false, done: true, complete: false, error: "Bad captured URL — refresh your X likes page and try again." });
      return;
    }

    const headers = sanitizeHeaders(template.headers || {});
    const method = template.method || "GET";
    /** @type {Record<string, unknown>} */
    let variables = {};
    try { variables = /** @type {Record<string, unknown>} */ (JSON.parse(url.searchParams.get("variables") || "{}")); } catch {}
    const templateHasCursor = Object.hasOwn(variables, "cursor");
    const baseVariables = { ...variables };
    delete baseVariables.cursor;

    const stored = await storage.get([STORAGE_KEY, STATE_KEY]);
    const index = /** @type {LikeIndex} */ (stored[STORAGE_KEY] || {});
    const prevState = /** @type {IndexState} */ (stored[STATE_KEY] || {});
    const needsMediaBackfill = Number(prevState.indexVersion || 0) < INDEX_VERSION;
    let total = Object.keys(index).length;
    const incremental = !full && Boolean(prevState.completed) && !needsMediaBackfill && total > 0;

    let added = 0;
    let mediaUpdated = 0;
    let mediaFallbacks = 0;
    let removed = 0;
    let pages = 0;
    let dirtyIndex = false;
    let lastFlushPage = 0;
    /** @type {string | null} */
    let cursor = null;
    let reachedTail = false;
    let caughtUp = false;
    let repeatedCursor = false;
    let confirmingFixedPoint = false;
    const seenTweetIds = new Set();

    liveSyncState = {
      running: true, done: false, complete: false, error: null,
      page: 0, added: 0, mediaUpdated: 0, removed: 0, total,
      stopped: false, startedAt: now(), checked: 0, message: "Syncing…",
    };
    await setStorageRequired(storage, { [SYNC_KEY]: liveSyncState });

    const flushIndex = async () => {
      if (!dirtyIndex) return;
      await setStorageRequired(storage, { [STORAGE_KEY]: index });
      dirtyIndex = false;
      lastFlushPage = pages;
    };

    while (!stopRequested) {
      const vars = cursor ? { ...baseVariables, cursor } : { ...baseVariables };
      url.searchParams.set("variables", JSON.stringify(vars));

      /** @type {Record<string, unknown>} */
      let body;
      try {
        body = await fetchPage(url.toString(), method, headers, pages);
      } catch (caught) {
        const err = caught instanceof Error ? caught : new Error(String(caught));
        if (err.message === "stopped") break;
        if ("code" in err && err.code === "XLS_STORAGE_WRITE") throw err;
        await flushIndex();
        if (!incremental) await markIncomplete();
        await setSyncState({ running: false, done: true, complete: false, error: `Fetch error: ${err.message}.`, page: pages, added, total });
        return;
      }

      if (body.errors && !body.data) {
        await flushIndex();
        if (!incremental) await markIncomplete();
        await setSyncState({ running: false, done: true, complete: false, error: `X returned errors: ${JSON.stringify(body.errors).slice(0, 120)}…`, page: pages, added, total });
        return;
      }

      const parsed = parseLikesResponse(body);
      const seenBefore = seenTweetIds.size;
      if (parsed.timelineFound) {
        for (const t of parsed.tweets) seenTweetIds.add(t.tweetId);
      }
      const newSeenCount = seenTweetIds.size - seenBefore;
      logger.debug("Likes sync page", {
        page: pages + 1,
        templateHasCursor,
        requestCursorPresent: Boolean(cursor),
        cursorAdvanced: Boolean(parsed.nextCursor && parsed.nextCursor !== cursor),
        instructionTypes: parsed.instructionTypes,
        rawTweetEntryCount: parsed.rawTweetEntryCount,
        parsedTweetCount: parsed.tweets.length,
        unparsedTweetEntryCount: Math.max(0, parsed.rawTweetEntryCount - parsed.tweets.length),
        newSeenCount,
        terminateDirection: parsed.terminateDirection,
      });

      if (!parsed.timelineFound) {
        await flushIndex();
        if (!incremental) await markIncomplete();
        await setSyncState({
          running: false, done: true, complete: false,
          error: "Could not find the Likes timeline in X's response. No local likes were removed.",
          page: pages, added, removed: 0, total,
        });
        return;
      }

      pages += 1;
      mediaFallbacks += parsed.mediaFallbackCount;
      const merged = mergeLikes(index, parsed.tweets, { updateMedia: needsMediaBackfill });
      if (merged.added > 0 || merged.mediaUpdated > 0) {
        added += merged.added;
        mediaUpdated += merged.mediaUpdated;
        total += merged.added;
        dirtyIndex = true;
      }
      if (dirtyIndex && (pages === 1 || pages - lastFlushPage >= INDEX_FLUSH_PAGES)) {
        await flushIndex();
      }

      await setSyncState({
        running: true, page: pages, added, mediaUpdated, checked: seenTweetIds.size, total,
        message: `Page ${pages} · ${seenTweetIds.size} checked · +${added}`,
      });

      if (incremental && parsed.tweets.length > 0 && merged.added === 0) {
        caughtUp = true;
        break;
      }
      if (!parsed.nextCursor) {
        reachedTail = true;
        break;
      }
      const emptyFixedPoint =
        parsed.nextCursor === cursor &&
        parsed.rawTweetEntryCount === 0 &&
        parsed.tweets.length === 0 &&
        newSeenCount === 0;
      if (emptyFixedPoint) {
        if (confirmingFixedPoint) {
          reachedTail = true;
          break;
        }
        confirmingFixedPoint = true;
        await setSyncState({ running: true, message: `Page ${pages} · confirming end…` });
        await interruptibleSleep(tailConfirmDelayMs);
        continue;
      }
      if (parsed.nextCursor === cursor) {
        repeatedCursor = true;
        break;
      }
      confirmingFixedPoint = false;
      cursor = parsed.nextCursor;
      await interruptibleSleep(pageDelayMs);
    }

    if (!incremental && reachedTail && !stopRequested) {
      for (const tweetId of Object.keys(index)) {
        if (seenTweetIds.has(tweetId)) continue;
        delete index[tweetId];
        removed += 1;
        dirtyIndex = true;
      }
      if (removed > 0) total = Object.keys(index).length;
    }

    await flushIndex();

    const completed = !stopRequested && (reachedTail || caughtUp);
    const nextState = { ...prevState, lastSyncAt: now(), total, completed: incremental ? true : completed };
    if (!incremental && completed && needsMediaBackfill) nextState.indexVersion = INDEX_VERSION;
    await setStorageRequired(storage, { [STATE_KEY]: nextState });
    if (mediaFallbacks > 0) logger.warn(`Used retweet media fallback for ${mediaFallbacks} liked posts.`);

    const repeatErr = "Sync stopped before reaching the end of your likes. Nothing was removed — try again in a moment.";
    const doneMessage = incremental
      ? `Done. +${added} (total ${total}).`
      : `Done. +${added}, -${removed} (total ${total}).`;

    await setSyncState({
      running: false, done: true, complete: completed,
      error: repeatedCursor ? repeatErr : null,
      page: pages, added, mediaUpdated, mediaFallbacks, removed,
      checked: seenTweetIds.size, total, stopped: stopRequested,
      message: stopRequested
        ? `Stopped. +${added} (total ${total}).`
        : completed
        ? doneMessage
        : repeatedCursor
        ? repeatErr
        : `Paused. +${added} (total ${total}).`,
    });
  }

  /** @param {{ full?: boolean }} [options] */
  async function startSync(options = {}) {
    if (clearing) return { ok: false, error: "Wait until local posts have been cleared." };
    if (syncing) return { ok: true, alreadyRunning: true };
    syncing = true;
    stopRequested = false;
    let template;
    try {
      template = /** @type {RequestTemplate | undefined} */ ((await storage.get(TEMPLATE_KEY))[TEMPLATE_KEY]);
    } catch {
      syncing = false;
      return { ok: false, error: "Could not read the saved sync request." };
    }
    if (!template?.url) {
      syncing = false;
      return {
        ok: false,
        error: "No captured request yet. Open your X likes page once (refresh it) so the extension can capture the request, then try Sync.",
      };
    }
    syncLoop(template, Boolean(options.full)).catch(reportFailure).finally(() => { syncing = false; });
    return { ok: true, started: true };
  }

  function stopSync() {
    stopRequested = true;
    activeController?.abort();
  }

  async function getStatus() {
    try {
      if (liveSyncState) return { ok: true, running: syncing, state: liveSyncState };
      const stored = /** @type {SyncState | null} */ ((await storage.get(SYNC_KEY))[SYNC_KEY] || null);
      if (liveSyncState || syncing || clearing) return { ok: true, running: syncing, state: liveSyncState };
      if (stored?.running) {
        const message = "Sync was interrupted. Start it again to continue.";
        liveSyncState = { ...stored, running: false, done: true, complete: false, error: message, message };
        try { await storage.set({ [SYNC_KEY]: liveSyncState }); } catch (e) { logger.error("Could not persist interrupted sync state.", e); }
        return { ok: true, running: false, state: liveSyncState };
      }
      liveSyncState = stored;
      return { ok: true, running: false, state: stored };
    } catch (caught) {
      const err = caught instanceof Error ? caught : new Error(String(caught));
      return { ok: false, running: syncing, state: liveSyncState, error: err.message };
    }
  }

  async function clearLocalPosts() {
    if (syncing) return { ok: false, error: "Stop sync before clearing local posts." };
    if (clearing) return { ok: false, error: "Local posts are being cleared." };
    clearing = true;
    try {
      await storage.set({ [STORAGE_KEY]: {}, [STATE_KEY]: {}, [SYNC_KEY]: {} });
      liveSyncState = {};
      return { ok: true };
    } catch {
      return { ok: false, error: "Could not clear local posts. Try again." };
    } finally {
      clearing = false;
    }
  }

  return { startSync, stopSync, getStatus, clearLocalPosts };
}
