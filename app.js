'use strict';

(() => {
  /* ========================================================================
     Constants & Defaults
     ======================================================================== */

  const MAX_SHORTCUTS = 10;
  const MAX_TOP_LINKS = 3;
  const MAX_SUGGESTIONS = 8;
  const SUGGEST_DEBOUNCE_MS = 50;
  const SUGGEST_CACHE_MAX_SIZE = 100;
  const SUGGEST_LANG = encodeURIComponent(
    (typeof navigator !== 'undefined' && navigator.language
      ? navigator.language.split('-')[0]
      : 'en'
    ).toLowerCase() || 'en'
  );
  const SUGGEST_ENDPOINT = `https://www.google.com/complete/search?client=gws-wiz&hl=${SUGGEST_LANG}&q=`;
  const BING_MARKET = 'en-US';
  const BING_ARCHIVE_ENDPOINT = `https://www.bing.com/HPImageArchive.aspx?format=js&idx=0&n=8&mkt=${BING_MARKET}`;
  const BING_ORIGIN = 'https://www.bing.com';
  const FAVICON_ENDPOINT = 'https://www.google.com/s2/favicons?domain=';
  const SVG_NS = 'http://www.w3.org/2000/svg';

  const STORAGE_KEYS = {
    THEME: 'theme',
    BG_IMAGE: 'bgImage',
    BG_MODE: 'bgMode',
    BG_SELECTED: 'bgSelected',
    BG_LAST_PER_TAB_URL: 'bgLastPerTabUrl',
    BING_CACHE: 'bingCache',
    SHORTCUTS: 'shortcuts',
    TOP_LINKS: 'topLinks',
  };

  const BG_MODES = {
    NONE: 'none',
    FIXED: 'fixed',
    DAILY: 'daily',
    PER_TAB: 'per_tab',
  };

  const VALID_BG_MODES = new Set(Object.values(BG_MODES));

  // Built-in fallback wallpaper pool used only if offline on first launch
  const FALLBACK_WALLPAPER_POOL = [
    {
      id: 'fallback-porto-venere',
      source: 'bing',
      date: '20261218',
      url: 'https://www.bing.com/th?id=OHR.PortoVenere_ROW7918861054_1920x1080.jpg',
      thumbUrl: 'https://www.bing.com/th?id=OHR.PortoVenere_ROW7918861054_400x240.jpg',
      shortLabel: 'Porto Venere, La Spezia, Italy',
      credit: 'Porto Venere, La Spezia, Italy (© Sean Pavone/Getty Images)',
      creditLink: 'https://www.bing.com/search?q=Porto+Venere+La+Spezia+Italy&form=hpcapt',
    },
    {
      id: 'fallback-ailuropoda',
      source: 'bing',
      date: '20261219',
      url: 'https://www.bing.com/th?id=OHR.Ailuropoda_ROW8091279909_1920x1080.jpg',
      thumbUrl: 'https://www.bing.com/th?id=OHR.Ailuropoda_ROW8091279909_400x240.jpg',
      shortLabel: 'Two giant pandas climbing a tree, Sichuan, China',
      credit: 'Two giant pandas climbing a tree, Sichuan, China (© Juan Carlos Munoz/Minden)',
      creditLink: 'https://www.bing.com/search?q=giant+pandas&form=hpcapt',
    },
    {
      id: 'fallback-bosque-geese',
      source: 'bing',
      date: '20261217',
      url: 'https://www.bing.com/th?id=OHR.BosqueGeese_ROW7807907805_1920x1080.jpg',
      thumbUrl: 'https://www.bing.com/th?id=OHR.BosqueGeese_ROW7807907805_400x240.jpg',
      shortLabel: 'Snow geese fly in Bosque del Apache wildlife refuge',
      credit: 'Snow geese fly in Bosque del Apache wildlife refuge, New Mexico, USA (© John Morrison/Getty Images)',
      creditLink: 'https://www.bing.com/search?q=snow+geese+migration&form=hpcapt',
    },
  ];

  const DEFAULT_SHORTCUTS = [
    { id: 'default-youtube', name: 'YouTube', url: 'https://www.youtube.com' },
    { id: 'default-github', name: 'GitHub', url: 'https://github.com' },
    { id: 'default-gmail', name: 'Gmail', url: 'https://mail.google.com' },
  ];

  const DEFAULT_TOP_LINKS = [
    { id: 'default-outlook', name: 'Outlook', url: 'https://outlook.live.com' },
    { id: 'default-onedrive', name: 'OneDrive', url: 'https://onedrive.live.com' },
  ];

  const FALLBACK_COLORS = [
    '#1a73e8',
    '#d93025',
    '#188038',
    '#e37400',
    '#9334e6',
    '#007b83',
    '#c5221f',
    '#1967d2',
    '#b06000',
    '#5e35b1',
  ];

  const ALLOWED_IMAGE_DATA_URL_RE =
    /^data:image\/(?:png|jpeg|jpg|webp|gif|avif|bmp);base64,[A-Za-z0-9+/=\s]+$/i;

  /* ========================================================================
     Application State
     ======================================================================== */

  const state = {
    theme: 'dark',
    bgMode: BG_MODES.NONE,
    bgImage: null,
    bgSelected: null,
    bgLastPerTabUrl: null,
    bingCache: { fetchedDate: '', mkt: '', items: [] },
    activeWallpaper: null,
    shortcuts: [],
    topLinks: [],
    editingTopLinkId: null,
    suggestions: [],
    activeSuggestionIndex: -1,
    originalQuery: '',
    openMenuId: null,
    editingShortcutId: null,
    lastFocusedElement: null,
  };

  let suggestDebounceTimer = null;
  let suggestAbortController = null;
  const suggestionCache = new Map();

  let activeBgLayerKey = 'A';
  let wallpaperLoadToken = 0;
  let wallpaperFadeOutTimer = null;
  let bingFetchPromise = null;

  /* ========================================================================
     DOM References
     ======================================================================== */

  const els = {
    root: document.documentElement,
    bgLayerA: document.getElementById('bgLayerA'),
    bgLayerB: document.getElementById('bgLayerB'),
    bgAttribution: document.getElementById('bgAttribution'),
    bgAttributionText: document.getElementById('bgAttributionText'),
    topLinksNav: document.getElementById('topLinksNav'),

    // Search
    searchWrapper: document.getElementById('searchWrapper'),
    searchForm: document.getElementById('searchForm'),
    searchInput: document.getElementById('searchInput'),
    suggestionsList: document.getElementById('suggestionsList'),

    // Shortcuts
    shortcutsGrid: document.getElementById('shortcutsGrid'),

    // Customize panel
    customizeBtn: document.getElementById('customizeBtn'),
    drawerBackdrop: document.getElementById('drawerBackdrop'),
    customizeDrawer: document.getElementById('customizeDrawer'),
    drawerCloseBtn: document.getElementById('drawerCloseBtn'),
    themeDarkBtn: document.getElementById('themeDarkBtn'),
    themeLightBtn: document.getElementById('themeLightBtn'),
    modeButtons: {
      [BG_MODES.NONE]: document.getElementById('modeNoneBtn'),
      [BG_MODES.FIXED]: document.getElementById('modeFixedBtn'),
      [BG_MODES.DAILY]: document.getElementById('modeDailyBtn'),
      [BG_MODES.PER_TAB]: document.getElementById('modePerTabBtn'),
    },
    bingGalleryGrid: document.getElementById('bingGalleryGrid'),
    bingGalleryMeta: document.getElementById('bingGalleryMeta'),
    bingGalleryStatus: document.getElementById('bingGalleryStatus'),
    bingGalleryStatusText: document.getElementById('bingGalleryStatusText'),
    bingRetryBtn: document.getElementById('bingRetryBtn'),
    bgPreviewBox: document.getElementById('bgPreviewBox'),
    bgPreviewImg: document.getElementById('bgPreviewImg'),
    bgUploadActiveCheck: document.getElementById('bgUploadActiveCheck'),
    bgFileInput: document.getElementById('bgFileInput'),
    bgUploadBtn: document.getElementById('bgUploadBtn'),
    bgRemoveBtn: document.getElementById('bgRemoveBtn'),
    bgFeedback: document.getElementById('bgFeedback'),

    // Top links manager
    topLinkAddBtn: document.getElementById('topLinkAddBtn'),
    topLinksManagerList: document.getElementById('topLinksManagerList'),
    topLinksEmpty: document.getElementById('topLinksEmpty'),
    topLinkForm: document.getElementById('topLinkForm'),
    topLinkNameInput: document.getElementById('topLinkNameInput'),
    topLinkUrlInput: document.getElementById('topLinkUrlInput'),
    topLinkFormError: document.getElementById('topLinkFormError'),
    topLinkCancelBtn: document.getElementById('topLinkCancelBtn'),
    topLinkSaveBtn: document.getElementById('topLinkSaveBtn'),

    // Shortcut modal
    modalBackdrop: document.getElementById('shortcutModalBackdrop'),
    modalTitle: document.getElementById('modalTitle'),
    shortcutForm: document.getElementById('shortcutForm'),
    shortcutNameInput: document.getElementById('shortcutNameInput'),
    shortcutUrlInput: document.getElementById('shortcutUrlInput'),
    shortcutFormError: document.getElementById('shortcutFormError'),
    modalCancelBtn: document.getElementById('modalCancelBtn'),
    modalSaveBtn: document.getElementById('modalSaveBtn'),
  };

  /* ========================================================================
     Storage Layer (chrome.storage.local + local preview fallback)
     ======================================================================== */

  const hasChromeStorage = () =>
    typeof chrome !== 'undefined' &&
    Boolean(chrome.storage) &&
    Boolean(chrome.storage.local);

  function storageGet(keys) {
    if (hasChromeStorage()) {
      return new Promise((resolve, reject) => {
        chrome.storage.local.get(keys, (items) => {
          if (chrome.runtime && chrome.runtime.lastError) {
            reject(new Error(chrome.runtime.lastError.message));
            return;
          }
          resolve(items || {});
        });
      });
    }

    // Fallback for direct file previews outside the extension context
    const result = {};
    const keyList = Array.isArray(keys) ? keys : [keys];
    for (const key of keyList) {
      try {
        const raw = window.localStorage.getItem(`ntp_${key}`);
        if (raw !== null) {
          result[key] = JSON.parse(raw);
        }
      } catch {
        // Ignore malformed local entries
      }
    }
    return Promise.resolve(result);
  }

  function storageSet(entries) {
    if (hasChromeStorage()) {
      return new Promise((resolve, reject) => {
        chrome.storage.local.set(entries, () => {
          if (chrome.runtime && chrome.runtime.lastError) {
            reject(new Error(chrome.runtime.lastError.message));
            return;
          }
          resolve();
        });
      });
    }

    try {
      for (const [key, value] of Object.entries(entries)) {
        window.localStorage.setItem(`ntp_${key}`, JSON.stringify(value));
      }
      return Promise.resolve();
    } catch (err) {
      return Promise.reject(err);
    }
  }

  /* ========================================================================
     Safe SVG Helpers (DOM API only, no innerHTML)
     ======================================================================== */

  function createSvgIcon(pathD, width, height) {
    const svg = document.createElementNS(SVG_NS, 'svg');
    svg.setAttribute('viewBox', '0 0 24 24');
    svg.setAttribute('width', String(width));
    svg.setAttribute('height', String(height));
    svg.setAttribute('fill', 'none');
    svg.setAttribute('aria-hidden', 'true');

    const path = document.createElementNS(SVG_NS, 'path');
    path.setAttribute('d', pathD);
    path.setAttribute('fill', 'currentColor');
    svg.appendChild(path);
    return svg;
  }

  const ICON_PATHS = {
    search:
      'M15.5 14H14.71L14.43 13.73C15.41 12.59 16 11.11 16 9.5C16 5.91 13.09 3 9.5 3C5.91 3 3 5.91 3 9.5C3 13.09 5.91 16 9.5 16C11.11 16 12.59 15.41 13.73 14.43L14 14.71V15.5L19 20.49L20.49 19L15.5 14ZM9.5 14C7.01 14 5 11.99 5 9.5C5 7.01 7.01 5 9.5 5C11.99 5 14 7.01 14 9.5C14 11.99 11.99 14 9.5 14Z',
    moreVert:
      'M12 8C13.1 8 14 7.1 14 6C14 4.9 13.1 4 12 4C10.9 4 10 4.9 10 6C10 7.1 10.9 8 12 8ZM12 10C10.9 10 10 10.9 10 12C10 13.1 10.9 14 12 14C13.1 14 14 13.1 14 12C14 10.9 13.1 10 12 10ZM12 16C10.9 16 10 16.9 10 18C10 19.1 10.9 20 12 20C13.1 20 14 19.1 14 18C14 16.9 13.1 16 12 16Z',
    plus: 'M19 13H13V19H11V13H5V11H11V5H13V11H19V13Z',
    edit: 'M3 17.25V21H6.75L17.81 9.94L14.06 6.19L3 17.25ZM20.71 7.04C21.1 6.65 21.1 6.02 20.71 5.63L18.37 3.29C17.98 2.9 17.35 2.9 16.96 3.29L15.13 5.12L18.88 8.87L20.71 7.04Z',
    trash:
      'M6 19C6 20.1 6.9 21 8 21H16C17.1 21 18 20.1 18 19V7H6V19ZM19 4H15.5L14.5 3H9.5L8.5 4H5V6H19V4Z',
    check: 'M9 16.17L4.83 12L3.41 13.41L9 19L21 7L19.59 5.59L9 16.17Z',
  };

  /* ========================================================================
     URL Validation & Smart Navigation
     ======================================================================== */

  const IPV4_RE =
    /^(?:(?:25[0-5]|2[0-4]\d|1?\d?\d)\.){3}(?:25[0-5]|2[0-4]\d|1?\d?\d)(?::\d{1,5})?(?:[/?#][^\s]*)?$/;

  const LOCALHOST_RE = /^localhost(?::\d{1,5})?(?:[/?#][^\s]*)?$/i;

  const DOMAIN_RE =
    /^(?:[a-zA-Z0-9\u00a1-\uffff](?:[a-zA-Z0-9\u00a1-\uffff-]{0,61}[a-zA-Z0-9\u00a1-\uffff])?\.)+(?:[a-zA-Z]{2,63}|xn--[a-zA-Z0-9-]{2,59})(?::\d{1,5})?(?:[/?#][^\s]*)?$/;

  function isValidPort(urlObj) {
    if (!urlObj.port) return true;
    const port = Number(urlObj.port);
    return Number.isInteger(port) && port >= 1 && port <= 65535;
  }

  function parseSafeHttpUrl(candidate) {
    try {
      const parsed = new URL(candidate);
      if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
        return null;
      }
      if (!parsed.hostname || !isValidPort(parsed)) {
        return null;
      }
      return parsed;
    } catch {
      return null;
    }
  }

  /**
   * Detects whether the search box input is a valid direct URL.
   * Returns the normalized target URL if valid, or a Google Search URL otherwise.
   */
  function resolveSearchDestination(rawInput) {
    const trimmed = rawInput.trim();
    if (!trimmed) return null;

    if (!/\s/.test(trimmed)) {
      // Check localhost and IPv4 first so ports are not misread as URL schemes
      if (LOCALHOST_RE.test(trimmed) || IPV4_RE.test(trimmed)) {
        const parsed = parseSafeHttpUrl(`http://${trimmed}`);
        if (parsed) {
          return parsed.href;
        }
      }

      // Scheme-less valid domain (e.g. github.com, example.com:8443)
      if (DOMAIN_RE.test(trimmed)) {
        const parsed = parseSafeHttpUrl(`https://${trimmed}`);
        if (parsed) {
          return parsed.href;
        }
      }

      // When an explicit scheme is provided, only allow http and https
      if (/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) {
        const parsed = parseSafeHttpUrl(trimmed);
        if (parsed) {
          return parsed.href;
        }
        return `https://www.google.com/search?q=${encodeURIComponent(trimmed)}`;
      }
    }

    return `https://www.google.com/search?q=${encodeURIComponent(trimmed)}`;
  }

  /**
   * Normalizes and validates a user-entered shortcut or top link URL.
   */
  function normalizeShortcutUrl(rawUrl) {
    const trimmed = rawUrl.trim();
    if (!trimmed || /\s/.test(trimmed)) {
      return null;
    }

    let candidate = trimmed;
    if (LOCALHOST_RE.test(trimmed) || IPV4_RE.test(trimmed)) {
      candidate = `http://${trimmed}`;
    } else if (DOMAIN_RE.test(trimmed)) {
      candidate = `https://${trimmed}`;
    } else if (!/^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed)) {
      candidate = `https://${trimmed}`;
    }

    const parsed = parseSafeHttpUrl(candidate);
    if (!parsed) return null;

    const host = parsed.hostname;
    const isHostValid =
      host === 'localhost' ||
      IPV4_RE.test(host) ||
      (host.includes('.') && !host.startsWith('.') && !host.endsWith('.'));

    return isHostValid ? parsed.href : null;
  }

  function extractHostname(urlString) {
    const parsed = parseSafeHttpUrl(urlString);
    return parsed ? parsed.hostname : '';
  }

  function deriveNameFromUrl(urlString) {
    const host = extractHostname(urlString);
    if (!host) return 'Shortcut';
    return host.replace(/^www\./i, '');
  }

  /* ========================================================================
     Theme, Bing Wallpaper Library & Background Modes
     ======================================================================== */

  function getTodayDateKey() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function applyTheme(theme) {
    const resolvedTheme = theme === 'light' ? 'light' : 'dark';
    state.theme = resolvedTheme;
    els.root.setAttribute('data-theme', resolvedTheme);

    els.themeDarkBtn.setAttribute('aria-checked', String(resolvedTheme === 'dark'));
    els.themeLightBtn.setAttribute('aria-checked', String(resolvedTheme === 'light'));
  }

  function isSafeImageDataUrl(value) {
    return typeof value === 'string' && ALLOWED_IMAGE_DATA_URL_RE.test(value);
  }

  function sanitizeBingUrl(rawPathOrUrl) {
    if (typeof rawPathOrUrl !== 'string') return null;
    const trimmed = rawPathOrUrl.trim();
    if (!trimmed || /["()\\\r\n]/.test(trimmed)) return null;

    const candidate = trimmed.startsWith('/') ? `${BING_ORIGIN}${trimmed}` : trimmed;
    const parsed = parseSafeHttpUrl(candidate);
    if (!parsed || parsed.protocol !== 'https:') return null;
    const host = parsed.hostname.toLowerCase();
    if (host !== 'www.bing.com' && host !== 'bing.com') return null;
    return parsed.href;
  }

  function sanitizeWallpaperUrl(rawUrl) {
    if (typeof rawUrl !== 'string') return null;
    if (isSafeImageDataUrl(rawUrl)) return rawUrl;
    return sanitizeBingUrl(rawUrl);
  }

  function formatBingAttribution(rawTitle, rawCopyright) {
    const title = typeof rawTitle === 'string' ? rawTitle.trim() : '';
    const copyright = typeof rawCopyright === 'string' ? rawCopyright.trim() : '';

    const hasMeaningfulTitle =
      Boolean(title) &&
      title.toLowerCase() !== 'info' &&
      !copyright.toLowerCase().includes(title.toLowerCase());

    if (hasMeaningfulTitle && copyright) {
      return `${title} — ${copyright}`;
    }
    return copyright || (hasMeaningfulTitle ? title : 'Bing Photo of the Day');
  }

  function extractBingShortLabel(rawTitle, rawCopyright) {
    const copyright = typeof rawCopyright === 'string' ? rawCopyright.trim() : '';
    const title = typeof rawTitle === 'string' ? rawTitle.trim() : '';
    if (title && title.toLowerCase() !== 'info') {
      return title;
    }
    const withoutCredit = copyright.replace(/\s*\(©[^)]*\)\s*$/, '').trim();
    return withoutCredit || copyright || 'Bing Photo';
  }

  function normalizeBingApiItem(raw) {
    if (!raw || typeof raw !== 'object') return null;

    const urlBase = typeof raw.urlbase === 'string' ? raw.urlbase.trim() : '';
    const fullPath = urlBase ? `${urlBase}_1920x1080.jpg` : raw.url;
    const thumbPath = urlBase ? `${urlBase}_400x240.jpg` : fullPath;

    const url = sanitizeBingUrl(fullPath);
    if (!url) return null;
    const thumbUrl = sanitizeBingUrl(thumbPath) || url;

    const credit = formatBingAttribution(raw.title, raw.copyright);
    const shortLabel = extractBingShortLabel(raw.title, raw.copyright);
    const creditLink = sanitizeBingUrl(raw.copyrightlink) || BING_ORIGIN;
    const date = typeof raw.startdate === 'string' ? raw.startdate.trim() : '';
    const id =
      typeof raw.hsh === 'string' && raw.hsh.trim()
        ? raw.hsh.trim()
        : urlBase || url;

    return {
      id,
      source: 'bing',
      date,
      url,
      thumbUrl,
      shortLabel,
      credit,
      creditLink,
    };
  }

  function sanitizeStoredWallpaperItem(item) {
    if (!item || typeof item !== 'object') return null;
    const safeUrl = sanitizeWallpaperUrl(item.url);
    if (!safeUrl) return null;

    const isUpload = item.source === 'upload' || isSafeImageDataUrl(safeUrl);
    if (isUpload) {
      return {
        id: 'local-upload',
        source: 'upload',
        url: safeUrl,
        thumbUrl: safeUrl,
        shortLabel: 'Custom Image',
        credit: '',
        creditLink: '',
      };
    }

    return {
      id: typeof item.id === 'string' && item.id ? item.id : safeUrl,
      source: 'bing',
      date: typeof item.date === 'string' ? item.date : '',
      url: safeUrl,
      thumbUrl: sanitizeBingUrl(item.thumbUrl) || safeUrl,
      shortLabel:
        typeof item.shortLabel === 'string' && item.shortLabel.trim()
          ? item.shortLabel.trim()
          : 'Bing Photo',
      credit:
        typeof item.credit === 'string' && item.credit.trim()
          ? item.credit.trim()
          : 'Bing Photo of the Day',
      creditLink: sanitizeBingUrl(item.creditLink) || BING_ORIGIN,
    };
  }

  function sanitizeStoredBingCache(rawCache) {
    if (!rawCache || typeof rawCache !== 'object') {
      return { fetchedDate: '', mkt: '', items: [] };
    }
    const fetchedDate =
      typeof rawCache.fetchedDate === 'string' ? rawCache.fetchedDate.trim() : '';
    const mkt = typeof rawCache.mkt === 'string' ? rawCache.mkt.trim() : '';
    const rawItems = Array.isArray(rawCache.items) ? rawCache.items : [];
    const items = [];
    const seen = new Set();

    for (const rawItem of rawItems) {
      const cleaned = sanitizeStoredWallpaperItem(rawItem);
      if (!cleaned || cleaned.source !== 'bing' || seen.has(cleaned.url)) continue;
      seen.add(cleaned.url);
      items.push(cleaned);
      if (items.length >= 8) break;
    }

    return { fetchedDate, mkt, items };
  }

  function isBingCacheCurrent() {
    return (
      state.bingCache.fetchedDate === getTodayDateKey() &&
      state.bingCache.mkt === BING_MARKET &&
      state.bingCache.items.length > 0
    );
  }

  function getAvailableBingItems() {
    return state.bingCache.items.length > 0
      ? state.bingCache.items
      : FALLBACK_WALLPAPER_POOL;
  }

  function getPerTabWallpaperPool() {
    const pool = [...getAvailableBingItems()];
    if (isSafeImageDataUrl(state.bgImage)) {
      pool.push({
        id: 'local-upload',
        source: 'upload',
        url: state.bgImage,
        thumbUrl: state.bgImage,
        shortLabel: 'Custom Image',
        credit: '',
        creditLink: '',
      });
    }
    return pool;
  }

  function pickNextPerTabWallpaper(excludeUrl) {
    const pool = getPerTabWallpaperPool();
    if (pool.length === 0) return null;
    if (pool.length === 1) return pool[0];

    const candidates = excludeUrl
      ? pool.filter((item) => item.url !== excludeUrl)
      : pool;
    const effective = candidates.length > 0 ? candidates : pool;
    const randomIndex = Math.floor(Math.random() * effective.length);
    return effective[randomIndex];
  }

  function preloadNextPerTabCandidate(currentUrl) {
    const pool = getPerTabWallpaperPool().filter(
      (item) => item.source === 'bing' && item.url !== currentUrl
    );
    if (pool.length === 0) return;

    const nextCandidate = pool[Math.floor(Math.random() * pool.length)];
    window.setTimeout(() => {
      const img = new Image();
      img.decoding = 'async';
      img.referrerPolicy = 'no-referrer';
      img.src = nextCandidate.url;
    }, 450);
  }

  function updateAttributionDisplay(wallpaper) {
    const isBingActive =
      Boolean(wallpaper) &&
      wallpaper.source === 'bing' &&
      typeof wallpaper.credit === 'string' &&
      wallpaper.credit.trim().length > 0;

    if (!isBingActive) {
      els.bgAttribution.hidden = true;
      els.bgAttributionText.textContent = '';
      els.bgAttribution.removeAttribute('title');
      return;
    }

    const creditText = wallpaper.credit.trim();
    const safeLink = sanitizeBingUrl(wallpaper.creditLink) || BING_ORIGIN;
    els.bgAttribution.href = safeLink;
    els.bgAttribution.title = creditText;
    els.bgAttributionText.textContent = creditText;
    els.bgAttribution.hidden = false;
  }

  function updateLocalUploadPreviewUI() {
    const hasUpload = isSafeImageDataUrl(state.bgImage);
    const isUploadActive =
      state.bgMode === BG_MODES.FIXED &&
      Boolean(state.activeWallpaper) &&
      state.activeWallpaper.source === 'upload';

    if (hasUpload) {
      els.bgPreviewImg.src = state.bgImage;
      els.bgPreviewBox.hidden = false;
      els.bgRemoveBtn.disabled = false;
    } else {
      els.bgPreviewImg.removeAttribute('src');
      els.bgPreviewBox.hidden = true;
      els.bgRemoveBtn.disabled = true;
    }

    els.bgPreviewBox.classList.toggle('is-selected', isUploadActive);
    els.bgUploadActiveCheck.hidden = !isUploadActive;
  }

  function updateBgModeUI() {
    for (const [mode, btn] of Object.entries(els.modeButtons)) {
      if (!btn) continue;
      btn.setAttribute('aria-checked', String(state.bgMode === mode));
    }
    updateLocalUploadPreviewUI();
    updateGallerySelectionState();
  }

  function updateGallerySelectionState() {
    const activeUrl =
      state.bgMode !== BG_MODES.NONE && state.activeWallpaper
        ? state.activeWallpaper.url
        : null;

    const cards = els.bingGalleryGrid.querySelectorAll('.gallery-card');
    cards.forEach((card) => {
      const isSelected = Boolean(activeUrl && card.dataset.url === activeUrl);
      card.classList.toggle('is-selected', isSelected);
      card.setAttribute('aria-pressed', String(isSelected));
      const checkEl = card.querySelector('.gallery-check');
      if (checkEl) {
        checkEl.hidden = !isSelected;
      }
    });
  }

  function showBingGalleryStatus(message, showRetry = false) {
    if (!message) {
      els.bingGalleryStatus.hidden = true;
      els.bingGalleryStatusText.textContent = '';
      els.bingRetryBtn.hidden = true;
      return;
    }
    els.bingGalleryStatusText.textContent = message;
    els.bingRetryBtn.hidden = !showRetry;
    els.bingGalleryStatus.hidden = false;
  }

  function renderBingGallerySkeleton() {
    els.bingGalleryGrid.replaceChildren();
    const fragment = document.createDocumentFragment();
    for (let i = 0; i < 8; i += 1) {
      const skel = document.createElement('div');
      skel.className = 'gallery-skeleton';
      skel.setAttribute('aria-hidden', 'true');
      fragment.appendChild(skel);
    }
    els.bingGalleryGrid.appendChild(fragment);
  }

  function renderBingGallery() {
    const items = state.bingCache.items;
    if (items.length === 0) {
      if (bingFetchPromise) {
        renderBingGallerySkeleton();
      }
      return;
    }

    els.bingGalleryGrid.replaceChildren();
    const fragment = document.createDocumentFragment();

    items.forEach((item) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'gallery-card';
      btn.setAttribute('role', 'listitem');
      btn.dataset.url = item.url;
      btn.title = item.credit;
      btn.setAttribute('aria-label', `Select ${item.shortLabel} wallpaper`);
      btn.setAttribute('aria-pressed', 'false');

      const thumb = document.createElement('img');
      thumb.className = 'gallery-thumb';
      thumb.alt = item.shortLabel;
      thumb.loading = 'lazy';
      thumb.decoding = 'async';
      thumb.referrerPolicy = 'no-referrer';
      thumb.src = item.thumbUrl;
      thumb.addEventListener(
        'error',
        () => {
          if (thumb.src !== item.url) {
            thumb.src = item.url;
          }
        },
        { once: true }
      );

      const caption = document.createElement('span');
      caption.className = 'gallery-card-caption';
      caption.textContent = item.shortLabel;

      const checkBadge = document.createElement('span');
      checkBadge.className = 'gallery-check';
      checkBadge.setAttribute('aria-hidden', 'true');
      checkBadge.hidden = true;
      checkBadge.appendChild(createSvgIcon(ICON_PATHS.check, 12, 12));

      btn.appendChild(thumb);
      btn.appendChild(caption);
      btn.appendChild(checkBadge);

      btn.addEventListener('click', () => {
        selectFixedWallpaper(item);
      });

      fragment.appendChild(btn);
    });

    els.bingGalleryGrid.appendChild(fragment);
    updateGallerySelectionState();
  }

  function clearWallpaperLayers() {
    wallpaperLoadToken += 1;
    if (wallpaperFadeOutTimer !== null) {
      window.clearTimeout(wallpaperFadeOutTimer);
      wallpaperFadeOutTimer = null;
    }

    state.activeWallpaper = null;
    els.root.classList.remove('has-bg-image');
    els.bgLayerA.classList.remove('is-visible', 'is-top');
    els.bgLayerB.classList.remove('is-visible', 'is-top');
    updateAttributionDisplay(null);
    updateBgModeUI();
  }

  /**
   * Applies a wallpaper without flickering using a dual-layer opacity crossfade.
   */
  function applyActiveWallpaper(wallpaper) {
    const cleaned = sanitizeStoredWallpaperItem(wallpaper);
    if (!cleaned) {
      clearWallpaperLayers();
      return;
    }

    if (
      state.activeWallpaper &&
      state.activeWallpaper.url === cleaned.url &&
      els.root.classList.contains('has-bg-image')
    ) {
      state.activeWallpaper = cleaned;
      updateAttributionDisplay(cleaned);
      updateBgModeUI();
      return;
    }

    const token = ++wallpaperLoadToken;
    state.activeWallpaper = cleaned;
    els.root.classList.add('has-bg-image');
    updateAttributionDisplay(cleaned);
    updateBgModeUI();

    const revealOnLayer = () => {
      if (token !== wallpaperLoadToken) return;

      const currentLayer = activeBgLayerKey === 'A' ? els.bgLayerA : els.bgLayerB;
      const nextLayer = activeBgLayerKey === 'A' ? els.bgLayerB : els.bgLayerA;
      const nextKey = activeBgLayerKey === 'A' ? 'B' : 'A';

      if (wallpaperFadeOutTimer !== null) {
        window.clearTimeout(wallpaperFadeOutTimer);
        wallpaperFadeOutTimer = null;
      }

      nextLayer.style.backgroundImage = `url("${cleaned.url}")`;
      nextLayer.classList.add('is-top');
      currentLayer.classList.remove('is-top');

      // Trigger the opacity: 0 -> 1 transition cleanly on the next animation frame
      requestAnimationFrame(() => {
        if (token !== wallpaperLoadToken) return;
        nextLayer.classList.add('is-visible');
        activeBgLayerKey = nextKey;

        wallpaperFadeOutTimer = window.setTimeout(() => {
          if (token !== wallpaperLoadToken) return;
          currentLayer.classList.remove('is-visible');
          wallpaperFadeOutTimer = null;
        }, 380);
      });
    };

    if (cleaned.source === 'upload') {
      revealOnLayer();
      return;
    }

    const preloader = new Image();
    preloader.decoding = 'async';
    preloader.referrerPolicy = 'no-referrer';
    preloader.onload = () => {
      if (typeof preloader.decode === 'function') {
        preloader.decode().then(revealOnLayer, revealOnLayer);
      } else {
        revealOnLayer();
      }
    };
    preloader.onerror = () => {
      if (token !== wallpaperLoadToken) return;
      const anyVisible =
        els.bgLayerA.classList.contains('is-visible') ||
        els.bgLayerB.classList.contains('is-visible');
      if (!anyVisible) {
        clearWallpaperLayers();
      }
    };
    preloader.src = cleaned.url;
  }

  /**
   * Fetches and caches the last 8 Bing daily photos locally at most once per day.
   */
  async function ensureBingCacheFresh({ force = false } = {}) {
    const today = getTodayDateKey();
    if (!force && isBingCacheCurrent()) {
      showBingGalleryStatus('');
      return state.bingCache.items;
    }

    if (bingFetchPromise) {
      return bingFetchPromise;
    }

    if (state.bingCache.items.length === 0) {
      renderBingGallerySkeleton();
      showBingGalleryStatus('Loading Bing photos...');
    }

    bingFetchPromise = (async () => {
      try {
        const response = await fetch(BING_ARCHIVE_ENDPOINT, {
          method: 'GET',
          credentials: 'omit',
        });

        if (!response.ok) {
          throw new Error(`HTTP ${response.status}`);
        }

        const payload = await response.json();
        const rawImages =
          payload && Array.isArray(payload.images) ? payload.images : [];

        const normalized = [];
        const seen = new Set();
        for (const rawImg of rawImages) {
          const item = normalizeBingApiItem(rawImg);
          if (!item || seen.has(item.url)) continue;
          seen.add(item.url);
          normalized.push(item);
          if (normalized.length >= 8) break;
        }

        if (normalized.length === 0) {
          throw new Error('Empty Bing gallery response');
        }

        state.bingCache = { fetchedDate: today, mkt: BING_MARKET, items: normalized };
        await storageSet({ [STORAGE_KEYS.BING_CACHE]: state.bingCache });
        showBingGalleryStatus('');
        renderBingGallery();
        return normalized;
      } catch {
        if (state.bingCache.items.length === 0) {
          els.bingGalleryGrid.replaceChildren();
          showBingGalleryStatus('Unable to load Bing photos right now.', true);
        } else {
          showBingGalleryStatus('');
        }
        return state.bingCache.items;
      } finally {
        bingFetchPromise = null;
      }
    })();

    return bingFetchPromise;
  }

  async function applyWallpaperForCurrentMode({ isInitialLoad = false } = {}) {
    if (state.bgMode === BG_MODES.NONE) {
      clearWallpaperLayers();
      return;
    }

    if (state.bgMode === BG_MODES.FIXED) {
      const target =
        state.bgSelected ||
        (isSafeImageDataUrl(state.bgImage)
          ? { source: 'upload', url: state.bgImage }
          : getAvailableBingItems()[0] || null);
      if (target) {
        applyActiveWallpaper(target);
      } else {
        clearWallpaperLayers();
      }
      return;
    }

    if (state.bgMode === BG_MODES.DAILY) {
      const todayItem = getAvailableBingItems()[0] || null;
      if (todayItem) {
        applyActiveWallpaper(todayItem);
      }

      if (!isBingCacheCurrent()) {
        const refreshed = await ensureBingCacheFresh();
        if (state.bgMode === BG_MODES.DAILY && refreshed.length > 0) {
          applyActiveWallpaper(refreshed[0]);
        }
      }
      return;
    }

    if (state.bgMode === BG_MODES.PER_TAB) {
      const excludeUrl = isInitialLoad
        ? state.bgLastPerTabUrl
        : (state.activeWallpaper && state.activeWallpaper.url) || state.bgLastPerTabUrl;
      const picked = pickNextPerTabWallpaper(excludeUrl);
      if (picked) {
        state.bgLastPerTabUrl = picked.url;
        applyActiveWallpaper(picked);
        storageSet({ [STORAGE_KEYS.BG_LAST_PER_TAB_URL]: picked.url }).catch(() => {});
        preloadNextPerTabCandidate(picked.url);
      }

      if (!isBingCacheCurrent()) {
        ensureBingCacheFresh().then((refreshed) => {
          if (state.bgMode === BG_MODES.PER_TAB && refreshed.length > 0 && !state.activeWallpaper) {
            const next = pickNextPerTabWallpaper(state.bgLastPerTabUrl);
            if (next) {
              state.bgLastPerTabUrl = next.url;
              applyActiveWallpaper(next);
              storageSet({ [STORAGE_KEYS.BG_LAST_PER_TAB_URL]: next.url }).catch(() => {});
            }
          }
        });
      }
    }
  }

  async function selectBgMode(mode) {
    if (!VALID_BG_MODES.has(mode)) return;
    showBgFeedback('');

    state.bgMode = mode;
    const updates = { [STORAGE_KEYS.BG_MODE]: mode };

    if (mode === BG_MODES.FIXED && !state.bgSelected) {
      const fallbackSelected = isSafeImageDataUrl(state.bgImage)
        ? sanitizeStoredWallpaperItem({ source: 'upload', url: state.bgImage })
        : getAvailableBingItems()[0] || null;
      if (fallbackSelected) {
        state.bgSelected = fallbackSelected;
        updates[STORAGE_KEYS.BG_SELECTED] = fallbackSelected;
      }
    }

    updateBgModeUI();

    try {
      await storageSet(updates);
    } catch {
      // Keep current visual state on storage error
    }

    await applyWallpaperForCurrentMode({ isInitialLoad: false });
  }

  async function selectFixedWallpaper(wallpaperItem) {
    const cleaned = sanitizeStoredWallpaperItem(wallpaperItem);
    if (!cleaned) return;
    showBgFeedback('');

    state.bgMode = BG_MODES.FIXED;
    state.bgSelected = cleaned;
    applyActiveWallpaper(cleaned);

    try {
      await storageSet({
        [STORAGE_KEYS.BG_MODE]: BG_MODES.FIXED,
        [STORAGE_KEYS.BG_SELECTED]: cleaned,
      });
    } catch {
      // Keep current visual state on storage error
    }
  }

  function showBgFeedback(message, isError = false) {
    if (!message) {
      els.bgFeedback.textContent = '';
      els.bgFeedback.hidden = true;
      els.bgFeedback.classList.remove('is-error');
      return;
    }
    els.bgFeedback.textContent = message;
    els.bgFeedback.hidden = false;
    els.bgFeedback.classList.toggle('is-error', isError);
  }

  async function selectTheme(theme) {
    const resolved = theme === 'light' ? 'light' : 'dark';
    applyTheme(resolved);
    try {
      await storageSet({ [STORAGE_KEYS.THEME]: resolved });
    } catch {
      // Keep current visual state on storage error
    }
  }

  function readFileAsDataUrl(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Failed to read image file.'));
      reader.readAsDataURL(file);
    });
  }

  /**
   * Resizes and compresses oversized images while preserving aspect ratio for fast tab loads.
   */
  function optimizeImageDataUrl(dataUrl, fileType, fileSize) {
    // Store small images and animated GIFs directly without re-encoding
    if (fileType === 'image/gif' || fileSize <= 1_800_000) {
      return Promise.resolve(dataUrl);
    }

    return new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const maxSide = 2560;
        let { width, height } = img;

        if (width <= maxSide && height <= maxSide && fileSize <= 3_500_000) {
          resolve(dataUrl);
          return;
        }

        const scale = Math.min(1, maxSide / Math.max(width, height));
        width = Math.max(1, Math.round(width * scale));
        height = Math.max(1, Math.round(height * scale));

        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          resolve(dataUrl);
          return;
        }

        ctx.drawImage(img, 0, 0, width, height);
        try {
          const webpUrl = canvas.toDataURL('image/webp', 0.88);
          if (isSafeImageDataUrl(webpUrl)) {
            resolve(webpUrl);
            return;
          }
          const jpegUrl = canvas.toDataURL('image/jpeg', 0.88);
          resolve(isSafeImageDataUrl(jpegUrl) ? jpegUrl : dataUrl);
        } catch {
          resolve(dataUrl);
        }
      };
      img.onerror = () => resolve(dataUrl);
      img.src = dataUrl;
    });
  }

  async function handleBgFileChange(event) {
    const file = event.target.files && event.target.files[0];
    // Reset input value so selecting the same file again still triggers change
    els.bgFileInput.value = '';
    if (!file) return;

    showBgFeedback('');

    const supportedTypes = [
      'image/png',
      'image/jpeg',
      'image/webp',
      'image/gif',
      'image/avif',
      'image/bmp',
    ];

    if (!supportedTypes.includes(file.type)) {
      showBgFeedback(
        'Please choose a valid image file (PNG, JPG, WebP, GIF, AVIF, or BMP).',
        true
      );
      return;
    }

    try {
      const rawDataUrl = await readFileAsDataUrl(file);
      const finalDataUrl = await optimizeImageDataUrl(rawDataUrl, file.type, file.size);

      if (!isSafeImageDataUrl(finalDataUrl)) {
        showBgFeedback('Could not process the selected image. Please try another file.', true);
        return;
      }

      const uploadItem = sanitizeStoredWallpaperItem({
        source: 'upload',
        url: finalDataUrl,
      });

      await storageSet({
        [STORAGE_KEYS.BG_IMAGE]: finalDataUrl,
        [STORAGE_KEYS.BG_MODE]: BG_MODES.FIXED,
        [STORAGE_KEYS.BG_SELECTED]: uploadItem,
      });

      state.bgImage = finalDataUrl;
      state.bgMode = BG_MODES.FIXED;
      state.bgSelected = uploadItem;
      applyActiveWallpaper(uploadItem);
      showBgFeedback('Custom background image saved.');
    } catch {
      showBgFeedback(
        'Could not save image. The file may be too large; try a smaller image.',
        true
      );
    }
  }

  async function handleRemoveBgImage() {
    showBgFeedback('');
    try {
      const updates = { [STORAGE_KEYS.BG_IMAGE]: null };
      const wasUsingUpload =
        state.bgSelected && state.bgSelected.source === 'upload';

      state.bgImage = null;

      if (wasUsingUpload) {
        state.bgSelected = null;
        updates[STORAGE_KEYS.BG_SELECTED] = null;
        if (state.bgMode === BG_MODES.FIXED) {
          state.bgMode = BG_MODES.NONE;
          updates[STORAGE_KEYS.BG_MODE] = BG_MODES.NONE;
        }
      }

      await storageSet(updates);

      if (
        state.bgMode === BG_MODES.NONE ||
        (state.activeWallpaper && state.activeWallpaper.source === 'upload')
      ) {
        await applyWallpaperForCurrentMode({ isInitialLoad: false });
      } else {
        updateLocalUploadPreviewUI();
      }

      showBgFeedback('Custom background image removed.');
    } catch {
      showBgFeedback('Failed to remove custom background image.', true);
    }
  }

  /* ========================================================================
     Customize Panel (Drawer) Controls
     ======================================================================== */

  function openDrawer() {
    closeActiveShortcutMenu();
    closeSuggestions();
    showBgFeedback('');

    state.lastFocusedElement = document.activeElement;
    els.drawerBackdrop.hidden = false;
    // Add transition classes on the next frame for smooth slide-in
    requestAnimationFrame(() => {
      els.drawerBackdrop.classList.add('is-visible');
      els.customizeDrawer.classList.add('is-open');
    });
    els.customizeDrawer.setAttribute('aria-hidden', 'false');
    els.customizeBtn.setAttribute('aria-expanded', 'true');
    els.drawerCloseBtn.focus();

    // Refresh Bing gallery in the background if stale or empty
    renderBingGallery();
    ensureBingCacheFresh();
  }

  function closeDrawer() {
    if (!els.customizeDrawer.classList.contains('is-open')) return;

    closeTopLinkForm();
    els.drawerBackdrop.classList.remove('is-visible');
    els.customizeDrawer.classList.remove('is-open');
    els.customizeDrawer.setAttribute('aria-hidden', 'true');
    els.customizeBtn.setAttribute('aria-expanded', 'false');

    window.setTimeout(() => {
      if (!els.customizeDrawer.classList.contains('is-open')) {
        els.drawerBackdrop.hidden = true;
      }
    }, 240);

    if (state.lastFocusedElement instanceof HTMLElement) {
      state.lastFocusedElement.focus();
    }
    state.lastFocusedElement = null;
  }

  /* ========================================================================
     Dynamic Top-Right Links (Max 3)
     ======================================================================== */

  function sanitizeStoredTopLinks(rawLinks) {
    if (!Array.isArray(rawLinks)) return [];
    const cleaned = [];

    for (const item of rawLinks) {
      if (!item || typeof item !== 'object') continue;
      const safeUrl = normalizeShortcutUrl(String(item.url || ''));
      if (!safeUrl) continue;

      const rawName = typeof item.name === 'string' ? item.name.trim() : '';
      const safeName = (rawName || deriveNameFromUrl(safeUrl)).slice(0, 32);
      const safeId =
        typeof item.id === 'string' && item.id.trim()
          ? item.id.trim()
          : generateShortcutId();

      cleaned.push({ id: safeId, name: safeName, url: safeUrl });
      if (cleaned.length >= MAX_TOP_LINKS) break;
    }

    return cleaned;
  }

  function renderTopBarLinks() {
    els.topLinksNav.replaceChildren();
    const visible = state.topLinks.slice(0, MAX_TOP_LINKS);

    if (visible.length === 0) {
      els.topLinksNav.hidden = true;
      return;
    }

    els.topLinksNav.hidden = false;
    const fragment = document.createDocumentFragment();

    for (const item of visible) {
      const safeHref = normalizeShortcutUrl(item.url);
      if (!safeHref) continue;

      const link = document.createElement('a');
      link.className = 'top-link';
      link.href = safeHref;
      link.textContent = item.name;
      fragment.appendChild(link);
    }

    els.topLinksNav.appendChild(fragment);
  }

  function setTopLinkFormError(message) {
    if (!message) {
      els.topLinkFormError.textContent = '';
      els.topLinkFormError.hidden = true;
      return;
    }
    els.topLinkFormError.textContent = message;
    els.topLinkFormError.hidden = false;
  }

  function updateTopLinkSaveState() {
    els.topLinkSaveBtn.disabled = els.topLinkUrlInput.value.trim().length === 0;
  }

  function openTopLinkForm(linkItem) {
    state.editingTopLinkId = linkItem ? linkItem.id : null;
    els.topLinkNameInput.value = linkItem ? linkItem.name : '';
    els.topLinkUrlInput.value = linkItem ? linkItem.url : '';
    setTopLinkFormError('');
    updateTopLinkSaveState();

    els.topLinkForm.hidden = false;
    els.topLinkAddBtn.hidden = true;
    els.topLinkNameInput.focus();
  }

  function closeTopLinkForm() {
    state.editingTopLinkId = null;
    els.topLinkForm.hidden = true;
    els.topLinkForm.reset();
    setTopLinkFormError('');
    els.topLinkAddBtn.hidden = state.topLinks.length >= MAX_TOP_LINKS;
  }

  function renderTopLinksManager() {
    els.topLinksManagerList.replaceChildren();
    const items = state.topLinks.slice(0, MAX_TOP_LINKS);

    els.topLinksEmpty.hidden = items.length > 0;
    els.topLinkAddBtn.hidden =
      !els.topLinkForm.hidden || items.length >= MAX_TOP_LINKS;

    const fragment = document.createDocumentFragment();

    for (const item of items) {
      const li = document.createElement('li');
      li.className = 'top-link-row';

      const info = document.createElement('div');
      info.className = 'top-link-row-info';

      const nameEl = document.createElement('span');
      nameEl.className = 'top-link-row-name';
      nameEl.textContent = item.name;

      const urlEl = document.createElement('span');
      urlEl.className = 'top-link-row-url';
      urlEl.textContent = deriveNameFromUrl(item.url);

      info.appendChild(nameEl);
      info.appendChild(urlEl);

      const actions = document.createElement('div');
      actions.className = 'top-link-row-actions';

      const editBtn = document.createElement('button');
      editBtn.type = 'button';
      editBtn.className = 'row-icon-btn';
      editBtn.setAttribute('aria-label', `Edit ${item.name}`);
      editBtn.title = 'Edit';
      editBtn.appendChild(createSvgIcon(ICON_PATHS.edit, 14, 14));
      editBtn.addEventListener('click', () => openTopLinkForm(item));

      const deleteBtn = document.createElement('button');
      deleteBtn.type = 'button';
      deleteBtn.className = 'row-icon-btn is-danger';
      deleteBtn.setAttribute('aria-label', `Remove ${item.name}`);
      deleteBtn.title = 'Remove';
      deleteBtn.appendChild(createSvgIcon(ICON_PATHS.trash, 14, 14));
      deleteBtn.addEventListener('click', () => removeTopLink(item.id));

      actions.appendChild(editBtn);
      actions.appendChild(deleteBtn);

      li.appendChild(info);
      li.appendChild(actions);
      fragment.appendChild(li);
    }

    els.topLinksManagerList.appendChild(fragment);
  }

  async function saveTopLinks(nextLinks) {
    const sanitized = sanitizeStoredTopLinks(nextLinks);
    state.topLinks = sanitized;
    renderTopBarLinks();
    renderTopLinksManager();

    try {
      await storageSet({ [STORAGE_KEYS.TOP_LINKS]: sanitized });
    } catch {
      // Keep current visual state on storage error
    }
  }

  async function removeTopLink(linkId) {
    if (state.editingTopLinkId === linkId) {
      closeTopLinkForm();
    }
    const filtered = state.topLinks.filter((item) => item.id !== linkId);
    await saveTopLinks(filtered);
  }

  async function handleTopLinkFormSubmit(event) {
    event.preventDefault();
    setTopLinkFormError('');

    const rawUrl = els.topLinkUrlInput.value.trim();
    const normalizedUrl = normalizeShortcutUrl(rawUrl);

    if (!normalizedUrl) {
      setTopLinkFormError('Enter a valid URL (e.g. outlook.live.com).');
      els.topLinkUrlInput.focus();
      return;
    }

    const rawName = els.topLinkNameInput.value.trim();
    const finalName = (rawName || deriveNameFromUrl(normalizedUrl)).slice(0, 32);

    if (state.editingTopLinkId) {
      const updated = state.topLinks.map((item) =>
        item.id === state.editingTopLinkId
          ? { ...item, name: finalName, url: normalizedUrl }
          : item
      );
      closeTopLinkForm();
      await saveTopLinks(updated);
    } else {
      if (state.topLinks.length >= MAX_TOP_LINKS) {
        setTopLinkFormError(`You can add up to ${MAX_TOP_LINKS} top links.`);
        return;
      }
      const next = [
        ...state.topLinks,
        {
          id: generateShortcutId(),
          name: finalName,
          url: normalizedUrl,
        },
      ];
      closeTopLinkForm();
      await saveTopLinks(next);
    }
  }

  /* ========================================================================
     Google Search & Rich Live Suggestions (gws-wiz + Session Cache)
     ======================================================================== */

  const HTML_ENTITY_MAP = {
    amp: '&',
    lt: '<',
    gt: '>',
    quot: '"',
    apos: "'",
    nbsp: ' ',
  };

  function decodeHtmlEntities(text) {
    if (typeof text !== 'string' || !text.includes('&')) return text || '';
    return text.replace(
      /&(?:#x([0-9a-fA-F]+)|#(\d+)|(amp|lt|gt|quot|apos|nbsp));/gi,
      (match, hexCode, decCode, named) => {
        if (hexCode) {
          const cp = Number.parseInt(hexCode, 16);
          return cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : match;
        }
        if (decCode) {
          const cp = Number.parseInt(decCode, 10);
          return cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : match;
        }
        return HTML_ENTITY_MAP[named.toLowerCase()] || match;
      }
    );
  }

  function stripHtmlTags(text) {
    return typeof text === 'string' ? text.replace(/<[^>]*>/g, '') : '';
  }

  /**
   * Safely converts <b>...</b> tags into <strong> DOM nodes without using innerHTML.
   * All other tags are stripped.
   */
  function appendFormattedBoldText(parentEl, rawHtml) {
    if (typeof rawHtml !== 'string' || !rawHtml) return;

    const tagRe = /<\/?b\b[^>]*>|<[^>]*>/gi;
    let lastIndex = 0;
    let inBold = false;
    let match;

    const appendChunk = (chunkText, bold) => {
      const decoded = decodeHtmlEntities(chunkText);
      if (!decoded) return;
      if (bold) {
        const strong = document.createElement('strong');
        strong.textContent = decoded;
        parentEl.appendChild(strong);
      } else {
        parentEl.appendChild(document.createTextNode(decoded));
      }
    };

    while ((match = tagRe.exec(rawHtml)) !== null) {
      if (match.index > lastIndex) {
        appendChunk(rawHtml.slice(lastIndex, match.index), inBold);
      }
      const token = match[0].toLowerCase();
      if (token.startsWith('<b') && !token.startsWith('</')) {
        inBold = true;
      } else if (token.startsWith('</b')) {
        inBold = false;
      }
      lastIndex = tagRe.lastIndex;
    }

    if (lastIndex < rawHtml.length) {
      appendChunk(rawHtml.slice(lastIndex), inBold);
    }
  }

  function sanitizeSuggestionImageUrl(rawUrl) {
    if (typeof rawUrl !== 'string') return null;
    const trimmed = rawUrl.trim();
    if (!trimmed) return null;

    if (isSafeImageDataUrl(trimmed)) {
      return trimmed;
    }

    const candidate = trimmed.startsWith('//') ? `https:${trimmed}` : trimmed;
    const parsed = parseSafeHttpUrl(candidate);
    if (!parsed || parsed.protocol !== 'https:') {
      return null;
    }
    return parsed.href;
  }

  /**
   * Safely parses window.google.ac.h([...]) or )]}'-prefixed responses via JSON.parse without eval.
   */
  function parseGwsWizResponse(rawText) {
    if (typeof rawText !== 'string') return [];
    let cleaned = rawText.trim();
    if (!cleaned) return [];

    // Strip optional XSSI prefix: )]}'
    cleaned = cleaned.replace(/^\)\]\}'\s*/, '');

    // Strip optional window.google.ac.h(...) JSONP wrapper
    const jsonpPrefixRe = /^(?:window\.)?google\.ac\.h\(\s*/;
    if (jsonpPrefixRe.test(cleaned)) {
      cleaned = cleaned.replace(jsonpPrefixRe, '').replace(/\s*\)\s*;?\s*$/, '');
    }

    const parsed = JSON.parse(cleaned);
    const rawEntries =
      Array.isArray(parsed) && Array.isArray(parsed[0]) ? parsed[0] : [];

    const results = [];
    const seenIndexByKey = new Map();

    for (const entry of rawEntries) {
      if (!Array.isArray(entry) || typeof entry[0] !== 'string') continue;

      const rawHtml = entry[0];
      const query = decodeHtmlEntities(stripHtmlTags(rawHtml)).trim();
      if (!query) continue;

      const meta =
        entry[3] && typeof entry[3] === 'object' && !Array.isArray(entry[3])
          ? entry[3]
          : null;

      const entityTitle =
        meta && typeof meta.zh === 'string' ? meta.zh.trim() : '';
      const subtitle =
        meta && typeof meta.zi === 'string'
          ? decodeHtmlEntities(stripHtmlTags(meta.zi)).trim()
          : '';
      const imageUrl = meta ? sanitizeSuggestionImageUrl(meta.zs) : null;

      const suggestion = {
        query,
        displayHtml: entityTitle || rawHtml,
        subtitle,
        imageUrl,
      };

      const dedupeKey = query.toLowerCase();
      if (seenIndexByKey.has(dedupeKey)) {
        const existingIndex = seenIndexByKey.get(dedupeKey);
        const existing = results[existingIndex];
        const isRicher =
          Boolean(suggestion.imageUrl || suggestion.subtitle) &&
          !existing.imageUrl &&
          !existing.subtitle;
        if (isRicher) {
          results[existingIndex] = suggestion;
        }
        continue;
      }

      seenIndexByKey.set(dedupeKey, results.length);
      results.push(suggestion);
      if (results.length >= MAX_SUGGESTIONS) break;
    }

    return results;
  }

  function getSuggestCacheKey(query) {
    return query.trim().toLowerCase();
  }

  function setCachedSuggestions(cacheKey, items) {
    if (suggestionCache.has(cacheKey)) {
      suggestionCache.delete(cacheKey);
    } else if (suggestionCache.size >= SUGGEST_CACHE_MAX_SIZE) {
      const oldestKey = suggestionCache.keys().next().value;
      if (oldestKey !== undefined) {
        suggestionCache.delete(oldestKey);
      }
    }
    suggestionCache.set(cacheKey, items);
  }

  function abortPendingSuggestionRequest() {
    if (suggestAbortController) {
      suggestAbortController.abort();
      suggestAbortController = null;
    }
  }

  function openSuggestions() {
    if (state.suggestions.length === 0) return;
    els.searchWrapper.classList.add('is-open');
    els.searchInput.setAttribute('aria-expanded', 'true');
  }

  function closeSuggestions() {
    els.searchWrapper.classList.remove('is-open');
    els.searchInput.setAttribute('aria-expanded', 'false');
    els.searchInput.removeAttribute('aria-activedescendant');
    state.activeSuggestionIndex = -1;
    updateActiveSuggestionStyles();
  }

  function clearSuggestions() {
    state.suggestions = [];
    state.activeSuggestionIndex = -1;
    els.suggestionsList.replaceChildren();
    closeSuggestions();
  }

  function createStandardSuggestionIcon() {
    const iconWrap = document.createElement('span');
    iconWrap.className = 'suggestion-icon';
    iconWrap.appendChild(createSvgIcon(ICON_PATHS.search, 18, 18));
    return iconWrap;
  }

  function renderSuggestions(suggestions) {
    state.suggestions = suggestions;
    state.activeSuggestionIndex = -1;
    els.suggestionsList.replaceChildren();

    if (suggestions.length === 0) {
      closeSuggestions();
      return;
    }

    const fragment = document.createDocumentFragment();

    suggestions.forEach((item, index) => {
      const li = document.createElement('li');
      li.className = 'suggestion-item';
      li.id = `suggestion-option-${index}`;
      li.setAttribute('role', 'option');
      li.setAttribute('aria-selected', 'false');

      const hasThumb = Boolean(item.imageUrl);
      const hasSubtitle = Boolean(item.subtitle);

      if (hasThumb || hasSubtitle) {
        li.classList.add('has-rich-meta');
      }

      if (hasThumb) {
        li.classList.add('has-thumbnail');
        const thumbImg = document.createElement('img');
        thumbImg.className = 'suggestion-thumb';
        thumbImg.width = 32;
        thumbImg.height = 32;
        thumbImg.alt = '';
        thumbImg.decoding = 'async';
        thumbImg.referrerPolicy = 'no-referrer';
        thumbImg.src = item.imageUrl;

        thumbImg.addEventListener(
          'error',
          () => {
            if (!thumbImg.parentNode) return;
            thumbImg.replaceWith(createStandardSuggestionIcon());
            li.classList.remove('has-thumbnail');
            if (!hasSubtitle) {
              li.classList.remove('has-rich-meta');
            }
          },
          { once: true }
        );

        li.appendChild(thumbImg);
      } else {
        li.appendChild(createStandardSuggestionIcon());
      }

      const contentWrap = document.createElement('div');
      contentWrap.className = 'suggestion-content';

      const textEl = document.createElement('span');
      textEl.className = 'suggestion-text';
      appendFormattedBoldText(textEl, item.displayHtml);
      contentWrap.appendChild(textEl);

      if (hasSubtitle) {
        const subtitleEl = document.createElement('span');
        subtitleEl.className = 'suggestion-subtitle';
        subtitleEl.textContent = item.subtitle;
        contentWrap.appendChild(subtitleEl);
      }

      li.appendChild(contentWrap);

      li.addEventListener('mouseenter', () => {
        state.activeSuggestionIndex = index;
        updateActiveSuggestionStyles();
      });

      // Prevent input blur from canceling the click selection
      li.addEventListener('mousedown', (event) => {
        event.preventDefault();
      });

      li.addEventListener('click', () => {
        navigateToQuery(item.query);
      });

      fragment.appendChild(li);
    });

    els.suggestionsList.appendChild(fragment);
    openSuggestions();
  }

  function updateActiveSuggestionStyles() {
    const items = els.suggestionsList.children;
    for (let i = 0; i < items.length; i += 1) {
      const isActive = i === state.activeSuggestionIndex;
      items[i].classList.toggle('is-active', isActive);
      items[i].setAttribute('aria-selected', String(isActive));
    }

    if (state.activeSuggestionIndex >= 0 && items[state.activeSuggestionIndex]) {
      els.searchInput.setAttribute(
        'aria-activedescendant',
        items[state.activeSuggestionIndex].id
      );
    } else {
      els.searchInput.removeAttribute('aria-activedescendant');
    }
  }

  async function decodeResponseText(response) {
    const contentType = response.headers.get('content-type') || '';
    const charsetMatch = contentType.match(/charset=([^\s;]+)/i);
    const charset = charsetMatch ? charsetMatch[1].replace(/["']/g, '') : 'utf-8';

    try {
      const buffer = await response.arrayBuffer();
      const decoder = new TextDecoder(charset);
      return decoder.decode(buffer);
    } catch {
      return response.text();
    }
  }

  async function fetchSuggestions(query) {
    abortPendingSuggestionRequest();

    const trimmed = query.trim();
    if (!trimmed) {
      clearSuggestions();
      return;
    }

    const cacheKey = getSuggestCacheKey(trimmed);
    if (suggestionCache.has(cacheKey)) {
      renderSuggestions(suggestionCache.get(cacheKey));
      return;
    }

    const controller = new AbortController();
    suggestAbortController = controller;

    try {
      const response = await fetch(`${SUGGEST_ENDPOINT}${encodeURIComponent(trimmed)}`, {
        method: 'GET',
        signal: controller.signal,
        credentials: 'omit',
      });

      if (!response.ok) {
        clearSuggestions();
        return;
      }

      const rawText = await decodeResponseText(response);
      const suggestions = parseGwsWizResponse(rawText);

      // Store successful response in the session cache
      setCachedSuggestions(cacheKey, suggestions);

      // Ignore stale responses if the user has already modified the query
      if (getSuggestCacheKey(els.searchInput.value) !== cacheKey) {
        return;
      }

      renderSuggestions(suggestions);
    } catch (error) {
      if (error && error.name === 'AbortError') return;
      clearSuggestions();
    } finally {
      if (suggestAbortController === controller) {
        suggestAbortController = null;
      }
    }
  }

  function handleSearchInput() {
    const value = els.searchInput.value;
    state.originalQuery = value;
    state.activeSuggestionIndex = -1;

    if (suggestDebounceTimer !== null) {
      window.clearTimeout(suggestDebounceTimer);
      suggestDebounceTimer = null;
    }

    // Abort any in-flight suggestion request immediately on new input
    abortPendingSuggestionRequest();

    const trimmed = value.trim();
    if (!trimmed) {
      clearSuggestions();
      return;
    }

    // Serve immediately from session cache when available
    const cacheKey = getSuggestCacheKey(trimmed);
    if (suggestionCache.has(cacheKey)) {
      renderSuggestions(suggestionCache.get(cacheKey));
      return;
    }

    suggestDebounceTimer = window.setTimeout(() => {
      suggestDebounceTimer = null;
      fetchSuggestions(value);
    }, SUGGEST_DEBOUNCE_MS);
  }

  function handleSearchKeyDown(event) {
    const isOpen = els.searchWrapper.classList.contains('is-open');
    const count = state.suggestions.length;

    if (event.key === 'ArrowDown') {
      if (count === 0) return;
      event.preventDefault();

      if (!isOpen) {
        openSuggestions();
        state.activeSuggestionIndex = 0;
      } else if (state.activeSuggestionIndex < count - 1) {
        state.activeSuggestionIndex += 1;
      } else {
        state.activeSuggestionIndex = -1;
      }

      els.searchInput.value =
        state.activeSuggestionIndex === -1
          ? state.originalQuery
          : state.suggestions[state.activeSuggestionIndex].query;
      updateActiveSuggestionStyles();
      return;
    }

    if (event.key === 'ArrowUp') {
      if (count === 0) return;
      event.preventDefault();

      if (!isOpen) {
        openSuggestions();
        state.activeSuggestionIndex = count - 1;
      } else if (state.activeSuggestionIndex > 0) {
        state.activeSuggestionIndex -= 1;
      } else if (state.activeSuggestionIndex === 0) {
        state.activeSuggestionIndex = -1;
      } else {
        state.activeSuggestionIndex = count - 1;
      }

      els.searchInput.value =
        state.activeSuggestionIndex === -1
          ? state.originalQuery
          : state.suggestions[state.activeSuggestionIndex].query;
      updateActiveSuggestionStyles();
      return;
    }

    if (event.key === 'Escape' && isOpen) {
      event.preventDefault();
      if (state.activeSuggestionIndex !== -1) {
        els.searchInput.value = state.originalQuery;
      }
      closeSuggestions();
    }
  }

  function navigateToQuery(rawValue) {
    const destination = resolveSearchDestination(rawValue);
    if (!destination) return;
    closeSuggestions();
    window.location.assign(destination);
  }

  function handleSearchSubmit(event) {
    event.preventDefault();
    const activeItem =
      state.activeSuggestionIndex >= 0
        ? state.suggestions[state.activeSuggestionIndex]
        : null;
    const selectedText = activeItem ? activeItem.query : els.searchInput.value;

    navigateToQuery(selectedText);
  }

  /* ========================================================================
     Shortcuts Management & Rendering
     ======================================================================== */

  function generateShortcutId() {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
      return crypto.randomUUID();
    }
    return `sc-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
  }

  function sanitizeStoredShortcuts(rawShortcuts) {
    if (!Array.isArray(rawShortcuts)) return [];
    const cleaned = [];

    for (const item of rawShortcuts) {
      if (!item || typeof item !== 'object') continue;
      const safeUrl = normalizeShortcutUrl(String(item.url || ''));
      if (!safeUrl) continue;

      const rawName = typeof item.name === 'string' ? item.name.trim() : '';
      const safeName = (rawName || deriveNameFromUrl(safeUrl)).slice(0, 60);
      const safeId =
        typeof item.id === 'string' && item.id.trim()
          ? item.id.trim()
          : generateShortcutId();

      cleaned.push({ id: safeId, name: safeName, url: safeUrl });
      if (cleaned.length >= MAX_SHORTCUTS) break;
    }

    return cleaned;
  }

  function getFallbackColor(seedText) {
    let hash = 0;
    for (let i = 0; i < seedText.length; i += 1) {
      hash = (hash * 31 + seedText.charCodeAt(i)) >>> 0;
    }
    return FALLBACK_COLORS[hash % FALLBACK_COLORS.length];
  }

  function createFallbackLetterIcon(name, hostname) {
    const source = (name || hostname || '?').trim();
    const firstChar = Array.from(source)[0] || '?';
    const badge = document.createElement('span');
    badge.className = 'shortcut-fallback-letter';
    badge.style.backgroundColor = getFallbackColor(hostname || source);
    badge.textContent = firstChar.toLocaleUpperCase();
    badge.setAttribute('aria-hidden', 'true');
    return badge;
  }

  function createShortcutIconElement(shortcut) {
    const circle = document.createElement('div');
    circle.className = 'shortcut-icon-circle';

    const hostname = extractHostname(shortcut.url);
    if (!hostname) {
      circle.appendChild(createFallbackLetterIcon(shortcut.name, ''));
      return circle;
    }

    const img = document.createElement('img');
    img.className = 'shortcut-favicon';
    img.alt = '';
    img.width = 24;
    img.height = 24;
    img.decoding = 'async';
    img.referrerPolicy = 'no-referrer';
    img.src = `${FAVICON_ENDPOINT}${encodeURIComponent(hostname)}&sz=64`;

    const showFallback = () => {
      if (!circle.isConnected && circle.contains(img)) {
        circle.replaceChildren(createFallbackLetterIcon(shortcut.name, hostname));
        return;
      }
      circle.replaceChildren(createFallbackLetterIcon(shortcut.name, hostname));
    };

    img.addEventListener('error', showFallback, { once: true });
    img.addEventListener(
      'load',
      () => {
        if (img.naturalWidth === 0) {
          showFallback();
        }
      },
      { once: true }
    );

    circle.appendChild(img);
    return circle;
  }

  function closeActiveShortcutMenu() {
    if (!state.openMenuId) return;
    state.openMenuId = null;

    const openTiles = els.shortcutsGrid.querySelectorAll('.shortcut-tile.menu-open');
    openTiles.forEach((tile) => {
      tile.classList.remove('menu-open');
      const popover = tile.querySelector('.shortcut-popover');
      if (popover) popover.remove();
      const menuBtn = tile.querySelector('.shortcut-menu-btn');
      if (menuBtn) menuBtn.setAttribute('aria-expanded', 'false');
    });
  }

  function openShortcutMenu(shortcut, tileEl, menuBtnEl) {
    const wasSameMenu = state.openMenuId === shortcut.id;
    closeActiveShortcutMenu();
    if (wasSameMenu) return;

    state.openMenuId = shortcut.id;
    tileEl.classList.add('menu-open');
    menuBtnEl.setAttribute('aria-expanded', 'true');

    const popover = document.createElement('div');
    popover.className = 'shortcut-popover';
    popover.setAttribute('role', 'menu');

    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'shortcut-popover-item';
    editBtn.setAttribute('role', 'menuitem');
    editBtn.appendChild(createSvgIcon(ICON_PATHS.edit, 15, 15));
    const editLabel = document.createElement('span');
    editLabel.textContent = 'Edit';
    editBtn.appendChild(editLabel);
    editBtn.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      closeActiveShortcutMenu();
      openShortcutModal(shortcut);
    });

    const removeBtn = document.createElement('button');
    removeBtn.type = 'button';
    removeBtn.className = 'shortcut-popover-item is-danger';
    removeBtn.setAttribute('role', 'menuitem');
    removeBtn.appendChild(createSvgIcon(ICON_PATHS.trash, 15, 15));
    const removeLabel = document.createElement('span');
    removeLabel.textContent = 'Remove';
    removeBtn.appendChild(removeLabel);
    removeBtn.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      closeActiveShortcutMenu();
      removeShortcut(shortcut.id);
    });

    popover.appendChild(editBtn);
    popover.appendChild(removeBtn);
    tileEl.appendChild(popover);
  }

  function createShortcutTile(shortcut) {
    const tile = document.createElement('div');
    tile.className = 'shortcut-tile';
    tile.dataset.shortcutId = shortcut.id;

    const link = document.createElement('a');
    link.className = 'shortcut-link';
    link.href = shortcut.url;
    link.title = shortcut.name;

    const iconCircle = createShortcutIconElement(shortcut);
    const titleEl = document.createElement('span');
    titleEl.className = 'shortcut-title';
    titleEl.textContent = shortcut.name;

    link.appendChild(iconCircle);
    link.appendChild(titleEl);

    const menuBtn = document.createElement('button');
    menuBtn.type = 'button';
    menuBtn.className = 'shortcut-menu-btn';
    menuBtn.setAttribute('aria-label', `${shortcut.name} shortcut options`);
    menuBtn.setAttribute('aria-haspopup', 'menu');
    menuBtn.setAttribute('aria-expanded', 'false');
    menuBtn.appendChild(createSvgIcon(ICON_PATHS.moreVert, 18, 18));

    menuBtn.addEventListener('click', (event) => {
      event.preventDefault();
      event.stopPropagation();
      openShortcutMenu(shortcut, tile, menuBtn);
    });

    tile.appendChild(link);
    tile.appendChild(menuBtn);
    return tile;
  }

  function createAddShortcutTile() {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'shortcut-tile shortcut-tile-add';
    btn.setAttribute('aria-label', 'Add shortcut');

    const circle = document.createElement('div');
    circle.className = 'shortcut-icon-circle';
    circle.appendChild(createSvgIcon(ICON_PATHS.plus, 22, 22));

    const label = document.createElement('span');
    label.className = 'shortcut-title';
    label.textContent = 'Add shortcut';

    btn.appendChild(circle);
    btn.appendChild(label);
    btn.addEventListener('click', () => {
      closeActiveShortcutMenu();
      openShortcutModal(null);
    });

    return btn;
  }

  function renderShortcuts() {
    state.openMenuId = null;
    els.shortcutsGrid.replaceChildren();

    const fragment = document.createDocumentFragment();
    const visibleShortcuts = state.shortcuts.slice(0, MAX_SHORTCUTS);

    for (const shortcut of visibleShortcuts) {
      fragment.appendChild(createShortcutTile(shortcut));
    }

    if (visibleShortcuts.length < MAX_SHORTCUTS) {
      fragment.appendChild(createAddShortcutTile());
    }

    els.shortcutsGrid.appendChild(fragment);
  }

  async function saveShortcuts(nextShortcuts) {
    const sanitized = sanitizeStoredShortcuts(nextShortcuts);
    state.shortcuts = sanitized;
    renderShortcuts();
    try {
      await storageSet({ [STORAGE_KEYS.SHORTCUTS]: sanitized });
    } catch {
      // Keep current visual state on storage error
    }
  }

  async function removeShortcut(shortcutId) {
    const filtered = state.shortcuts.filter((item) => item.id !== shortcutId);
    await saveShortcuts(filtered);
  }

  /* ========================================================================
     Add / Edit Shortcut Modal
     ======================================================================== */

  function setModalError(message) {
    if (!message) {
      els.shortcutFormError.textContent = '';
      els.shortcutFormError.hidden = true;
      return;
    }
    els.shortcutFormError.textContent = message;
    els.shortcutFormError.hidden = false;
  }

  function updateModalSaveState() {
    els.modalSaveBtn.disabled = els.shortcutUrlInput.value.trim().length === 0;
  }

  function openShortcutModal(shortcut) {
    closeSuggestions();
    state.lastFocusedElement = document.activeElement;
    state.editingShortcutId = shortcut ? shortcut.id : null;

    els.modalTitle.textContent = shortcut ? 'Edit shortcut' : 'Add shortcut';
    els.shortcutNameInput.value = shortcut ? shortcut.name : '';
    els.shortcutUrlInput.value = shortcut ? shortcut.url : '';
    setModalError('');
    updateModalSaveState();

    els.modalBackdrop.hidden = false;
    els.shortcutNameInput.focus();
  }

  function closeShortcutModal() {
    if (els.modalBackdrop.hidden) return;

    els.modalBackdrop.hidden = true;
    state.editingShortcutId = null;
    els.shortcutForm.reset();
    setModalError('');

    if (state.lastFocusedElement instanceof HTMLElement) {
      state.lastFocusedElement.focus();
    }
    state.lastFocusedElement = null;
  }

  async function handleShortcutFormSubmit(event) {
    event.preventDefault();
    setModalError('');

    const rawUrl = els.shortcutUrlInput.value.trim();
    const normalizedUrl = normalizeShortcutUrl(rawUrl);

    if (!normalizedUrl) {
      setModalError('Please enter a valid web address (e.g. https://github.com).');
      els.shortcutUrlInput.focus();
      return;
    }

    const rawName = els.shortcutNameInput.value.trim();
    const finalName = (rawName || deriveNameFromUrl(normalizedUrl)).slice(0, 60);

    if (state.editingShortcutId) {
      const updated = state.shortcuts.map((item) =>
        item.id === state.editingShortcutId
          ? { ...item, name: finalName, url: normalizedUrl }
          : item
      );
      await saveShortcuts(updated);
    } else {
      if (state.shortcuts.length >= MAX_SHORTCUTS) {
        setModalError(`You can add up to ${MAX_SHORTCUTS} shortcuts.`);
        return;
      }
      const next = [
        ...state.shortcuts,
        {
          id: generateShortcutId(),
          name: finalName,
          url: normalizedUrl,
        },
      ];
      await saveShortcuts(next);
    }

    closeShortcutModal();
  }

  /* ========================================================================
     Event Listeners & Initialization
     ======================================================================== */

  function bindEvents() {
    // Search & live suggestions
    els.searchInput.addEventListener('input', handleSearchInput);
    els.searchInput.addEventListener('keydown', handleSearchKeyDown);
    els.searchInput.addEventListener('focus', () => {
      if (state.suggestions.length > 0 && els.searchInput.value.trim()) {
        openSuggestions();
      }
    });
    els.searchForm.addEventListener('submit', handleSearchSubmit);

    // Customize drawer
    els.customizeBtn.addEventListener('click', openDrawer);
    els.drawerCloseBtn.addEventListener('click', closeDrawer);
    els.drawerBackdrop.addEventListener('click', closeDrawer);

    els.themeDarkBtn.addEventListener('click', () => selectTheme('dark'));
    els.themeLightBtn.addEventListener('click', () => selectTheme('light'));

    for (const [mode, btn] of Object.entries(els.modeButtons)) {
      if (!btn) continue;
      btn.addEventListener('click', () => selectBgMode(mode));
    }

    els.bingRetryBtn.addEventListener('click', () => ensureBingCacheFresh({ force: true }));

    els.bgPreviewBox.addEventListener('click', () => {
      if (isSafeImageDataUrl(state.bgImage)) {
        selectFixedWallpaper({ source: 'upload', url: state.bgImage });
      } else {
        els.bgFileInput.click();
      }
    });

    els.bgUploadBtn.addEventListener('click', () => els.bgFileInput.click());
    els.bgFileInput.addEventListener('change', handleBgFileChange);
    els.bgRemoveBtn.addEventListener('click', handleRemoveBgImage);

    // Top links manager
    els.topLinkAddBtn.addEventListener('click', () => openTopLinkForm(null));
    els.topLinkCancelBtn.addEventListener('click', closeTopLinkForm);
    els.topLinkUrlInput.addEventListener('input', () => {
      setTopLinkFormError('');
      updateTopLinkSaveState();
    });
    els.topLinkForm.addEventListener('submit', handleTopLinkFormSubmit);

    // Shortcut modal
    els.shortcutUrlInput.addEventListener('input', () => {
      setModalError('');
      updateModalSaveState();
    });
    els.shortcutForm.addEventListener('submit', handleShortcutFormSubmit);
    els.modalCancelBtn.addEventListener('click', closeShortcutModal);
    els.modalBackdrop.addEventListener('click', (event) => {
      if (event.target === els.modalBackdrop) {
        closeShortcutModal();
      }
    });

    // Close open suggestions or shortcut menu on outside clicks
    document.addEventListener('click', (event) => {
      const target = event.target;
      if (!(target instanceof Node)) return;

      if (!els.searchWrapper.contains(target)) {
        closeSuggestions();
      }

      if (state.openMenuId && !target.closest('.shortcut-tile.menu-open')) {
        closeActiveShortcutMenu();
      }
    });

    // Global Escape key handling
    document.addEventListener('keydown', (event) => {
      if (event.key !== 'Escape') return;

      if (!els.modalBackdrop.hidden) {
        event.preventDefault();
        closeShortcutModal();
        return;
      }

      if (els.customizeDrawer.classList.contains('is-open')) {
        event.preventDefault();
        if (!els.topLinkForm.hidden) {
          closeTopLinkForm();
          return;
        }
        closeDrawer();
        return;
      }

      if (state.openMenuId) {
        event.preventDefault();
        closeActiveShortcutMenu();
      }
    });

    // Sync preferences in real time across multiple open New Tab pages
    if (hasChromeStorage() && chrome.storage.onChanged) {
      chrome.storage.onChanged.addListener((changes, areaName) => {
        if (areaName !== 'local') return;

        if (changes[STORAGE_KEYS.THEME]) {
          applyTheme(changes[STORAGE_KEYS.THEME].newValue);
        }

        if (changes[STORAGE_KEYS.BING_CACHE]) {
          state.bingCache = sanitizeStoredBingCache(
            changes[STORAGE_KEYS.BING_CACHE].newValue
          );
          renderBingGallery();
        }

        let shouldReapplyWallpaper = false;

        if (changes[STORAGE_KEYS.BG_IMAGE]) {
          const val = changes[STORAGE_KEYS.BG_IMAGE].newValue;
          state.bgImage = isSafeImageDataUrl(val) ? val : null;
          updateLocalUploadPreviewUI();
          if (state.bgMode === BG_MODES.FIXED) {
            shouldReapplyWallpaper = true;
          }
        }

        if (changes[STORAGE_KEYS.BG_SELECTED]) {
          state.bgSelected = sanitizeStoredWallpaperItem(
            changes[STORAGE_KEYS.BG_SELECTED].newValue
          );
          if (state.bgMode === BG_MODES.FIXED) {
            shouldReapplyWallpaper = true;
          }
        }

        if (changes[STORAGE_KEYS.BG_MODE]) {
          const nextMode = changes[STORAGE_KEYS.BG_MODE].newValue;
          state.bgMode = VALID_BG_MODES.has(nextMode) ? nextMode : BG_MODES.NONE;
          updateBgModeUI();
          shouldReapplyWallpaper = true;
        }

        if (shouldReapplyWallpaper) {
          applyWallpaperForCurrentMode({ isInitialLoad: false });
        }

        if (changes[STORAGE_KEYS.SHORTCUTS]) {
          state.shortcuts = sanitizeStoredShortcuts(
            changes[STORAGE_KEYS.SHORTCUTS].newValue
          );
          renderShortcuts();
        }

        if (changes[STORAGE_KEYS.TOP_LINKS]) {
          state.topLinks = sanitizeStoredTopLinks(
            changes[STORAGE_KEYS.TOP_LINKS].newValue
          );
          renderTopBarLinks();
          renderTopLinksManager();
        }
      });
    }
  }

  async function init() {
    bindEvents();

    try {
      const stored = await storageGet([
        STORAGE_KEYS.THEME,
        STORAGE_KEYS.BG_IMAGE,
        STORAGE_KEYS.BG_MODE,
        STORAGE_KEYS.BG_SELECTED,
        STORAGE_KEYS.BG_LAST_PER_TAB_URL,
        STORAGE_KEYS.BING_CACHE,
        STORAGE_KEYS.SHORTCUTS,
        STORAGE_KEYS.TOP_LINKS,
      ]);

      applyTheme(stored[STORAGE_KEYS.THEME] === 'light' ? 'light' : 'dark');

      state.bgImage = isSafeImageDataUrl(stored[STORAGE_KEYS.BG_IMAGE])
        ? stored[STORAGE_KEYS.BG_IMAGE]
        : null;
      state.bingCache = sanitizeStoredBingCache(stored[STORAGE_KEYS.BING_CACHE]);
      state.bgSelected = sanitizeStoredWallpaperItem(stored[STORAGE_KEYS.BG_SELECTED]);
      state.bgLastPerTabUrl =
        typeof stored[STORAGE_KEYS.BG_LAST_PER_TAB_URL] === 'string'
          ? stored[STORAGE_KEYS.BG_LAST_PER_TAB_URL]
          : null;

      // Seamless migration for users who previously stored only bgImage
      if (VALID_BG_MODES.has(stored[STORAGE_KEYS.BG_MODE])) {
        state.bgMode = stored[STORAGE_KEYS.BG_MODE];
      } else if (state.bgImage) {
        state.bgMode = BG_MODES.FIXED;
        state.bgSelected = sanitizeStoredWallpaperItem({
          source: 'upload',
          url: state.bgImage,
        });
      } else {
        state.bgMode = BG_MODES.NONE;
      }

      if (stored[STORAGE_KEYS.SHORTCUTS] === undefined) {
        state.shortcuts = DEFAULT_SHORTCUTS.map((item) => ({ ...item }));
        await storageSet({ [STORAGE_KEYS.SHORTCUTS]: state.shortcuts });
      } else {
        state.shortcuts = sanitizeStoredShortcuts(stored[STORAGE_KEYS.SHORTCUTS]);
      }

      if (stored[STORAGE_KEYS.TOP_LINKS] === undefined) {
        state.topLinks = DEFAULT_TOP_LINKS.map((item) => ({ ...item }));
        await storageSet({ [STORAGE_KEYS.TOP_LINKS]: state.topLinks });
      } else {
        state.topLinks = sanitizeStoredTopLinks(stored[STORAGE_KEYS.TOP_LINKS]);
      }
    } catch {
      applyTheme('dark');
      state.bgMode = BG_MODES.NONE;
      state.bgImage = null;
      state.bgSelected = null;
      state.shortcuts = DEFAULT_SHORTCUTS.map((item) => ({ ...item }));
      state.topLinks = DEFAULT_TOP_LINKS.map((item) => ({ ...item }));
    }

    renderTopBarLinks();
    renderTopLinksManager();
    renderShortcuts();
    updateBgModeUI();
    renderBingGallery();
    els.searchInput.focus();

    // Apply active wallpaper immediately from local cache to avoid flicker
    applyWallpaperForCurrentMode({ isInitialLoad: true });

    // Refresh Bing wallpaper cache in the background at most once per day
    if (!isBingCacheCurrent()) {
      ensureBingCacheFresh();
    }
  }

  init();
})();
