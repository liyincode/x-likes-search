// Page-world hook: captures Likes GraphQL template and live UnfavoriteTweet actions.

(() => {
  if (window.__xlsInjected) return;
  window.__xlsInjected = true;

  const LIKES_RE = /\/graphql\/[^/]+\/Likes(\?|$)/;
  const UNLIKE_RE = /\/graphql\/[^/]+\/UnfavoriteTweet(\?|$)/;

  /** @param {Record<string, unknown>} payload */
  const post = (payload) => window.postMessage({ source: "xls", ...payload }, window.location.origin);

  /** @param {HeadersInit | undefined} headers */
  function headersToObj(headers) {
    /** @type {Record<string, string>} */
    const out = {};
    if (headers) new Headers(headers).forEach((v, k) => { out[k] = v; });
    return out;
  }

  /** @param {unknown} body */
  function postUnlike(body) {
    if (typeof body !== "string") return;
    try {
      const tweetId = JSON.parse(body)?.variables?.tweet_id;
      if (typeof tweetId === "string" && tweetId) post({ type: "UNLIKE_CAPTURED", tweetId });
    } catch (_) {}
  }

  const origFetch = window.fetch;
  window.fetch = function (input, init) {
    try {
      const url = input instanceof Request ? input.url : String(input);
      if (LIKES_RE.test(url)) {
        let headers = headersToObj(init?.headers);
        if (input instanceof Request && !Object.keys(headers).length) headers = headersToObj(input.headers);
        post({
          type: "TEMPLATE_CAPTURED",
          template: { url, headers, method: init?.method || (input instanceof Request ? input.method : "GET") },
        });
      } else if (UNLIKE_RE.test(url)) {
        postUnlike(init?.body);
      }
    } catch (_) {}
    return origFetch(input, init);
  };

  const OrigXHR = window.XMLHttpRequest;
  window.XMLHttpRequest = class extends OrigXHR {
    constructor() {
      super();
      /** @type {Record<string, string>} */
      const headers = {};
      let capturedUrl = "";
      let capturedMethod = "GET";
      const origOpen = this.open;
      const origSetHeader = this.setRequestHeader;
      const origSend = this.send;
      /**
       * @param {string} method
       * @param {string | URL} url
       * @param {boolean} [async]
       * @param {string | null} [user]
       * @param {string | null} [pass]
       */
      this.open = function (method, url, async = true, user = null, pass = null) {
        capturedMethod = method;
        capturedUrl = String(url);
        return origOpen.call(this, method, url, async, user, pass);
      };
      /**
       * @param {string} key
       * @param {string} value
       */
      this.setRequestHeader = function (key, value) {
        headers[key] = value;
        return origSetHeader.call(this, key, value);
      };
      /** @param {Document | XMLHttpRequestBodyInit | null} [body] */
      this.send = function (body = null) {
        try {
          if (LIKES_RE.test(capturedUrl)) {
            post({ type: "TEMPLATE_CAPTURED", template: { url: capturedUrl, headers: { ...headers }, method: capturedMethod } });
          } else if (UNLIKE_RE.test(capturedUrl)) {
            postUnlike(body);
          }
        } catch (_) {}
        return origSend.call(this, body);
      };
    }
  };
})();
