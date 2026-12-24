import { FEED_MESSAGE_SOURCE } from "../core/constants.js";

/**
 * Focus an already-open feed tab or open a new one without requiring the broad `tabs` permission.
 * @param {{
 *   runtime: Pick<typeof chrome.runtime, "getContexts">,
 *   tabs: Pick<typeof chrome.tabs, "create" | "update">,
 *   windows: Pick<typeof chrome.windows, "update">,
 *   feedUrl: string,
 * }} options
 */
export async function openOrFocusFeed({ runtime, tabs, windows, feedUrl }) {
  const contexts = await runtime.getContexts({
    contextTypes: ["TAB"],
    documentUrls: [feedUrl],
  });
  const existing = contexts.find((ctx) => typeof ctx.tabId === "number" && ctx.tabId >= 0);
  if (existing && typeof existing.tabId === "number") {
    await tabs.update(existing.tabId, { active: true });
    if (typeof existing.windowId === "number" && existing.windowId >= 0) {
      await windows.update(existing.windowId, { focused: true });
    }
    return;
  }
  await tabs.create({ url: feedUrl });
}

/**
 * @param {Pick<typeof chrome.runtime, "onMessage" | "getURL">} runtime
 * @param {ReturnType<import("./sync.js").createSyncEngine>} engine
 */
export function registerRuntimeMessages(runtime, engine) {
  runtime.onMessage.addListener((msg, sender, sendResponse) => {
    if (!msg || msg.source !== FEED_MESSAGE_SOURCE) return false;
    if (msg.type === "START_SYNC") {
      engine.startSync({ full: Boolean(msg.full) }).then(sendResponse);
      return true;
    }
    if (msg.type === "CLEAR_LOCAL_POSTS") {
      if (sender.url !== runtime.getURL("feed.html")) return false;
      engine.clearLocalPosts().then(sendResponse);
      return true;
    }
    if (msg.type === "STOP_SYNC") {
      engine.stopSync();
      sendResponse({ ok: true });
      return false;
    }
    if (msg.type === "SYNC_STATUS") {
      engine.getStatus().then(sendResponse);
      return true;
    }
    return false;
  });
}
