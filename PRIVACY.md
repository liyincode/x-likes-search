# Privacy Policy — Favs (Likes Finder for X)

Last updated: 2026-12-24

## Overview

Favs — Likes Finder for X ("Favs") is a local-first Chrome extension that helps you index, search, and browse your own liked posts and liked photos from X (formerly Twitter). The extension operates entirely inside your browser and has no backend server.

## What Data Is Processed Locally

To provide its core search and photo gallery features, the extension processes and stores the following data **exclusively on your local device**:

1. **Liked post data**: Post ID, post text, publication timestamp, author display name, author handle, profile image URL, post URL, public like/repost counts, and photo image URLs with alt text from your own X Likes timeline.
2. **X Likes request template**: The URL and request headers observed locally when you open your X Likes page (`x.com/i/history/likes`), used solely to fetch additional pages of your own Likes timeline directly from X on your behalf when you click **sync**.
3. **Local preferences**: Your light/dark theme selection and recent search terms inside the extension page.

## How Data Is Stored

All indexed posts, request templates, and preferences are stored locally on your device using your browser's local extension storage.

- We do **not** use `chrome.storage.sync` or cloud synchronization.
- We do **not** operate any remote server or database.
- Your data is never uploaded to the developer or any third party.

## Network Requests

When you use the extension, your browser communicates directly only with X's official domains:

- `https://x.com/*` and `https://twitter.com/*`: To sync your own Likes timeline when you trigger a sync.
- X image CDN URLs (e.g., `pbs.twimg.com`): To render author avatars and liked photos in the extension interface, and to save original photo files to your local Downloads folder when you explicitly click download.

The extension does **not** include analytics, telemetry, tracking pixels, crash reporters, or advertising scripts.

## Data Sharing and Limited Use

- We do **not** collect, transmit, sell, rent, or transfer your data to any third party.
- Your data is never used for advertising, profiling, creditworthiness, or any purpose unrelated to the extension's single purpose of searching and browsing your liked posts and photos.

## Data Retention and Deletion

Your indexed data remains on your device for as long as you choose to keep it. You have full control at any time:

- **Export your data**: Use **data → Export CSV** or **data → Export JSON** inside the extension page.
- **Delete indexed posts**: Use **data → Clear local posts…** inside the extension page.
- **Remove all extension data**: Uninstall the extension from `chrome://extensions` to delete all local extension storage.

## Changes to This Policy

If the extension's data handling practices ever change, this policy will be updated in the repository with a new "Last updated" date before any corresponding update is released.

## Contact

For privacy questions or support requests, please open an issue at:
https://github.com/liyincode/x-likes-search/issues
