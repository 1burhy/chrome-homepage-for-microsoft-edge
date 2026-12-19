# Chrome Homepage for Edge

A lightweight, fast, and privacy-focused Microsoft Edge extension that brings the clean Google Chrome New Tab experience to Edge—built with zero external libraries, no telemetry, and 100% Vanilla HTML, CSS, and JavaScript.

![Preview](screenshots/preview.png)

## Features

- **Real-Time Google Autocomplete:** Live search suggestions directly from Google with rich entity previews (thumbnails, logos, subtitles), full keyboard navigation (`↑`, `↓`, `Enter`, `Esc`), and instant URL detection.
- **Customizable Shortcuts:** Chrome-style circular shortcut grid (up to 10 shortcuts) with automatic favicon fetching, fallback initials, and easy add/edit/remove modals.
- **Dynamic Wallpapers:** Integrated Bing Daily Wallpaper gallery (last 8 days) with four background modes:
  - **Solid:** Clean dark (`#0f0f0f`) or light (`#faf9f9`) theme.
  - **Fixed:** Pin a specific wallpaper from the gallery or upload a local image from your PC.
  - **Daily:** Automatically updates once a day with Bing's photo of the day.
  - **Every Tab:** Cycles through the cached wallpaper pool on each new tab with zero loading delay.
- **Custom Top Links:** Add, edit, or remove up to 3 quick links in the top-right corner (defaults to Outlook and OneDrive, or leave it completely empty).
- **Native-Style Side Panel:** Clean, blurred customization drawer with a compact hover-to-expand customize button in the bottom-right corner.
- **Privacy First:** Manifest V3 compliant. No tracking, no analytics, no external CDNs. All settings and shortcuts are stored locally via `chrome.storage.local`.

## Installation (Developer Mode)

Since this is a self-hosted, open-source extension, you can inspect all 4 source files and load it directly in Microsoft Edge:

1. Download this repository as a ZIP file (`Code` → `Download ZIP`) and extract it to a permanent folder on your computer (e.g., `Documents\EdgeExtensions\chrome-homepage-for-edge`).
   > **Note:** Do not delete or move this folder after installation, as Edge reads the extension directly from it.
2. Open Microsoft Edge and go to `edge://extensions`.
3. Enable **Developer mode** from the left sidebar.
4. Click **Load unpacked** and select the extracted folder.
5. Open a new tab and click **Keep changes** if Edge prompts you to confirm the new tab override.

## Permissions Explained

To keep things transparent, here is why each permission in `manifest.json` is needed:
- `storage`: Saves your theme, shortcuts, top links, and wallpaper preferences locally.
- `https://www.google.com/*`: Fetches live search suggestions and entity thumbnails without CORS blocks.
- `https://www.bing.com/*`: Fetches the daily wallpaper archive for the background gallery.

## Transparency & Disclaimer

- **Built with AI:** This extension was designed, iterated, and developed with the assistance of AI coding tools.
- **Disclaimer:** This is an independent, open-source personal project and is not affiliated with, endorsed by, or officially connected to Google LLC or Microsoft Corporation.

## License

MIT License — feel free to fork, modify, and use it however you like.
