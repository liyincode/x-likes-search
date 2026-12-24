// Content script: injects inject.js at document_start and persists captured template / live unlikes.

(() => {
  const STORAGE_KEY = "x_likes_index";
  const STATE_KEY = "x_likes_state";
  const TEMPLATE_KEY = "x_likes_template";

  function alive() {
    try {
      return Boolean(chrome.runtime?.id);
    } catch (_) {
      return false;
    }
  }

  /** @param {string} tweetId */
  async function removeUnliked(tweetId) {
    if (!alive()) return;
    try {
      const data = await chrome.storage.local.get([STORAGE_KEY, STATE_KEY]);
      const index = /** @type {Record<string, unknown>} */ (data[STORAGE_KEY] || {});
      if (!Object.hasOwn(index, tweetId)) return;
      delete index[tweetId];
      const state = /** @type {Record<string, unknown>} */ (data[STATE_KEY] || {});
      await chrome.storage.local.set({
        [STORAGE_KEY]: index,
        [STATE_KEY]: { ...state, total: Object.keys(index).length },
      });
    } catch (_) {}
  }

  window.addEventListener("message", (event) => {
    if (event.source !== window || event.origin !== window.location.origin || event.data?.source !== "xls" || !alive()) return;
    if (event.data.type === "TEMPLATE_CAPTURED" && event.data.template?.url) {
      chrome.storage.local.set({ [TEMPLATE_KEY]: event.data.template }).catch(() => {});
    } else if (event.data.type === "UNLIKE_CAPTURED" && typeof event.data.tweetId === "string") {
      void removeUnliked(event.data.tweetId);
    }
  });

  try {
    const script = document.createElement("script");
    script.src = chrome.runtime.getURL("inject.js");
    script.async = false;
    (document.head || document.documentElement).appendChild(script);
    script.onload = () => script.remove();
  } catch (_) {}
})();
