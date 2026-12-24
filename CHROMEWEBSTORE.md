# Chrome Web Store Listing — Favs — Likes Finder for X

> Last Updated: 2026-12-24
>
> **TODO before final submission**
> 1. Fill in your developer **Publisher Name** and **Contact Email** below.
> 2. Push `PRIVACY.md` to `main` and verify the public URL loads without signing in.
> 3. Upload `store-assets/favs-v0.8.0.zip` and the graphics in `store-assets/` in the Chrome Web Store Developer Dashboard.

## Store Listing

**Extension Name** [REQUIRED]
`Favs — Likes Finder for X`

**Short Description** [REQUIRED]
Index your liked posts on X locally, then search them instantly or browse liked photos in a gallery.

**Detailed Description** [REQUIRED]
Search and browse your liked posts and liked photos from X locally in a fast, private browser tab.

FEATURES
• Instant full-text search across post text, author display names, and handles
• Sort liked posts by newest, oldest, or author name
• Click any author avatar to open their X profile directly, or expand a post to copy its link or open it on X
• Dedicated Photos view to browse every liked image in a clean grid with full-size lightbox preview
• Download individual original-size photos or batch-download selected photos directly to your Downloads folder
• Export current search results to CSV or back up your full local index to JSON
• Light and dark themes with keyboard navigation (press "/" to focus search, arrow keys to navigate)

HOW TO USE
1. Open your X Likes page at https://x.com/i/history/likes and let it load once.
2. Click the extension icon in the Chrome toolbar to open your local search page.
3. Click "sync" in the top-right corner to build your local index.
4. Search by keyword, switch between Posts and Photos, or click "sync" anytime later to stay up to date.

PRIVACY
Everything stays on your device. There is no external server, no account signup, no analytics, and no tracking. Your liked posts and search index are stored only in your browser and can be exported or cleared at any time.

PERMISSIONS
• Site access on x.com and twitter.com — Required to read your own Likes timeline when you visit your Likes page and sync new or removed likes directly with X.
• Storage and unlimited storage — Required to save your local search index reliably even if you have thousands of liked posts.
• Downloads — Required only when you explicitly click download to save original-size liked photos to your computer.

DISCLAIMER
This is an independent third-party tool and is not affiliated with, endorsed by, or officially connected to X Corp.

SUPPORT
Questions, bug reports, or feature requests: https://github.com/liyincode/x-likes-search/issues

Version 0.8.0 — Local likes search, photo gallery with original-size downloads, CSV/JSON export, and clickable author avatars.

**Category** [REQUIRED]
Productivity

**Single Purpose** [REQUIRED]
Locally indexes and searches a user's liked posts and liked photos from X in a dedicated browser tab.

**Primary Language** [REQUIRED]
English

## Graphics & Assets

| Asset | Dimensions | Status | Filename |
|-------|-----------|--------|----------|
| Store Icon [REQUIRED] | 128×128 PNG | ✅ Ready | `assets/icons/icon-128.png` |
| Screenshot 1 [REQUIRED] | 1280×800 PNG | ✅ Ready | `store-assets/screenshot-1-posts-dark.png` |
| Screenshot 2 [RECOMMENDED] | 1280×800 PNG | ✅ Ready | `store-assets/screenshot-2-search-expanded.png` |
| Screenshot 3 [RECOMMENDED] | 1280×800 PNG | ✅ Ready | `store-assets/screenshot-3-photos-gallery.png` |
| Screenshot 4 | 1280×800 PNG | ✅ Ready | `store-assets/screenshot-4-posts-light.png` |
| Small Promo Tile [RECOMMENDED] | 440×280 PNG | ✅ Ready | `store-assets/promo-small-440x280.png` |
| Marquee Promo Tile | 1400×560 PNG | ⬜ Optional | — |

