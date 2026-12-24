// Service worker. Two jobs:
//   1. Clicking the extension icon opens (or focuses) feed.html.
//   2. Runs the Likes sync entirely here — no x.com tab required. It replays the
//      captured GraphQL request with `fetch(..., { credentials: "include" })`;
//      because the extension has host_permissions for x.com, the browser sends
//      the user's cookies, and the captured `x-csrf-token`/bearer headers make
//      the request authenticate exactly like the page's own call. This survives
//      navigation/redirects and works from the feed page with no live likes tab.

import { openOrFocusFeed, registerRuntimeMessages } from "./background/runtime.js";
import { createSyncEngine } from "./background/sync.js";

const FEED_URL = chrome.runtime.getURL("feed.html");
const syncEngine = createSyncEngine({
  storage: chrome.storage.local,
  fetchImpl: fetch.bind(globalThis),
});

// ---- Toolbar click → open/focus the feed ----
chrome.action.onClicked.addListener(async () => {
  await openOrFocusFeed({
    runtime: chrome.runtime,
    tabs: chrome.tabs,
    windows: chrome.windows,
    feedUrl: FEED_URL,
  });
});

registerRuntimeMessages(chrome.runtime, syncEngine);
