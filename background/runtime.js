import { FEED_MESSAGE_SOURCE } from "../core/constants.js";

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