### Screenshot Notes
- `screenshot-1-posts-dark.png`: Main Posts search view in dark theme showing indexed liked posts, sort controls, and clean toolbar.
- `screenshot-2-search-expanded.png`: Instant search filtering with highlighted matches and an expanded post showing engagement counts, copy link, and open on X actions.
- `screenshot-3-photos-gallery.png`: Photos gallery mode displaying liked images in a responsive grid with selection and download controls.
- `screenshot-4-posts-light.png`: Light theme Posts view showing crisp typography and local status bar.
- `promo-small-440x280.png`: Clean small promotional tile featuring the extension icon and key value proposition.

## Permissions Justification

| Permission | Type | Justification |
|------------|------|---------------|
| `storage` | permissions | Stores the user's local index of liked posts, sync state, and UI preferences inside the browser so likes can be searched offline without re-fetching. |
| `unlimitedStorage` | permissions | Allows users with thousands of liked posts to store their full local search index without hitting the default 10 MB local storage quota. |
| `downloads` | permissions | Saves original-resolution liked photos to the user's local Downloads folder (`Downloads/x-likes-search/`) only when the user explicitly clicks a download button in the Photos gallery or lightbox. |
| `https://x.com/*` | host_permissions | Needed to observe the user's Likes timeline request when they open their X Likes page and replay pagination requests directly to X on user-initiated sync, as well as remove newly unliked posts from the local index. No UI is injected into X pages and no data is sent to any third-party server. |
| `https://twitter.com/*` | host_permissions | Needed as a domain fallback for users whose browser or bookmarked links still visit legacy `twitter.com` URLs before redirecting to `x.com`. |

> Note: The broad `tabs` permission was removed in favor of `chrome.runtime.getContexts()` so the extension never requests access to general browsing history or other tabs.

## Privacy & Data Use

### Remote Code

**Are you using remote code?** No — all JavaScript, HTML, CSS, and font files are bundled inside the extension package.

### Data Collection (Chrome Web Store Disclosure Guidance)

Under Chrome Web Store definitions, "collecting" user data refers to transmitting data off the user's device to a developer server or third party. This extension **never transmits any user data off the user's device** (no developer backend, no analytics, no `chrome.storage.sync`).

- **Does the extension collect or transmit user data to the developer or third parties?** No.
- **Note for reviewers**: All liked post content and the X Likes request header template are processed and stored strictly locally in `chrome.storage.local` and are only sent back to `x.com` / `twitter.com` directly by the user's browser during user-initiated syncs.

### Data Use Certification
- [x] I do not sell or transfer user data to third parties, outside of the approved use cases
- [x] I do not use or transfer user data for purposes that are unrelated to my item's single purpose
- [x] I do not use or transfer user data to determine creditworthiness or for lending purposes

## Privacy Policy

**Privacy Policy URL** [REQUIRED]
`https://github.com/liyincode/x-likes-search/blob/main/PRIVACY.md`
*(Verify this URL returns HTTP 200 after pushing `PRIVACY.md` to `main`.)*

## Distribution

**Visibility**: Public
**Regions**: All regions

## Developer Info

**Publisher Name** [REQUIRED]
`[Fill in your Chrome Web Store publisher name]`

**Contact Email** [REQUIRED]
`[Fill in your verified developer contact email]`

**Support URL** [RECOMMENDED]
`https://github.com/liyincode/x-likes-search/issues`

**Homepage URL** [RECOMMENDED]
`https://github.com/liyincode/x-likes-search`

## Version History

| Version | Date | Changes | Status |
|---------|------|---------|--------|
| 0.8.0 | 2026-12-24 | Initial Chrome Web Store submission prep: renamed to Favs — Likes Finder for X, added clickable author avatars, removed unnecessary `tabs` permission via `runtime.getContexts`, narrowed `postMessage` origin, added privacy policy and store assets. | Draft |

## Review Notes

### Known Issues / Limitations
- Reviewers testing without an active X login will see the empty state ("No likes indexed yet") with a link to `https://x.com/i/history/likes`. To test sync end-to-end, sign in to an X account with at least one liked post, open `https://x.com/i/history/likes` once, then open the extension tab and click **sync**.
- All data and captured Likes request headers stay strictly in local browser storage and are never sent to any third-party endpoint.

### Rejection History
*(None yet)*
