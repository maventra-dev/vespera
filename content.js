// content.js — Vespera Universal Eye-Comfort Dark Mode Engine
(() => {
  "use strict";

  const CORE_STYLE_ID = "zld-style-core";
  const SMART_STYLE_ID = "zld-style-smart";
  const GUARD_STYLE_ID = "zld-style-guard";
  const CACHE_KEY = "zld_fast_cache_v5";
  const SCHEMA_VERSION = 4;
  const IS_TOP_FRAME = (() => {
    try {
      return window.self === window.top;
    } catch {
      return false;
    }
  })();

  // Zero-allocation early exit for invisible ad, pixel, and telemetry subframes
  if (!IS_TOP_FRAME) {
    const subHost = location.hostname || "";
    if (/(?:^|\.)(?:doubleclick\.net|googlesyndication\.com|googletagmanager\.com|google-analytics\.com|googleadservices\.com|criteo\.(?:com|net)|taboola\.com|outbrain\.com|hotjar\.com|clarity\.ms|facebook\.net|connect\.facebook\.com|tiktokw\.us|adjust\.com|appsflyer\.com)$/i.test(subHost)) {
      return;
    }
    try {
      const fe = window.frameElement;
      if (fe && (fe.hidden || fe.getAttribute("aria-hidden") === "true" || fe.style.display === "none" || fe.style.visibility === "hidden")) {
        return;
      }
    } catch {
      // Cross-origin frameElement access restricted — continue normally
    }
  }

  function resolveEffectiveHost() {
    if (IS_TOP_FRAME && location.hostname) return location.hostname;
    try {
      const origins = location.ancestorOrigins;
      if (origins && origins.length > 0) {
        const topOrigin = origins[origins.length - 1];
        if (topOrigin && topOrigin !== "null") {
          const h = new URL(topOrigin).hostname;
          if (h) return h;
        }
      }
    } catch {
      // Ignore restricted ancestorOrigins
    }
    try {
      if (document.referrer) {
        const h = new URL(document.referrer).hostname;
        if (h) return h;
      }
    } catch {
      // Ignore invalid referrer
    }
    return location.hostname || "";
  }

  const HOST = resolveEffectiveHost();

  const DEFAULTS = {
    schemaVersion: SCHEMA_VERSION,
    globalEnabled: true,
    listMode: "all", // "all" | "whitelist"
    autoSkipDark: true,
    defaults: {
      mode: "smart",     // "smart" (Natural Matte) | "oled" | "palette" | "filter"
      bgTone: 0,         // -15 .. +15 — 0 CSS filter on root!
      fgTone: 84,        // 72 .. 96 (%) — 84% (~10.2:1) prevents halation & eye strain!
      warmth: 6,         // 0 .. 35 (%) — 6% neutralizes harsh 460nm blue spike!
      dimImages: true,   // softens blinding #ffffff product/article photos (0 text filter!)
      crispFonts: false, // optional HiDPI antialiased hint
      protectMedia: true,
      protectCanvas: false
    },
    sites: {}
  };

  let currentConfig = null;
  let currentEffective = { ...DEFAULTS.defaults };
  let detectedNativeDark = false;
  let lastAppliedState = { active: false, reason: "init", mode: "smart", host: HOST };
  let smartEngineActive = false;
  let docObserver = null;
  let rebuildTimer = null;
  let guardFrameId = null;
  let guardIdleId = null;
  let lastKnownSheetCount = 0;

  const colorParseCache = new Map();
  const sheetRewriteCache = new WeakMap();
  const remoteSheetCache = new Map();      // url -> CSSStyleSheet (capped)
  const remoteImportDeps = new Map();      // url -> string[] imported child urls
  const remoteFetchedUrls = new Set();     // url set only (0 duplicate CSS strings in RAM!)
  const remoteCssPending = new Set();

  // Tier-2 Zero-Lag Guard state (never mutates el.style, WeakRef-safe!)
  const guardEntries = new Map();          // sig -> { id, rawBg, rawBgRole, rawBgImg, rawFg, rawBd }
  let guardSeq = 0;
  let lastGuardPaletteKey = "";
  let inspectedElements = new WeakSet();
  const pendingScanRoots = new Set();
  const observedShadows = new WeakSet();
  let trackedShadowRefs = [];              // WeakRef<ShadowRoot>[] — never pins detached DOM!
  let latestVarMap = new Map();
  let probeCtx = null;
  let svgImgProbeCanvas = null;
  let svgImgProbeCtx = null;

  const SKIP_SCAN_TAGS = new Set([
    "SCRIPT", "STYLE", "LINK", "META", "HEAD", "TITLE", "BASE", "NOSCRIPT", "TEMPLATE",
    "VIDEO", "AUDIO", "PICTURE", "SOURCE", "TRACK", "CANVAS", "IFRAME", "OBJECT",
    "EMBED", "MAP", "AREA", "BR", "WBR", "PARAM"
  ]);

  const SVG_SHAPE_TAGS = new Set([
    "PATH", "G", "POLYGON", "POLYLINE", "RECT", "CIRCLE", "ELLIPSE", "LINE", "TEXT", "TSPAN"
  ]);

  const FORM_CONTROL_TAGS = new Set(["INPUT", "TEXTAREA", "SELECT", "BUTTON", "TD", "TH", "OPTION", "OPTGROUP"]);

  // Base CSS — Zero `filter:` on <html> in smart / oled / palette modes -> 100% ClearType!
  const CORE_CSS = `
html[data-zld="smart"],
html[data-zld="oled"] {
  color-scheme: dark;
  background-color: var(--zld-surface-base, #1a1b1e);
}
:where(html[data-zld="smart"]),
:where(html[data-zld="smart"] body),
:where(html[data-zld="oled"]),
:where(html[data-zld="oled"] body) {
  background-color: var(--zld-surface-base, #1a1b1e);
  color: var(--zld-fg-primary, #d6d7da);
}
:where(html[data-zld="smart"], html[data-zld="oled"]) :where(
  input:not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="color"]):not([type="file"]):not([type="image"]):not([type="button"]):not([type="submit"]):not([type="reset"]),
  textarea,
  select
) {
  background-color: var(--zld-surface-subtle, #2a2d32);
  color: var(--zld-fg-primary, #d6d7da);
  border-color: var(--zld-border, #2f3239);
}
html[data-zld="smart"] input:-webkit-autofill,
html[data-zld="smart"] input:-webkit-autofill:hover,
html[data-zld="smart"] input:-webkit-autofill:focus,
html[data-zld="smart"] textarea:-webkit-autofill,
html[data-zld="smart"] select:-webkit-autofill,
html[data-zld="oled"] input:-webkit-autofill,
html[data-zld="oled"] input:-webkit-autofill:hover,
html[data-zld="oled"] input:-webkit-autofill:focus,
html[data-zld="oled"] textarea:-webkit-autofill,
html[data-zld="oled"] select:-webkit-autofill {
  -webkit-box-shadow: 0 0 0 1000px var(--zld-surface-subtle, #2a2d32) inset !important;
  -webkit-text-fill-color: var(--zld-fg-primary, #d6d7da) !important;
  caret-color: var(--zld-fg-primary, #d6d7da) !important;
}
html[data-zld-crisp="1"] body {
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
}
html[data-zld="smart"] ::selection,
html[data-zld="oled"] ::selection,
html[data-zld="palette"] ::selection {
  background-color: rgba(74, 144, 226, 0.34);
  color: #f2f4f8;
}
html[data-zld="smart"] ::placeholder,
html[data-zld="oled"] ::placeholder,
html[data-zld="palette"] ::placeholder {
  color: var(--zld-fg-muted, #989ca5) !important;
  opacity: 0.85;
}

/* Eye-comfort anti-glare photo softening (only on bitmap <img>, 0 filter on text -> 100% ClearType!) */
html[data-zld="smart"][data-zld-dim="1"] img:not([src$=".svg" i]):not([src*=".svg?" i]):not([data-zld-svglogo]),
html[data-zld="oled"][data-zld-dim="1"] img:not([src$=".svg" i]):not([src*=".svg?" i]):not([data-zld-svglogo]) {
  filter: brightness(0.86) contrast(1.02);
  transition: filter 0.18s ease;
}
html[data-zld="smart"][data-zld-dim="1"] :is(img:hover, a:hover img),
html[data-zld="oled"][data-zld-dim="1"] :is(img:hover, a:hover img) {
  filter: brightness(0.98) contrast(1.01);
}

/* Rescued dark monochrome inline SVG shapes & SVG wordmark logos */
html[data-zld="smart"] [data-zld-svgf],
html[data-zld="oled"] [data-zld-svgf] {
  fill: var(--zld-fg-primary, #d6d7da) !important;
}
html[data-zld="smart"] [data-zld-svgs],
html[data-zld="oled"] [data-zld-svgs] {
  stroke: var(--zld-fg-primary, #d6d7da) !important;
}
html[data-zld="smart"] img[data-zld-svglogo="1"],
html[data-zld="oled"] img[data-zld-svglogo="1"] {
  filter: invert(0.88) hue-rotate(180deg) !important;
}

/* Vector graphics: SVG text labels & light gridlines */
html[data-zld="smart"] svg :is(text, tspan):is(
  :not([fill]),
  [fill="#000" i], [fill="#000000" i], [fill="black" i],
  [fill="#111" i], [fill="#111827" i], [fill="#1f2937" i], [fill="#0f172a" i],
  [fill="#222" i], [fill="#231f20" i], [fill="#333" i], [fill="#333333" i], [fill="#374151" i], [fill="#334155" i],
  [fill^="rgb(0,"], [fill^="rgb(15,"], [fill^="rgb(17,"], [fill^="rgb(31,"], [fill^="rgb(35,"], [fill^="rgb(51,"], [fill^="rgb(55,"]
),
html[data-zld="oled"] svg :is(text, tspan):is(
  :not([fill]),
  [fill="#000" i], [fill="#000000" i], [fill="black" i],
  [fill="#111" i], [fill="#111827" i], [fill="#1f2937" i], [fill="#0f172a" i],
  [fill="#222" i], [fill="#231f20" i], [fill="#333" i], [fill="#333333" i], [fill="#374151" i], [fill="#334155" i],
  [fill^="rgb(0,"], [fill^="rgb(15,"], [fill^="rgb(17,"], [fill^="rgb(31,"], [fill^="rgb(35,"], [fill^="rgb(51,"], [fill^="rgb(55,"]
) {
  fill: var(--zld-fg-primary, #d6d7da) !important;
}

html[data-zld="smart"] svg :is(text, tspan):is(
  [fill="#4b5563" i], [fill="#475569" i], [fill="#666" i], [fill="#666666" i],
  [fill="#6b7280" i], [fill="#64748b" i], [fill="#71717a" i], [fill="#808080" i], [fill="#888" i],
  [fill^="rgb(75,"], [fill^="rgb(100,"], [fill^="rgb(102,"], [fill^="rgb(107,"], [fill^="rgb(113,"]
),
html[data-zld="oled"] svg :is(text, tspan):is(
  [fill="#4b5563" i], [fill="#475569" i], [fill="#666" i], [fill="#666666" i],
  [fill="#6b7280" i], [fill="#64748b" i], [fill="#71717a" i], [fill="#808080" i], [fill="#888" i],
  [fill^="rgb(75,"], [fill^="rgb(100,"], [fill^="rgb(102,"], [fill^="rgb(107,"], [fill^="rgb(113,"]
) {
  fill: var(--zld-fg-muted, #989ca5) !important;
}

html[data-zld="smart"] svg :is(line, path):is([stroke="#ccc" i], [stroke="#cccccc" i], [stroke="#ddd" i], [stroke="#e5e7eb" i], [stroke="#e2e8f0" i], [stroke="#f3f4f6" i], [stroke="#f1f5f9" i], [stroke="#ebebeb" i]),
html[data-zld="oled"] svg :is(line, path):is([stroke="#ccc" i], [stroke="#cccccc" i], [stroke="#ddd" i], [stroke="#e5e7eb" i], [stroke="#e2e8f0" i], [stroke="#f3f4f6" i], [stroke="#f1f5f9" i], [stroke="#ebebeb" i]) {
  stroke: var(--zld-border, #2f3239) !important;
}

/* Mode 3: Sade Palet (Static CSS, Zero filter, 100% ClearType) */
html[data-zld="palette"] {
  color-scheme: dark !important;
  background-color: var(--zld-surface-base, #1a1b1e) !important;
  min-height: 100vh !important;
}
html[data-zld="palette"] body {
  background-color: var(--zld-surface-base, #1a1b1e) !important;
  color: var(--zld-fg-primary, #d6d7da) !important;
}
html[data-zld="palette"] :where(section, main, article, aside, header, footer, nav, dialog, table, thead, tbody, tfoot, tr, th, td, blockquote, pre, code, div, ul, ol, li, dl, form, fieldset) {
  background-color: var(--zld-surface-elevated, #232529) !important;
  color: var(--zld-fg-primary, #d6d7da) !important;
  border-color: var(--zld-border, #2f3239) !important;
}
html[data-zld="palette"] :where(p, span, h1, h2, h3, h4, h5, h6, li, dt, dd, label, caption, legend, strong, em, small, b) {
  color: var(--zld-fg-primary, #d6d7da) !important;
}
html[data-zld="palette"] a {
  color: #79aef2 !important;
}
html[data-zld="palette"] a:visited {
  color: #b09cf0 !important;
}
html[data-zld="palette"] :where(input, textarea, select, button) {
  background-color: var(--zld-surface-subtle, #2a2d32) !important;
  color: var(--zld-fg-primary, #d6d7da) !important;
  border-color: var(--zld-border, #363a42) !important;
}
html[data-zld="palette"] th {
  background-color: var(--zld-surface-subtle, #282b30) !important;
}

/* Mode 4: GPU Filter fallback (only for WebGL / Canvas-heavy legacy sites) */
html[data-zld="filter"] {
  background-color: #ffffff !important;
  min-height: 100vh !important;
  color-scheme: light !important;
  filter: invert(0.90) hue-rotate(180deg) !important;
}
html[data-zld="filter"]:has(:fullscreen) {
  filter: none !important;
  background-color: #000000 !important;
}
html[data-zld="filter"][data-zld-media="1"] img,
html[data-zld="filter"][data-zld-media="1"] video,
html[data-zld="filter"][data-zld-media="1"] picture,
html[data-zld="filter"][data-zld-media="1"] embed,
html[data-zld="filter"][data-zld-media="1"] object,
html[data-zld="filter"][data-zld-media="1"] iframe[src*="youtube"],
html[data-zld="filter"][data-zld-media="1"] iframe[src*="youtu.be"],
html[data-zld="filter"][data-zld-media="1"] iframe[src*="vimeo"],
html[data-zld="filter"][data-zld-media="1"] iframe[src*="twitch"],
html[data-zld="filter"][data-zld-media="1"] iframe[src*="maps"] {
  filter: invert(1) hue-rotate(180deg) !important;
}
html[data-zld="filter"][data-zld-canvas="1"] canvas {
  filter: invert(1) hue-rotate(180deg) !important;
}
`;

  // ---------- Color Math, Perceptual Luminance & Eye-Comfort Calibration ----------

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function srgbToLinear(channel) {
    const v = channel / 255;
    return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  }

  function relativeLuminance(r, g, b) {
    return 0.2126 * srgbToLinear(r) + 0.7152 * srgbToLinear(g) + 0.0722 * srgbToLinear(b);
  }

  function rgbToHsl(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const l = (max + min) / 2;
    if (max === min) return [0, 0, l];
    const d = max - min;
    const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    let h;
    if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    return [h / 6, s, l];
  }

  function hslToRgb(h, s, l) {
    if (s === 0) {
      const v = Math.round(l * 255);
      return [v, v, v];
    }
    const q = l < 0.5 ? l * (1 + s) : l + s - l * s;
    const p = 2 * l - q;
    const hue2rgb = (t) => {
      if (t < 0) t += 1;
      if (t > 1) t -= 1;
      if (t < 1 / 6) return p + (q - p) * 6 * t;
      if (t < 1 / 2) return q;
      if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
      return p;
    };
    return [
      Math.round(hue2rgb(h + 1 / 3) * 255),
      Math.round(hue2rgb(h) * 255),
      Math.round(hue2rgb(h - 1 / 3) * 255)
    ];
  }

  function hashFnv1a(str, seed = 0x811c9dc5) {
    let h = seed >>> 0;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h >>> 0;
  }

  function computePaletteTokens(settings) {
    const isOled = settings.mode === "oled";
    const bgShift = clamp(Number(settings.bgTone ?? 0), -15, 15) / 250; // -0.06 .. +0.06
    const rawFg = clamp(Number(settings.fgTone ?? 84), 72, 96) / 100;   // 0.72 .. 0.96
    // Prevent halation on OLED canvas unless user explicitly drags brightness high
    const fgTop = isOled && rawFg <= 0.86 ? Math.min(rawFg, 0.83) : rawFg;
    const warmth = clamp(Number(settings.warmth ?? 6), 0, 35) / 100;    // 0 .. 0.35

    // Low-saturation warm-balanced neutral graphite (cuts harsh 460nm blue light without yellowing)
    let neutralHue = 220 / 360;
    let neutralSat = isOled ? 0.045 : 0.055;
    if (warmth > 0.08) {
      const wFactor = clamp((warmth - 0.08) / 0.27, 0, 1);
      neutralHue = ((220 * (1 - wFactor * 0.85) + 38 * (wFactor * 0.85) + 360) % 360) / 360;
      neutralSat = clamp(0.04 + wFactor * 0.12, 0.04, 0.16);
    } else if (warmth > 0.02) {
      neutralSat = 0.038; // pure calm graphite (#1a1b1e / #232529)
    }

    // 4-Level Surface Elevation Hierarchy:
    // Canvas (#1a1b1e) < Card/Header (#232529) < Input/Well (#2a2d32) < Control/Hover (#32363d)
    const baseFloor = isOled
      ? clamp(0.038 + bgShift * 0.65, 0.0, 0.10)
      : clamp(0.106 + bgShift, 0.048, 0.175);
    const elevL = clamp(baseFloor + (isOled ? 0.048 : 0.036), 0.055, 0.22);
    const subtleL = clamp(baseFloor + (isOled ? 0.080 : 0.064), 0.085, 0.25);
    const borderL = clamp(elevL + 0.052, 0.125, 0.28);

    const fgHue = warmth > 0.04 ? 40 / 360 : 220 / 360;
    const fgSat = warmth > 0.08 ? clamp((warmth - 0.04) * 0.32, 0.04, 0.14) : 0.032;
    const mutedL = clamp(fgTop - 0.19, 0.52, 0.72);

    const toCssRgb = (h, s, l) => {
      const [r, g, b] = hslToRgb(h, s, l);
      return `rgb(${r}, ${g}, ${b})`;
    };

    return {
      isOled,
      baseFloor,
      elevL,
      subtleL,
      borderL,
      fgTop,
      warmth,
      neutralHue,
      neutralSat,
      fgHue,
      fgSat,
      surfaceBase: toCssRgb(neutralHue, neutralSat, baseFloor),
      surfaceElevated: toCssRgb(neutralHue, neutralSat, elevL),
      surfaceSubtle: toCssRgb(neutralHue, neutralSat, subtleL),
      border: toCssRgb(neutralHue, neutralSat, borderL),
      fgPrimary: toCssRgb(fgHue, fgSat, fgTop),
      fgMuted: toCssRgb(fgHue, fgSat * 0.8, mutedL),
      cacheKey: `${settings.mode}|${settings.bgTone}|${settings.fgTone}|${settings.warmth}`
    };
  }

  function getProbeContext() {
    if (!probeCtx) {
      const c = document.createElement("canvas");
      c.width = 1;
      c.height = 1;
      probeCtx = c.getContext("2d", { willReadFrequently: true });
    }
    return probeCtx;
  }

  function parseAlphaNum(str) {
    if (str == null || str === "") return 1;
    const s = str.trim();
    if (s.endsWith("%")) return clamp(parseFloat(s) / 100, 0, 1);
    const n = parseFloat(s);
    return Number.isNaN(n) ? 1 : clamp(n, 0, 1);
  }

  function isTransparentKeyword(str) {
    if (!str) return false;
    const low = str.trim().toLowerCase();
    return low === "transparent" || low === "rgba(0, 0, 0, 0)" || low === "rgba(0,0,0,0)" || low === "rgb(0 0 0 / 0)" || low === "#0000" || low === "#00000000";
  }

  function parseColor(raw) {
    if (!raw) return null;
    const str = raw.trim();
    if (!str) return null;
    const low = str.toLowerCase();
    if (
      low === "transparent" ||
      low === "inherit" ||
      low === "initial" ||
      low === "unset" ||
      low === "revert" ||
      low === "revert-layer" ||
      low === "currentcolor" ||
      low === "none" ||
      low === "auto" ||
      low.startsWith("light-dark(")
    ) {
      return null;
    }

    const cached = colorParseCache.get(str);
    if (cached !== undefined) return cached;

    let result = null;

    if (str.startsWith("#")) {
      const hex = str.slice(1);
      if (hex.length === 3 || hex.length === 4) {
        const r = parseInt(hex[0] + hex[0], 16);
        const g = parseInt(hex[1] + hex[1], 16);
        const b = parseInt(hex[2] + hex[2], 16);
        const a = hex.length === 4 ? parseInt(hex[3] + hex[3], 16) / 255 : 1;
        if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
          result = { r, g, b, a, alphaExpr: null };
        }
      } else if (hex.length === 6 || hex.length === 8) {
        const r = parseInt(hex.slice(0, 2), 16);
        const g = parseInt(hex.slice(2, 4), 16);
        const b = parseInt(hex.slice(4, 6), 16);
        const a = hex.length === 8 ? parseInt(hex.slice(6, 8), 16) / 255 : 1;
        if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
          result = { r, g, b, a, alphaExpr: null };
        }
      }
    }

    if (!result && /^rgba?\(/i.test(str) && str.endsWith(")")) {
      const inner = str.slice(str.indexOf("(") + 1, -1).trim();
      const slashIdx = inner.indexOf("/");
      if (slashIdx !== -1) {
        const rgbParts = inner.slice(0, slashIdx).trim().split(/[\s,]+/).filter(Boolean);
        const alphaRaw = inner.slice(slashIdx + 1).trim();
        if (rgbParts.length === 3) {
          const r = rgbParts[0].endsWith("%") ? parseFloat(rgbParts[0]) * 2.55 : parseFloat(rgbParts[0]);
          const g = rgbParts[1].endsWith("%") ? parseFloat(rgbParts[1]) * 2.55 : parseFloat(rgbParts[1]);
          const b = rgbParts[2].endsWith("%") ? parseFloat(rgbParts[2]) * 2.55 : parseFloat(rgbParts[2]);
          if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
            result = alphaRaw.includes("var(")
              ? { r: clamp(Math.round(r), 0, 255), g: clamp(Math.round(g), 0, 255), b: clamp(Math.round(b), 0, 255), a: 1, alphaExpr: alphaRaw }
              : { r: clamp(Math.round(r), 0, 255), g: clamp(Math.round(g), 0, 255), b: clamp(Math.round(b), 0, 255), a: parseAlphaNum(alphaRaw), alphaExpr: null };
          }
        }
      } else {
        const parts = inner.includes(",") ? inner.split(",") : inner.split(/\s+/);
        if (parts.length === 3 || parts.length === 4) {
          const p0 = parts[0].trim();
          const p1 = parts[1].trim();
          const p2 = parts[2].trim();
          const r = p0.endsWith("%") ? parseFloat(p0) * 2.55 : parseFloat(p0);
          const g = p1.endsWith("%") ? parseFloat(p1) * 2.55 : parseFloat(p1);
          const b = p2.endsWith("%") ? parseFloat(p2) * 2.55 : parseFloat(p2);
          if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
            const alphaRaw = parts[3] ? parts[3].trim() : "";
            result = alphaRaw.includes("var(")
              ? { r: clamp(Math.round(r), 0, 255), g: clamp(Math.round(g), 0, 255), b: clamp(Math.round(b), 0, 255), a: 1, alphaExpr: alphaRaw }
              : { r: clamp(Math.round(r), 0, 255), g: clamp(Math.round(g), 0, 255), b: clamp(Math.round(b), 0, 255), a: parts.length === 4 ? parseAlphaNum(alphaRaw) : 1, alphaExpr: null };
          }
        }
      }
    }

    if (!result && /^hsla?\(/i.test(str) && str.endsWith(")")) {
      const inner = str.slice(str.indexOf("(") + 1, -1).trim();
      const slashIdx = inner.indexOf("/");
      let hslParts, alphaRaw = "";
      if (slashIdx !== -1) {
        hslParts = inner.slice(0, slashIdx).trim().split(/[\s,]+/).filter(Boolean);
        alphaRaw = inner.slice(slashIdx + 1).trim();
      } else {
        const all = inner.includes(",") ? inner.split(",") : inner.split(/\s+/);
        hslParts = all.slice(0, 3);
        alphaRaw = all[3] ? all[3].trim() : "";
      }
      if (hslParts.length === 3) {
        let deg = parseFloat(hslParts[0]);
        if (/rad$/i.test(hslParts[0].trim())) deg = deg * (180 / Math.PI);
        else if (/turn$/i.test(hslParts[0].trim())) deg = deg * 360;
        const h = ((deg % 360) + 360) % 360 / 360;
        const s = clamp(parseFloat(hslParts[1]) / 100, 0, 1);
        const l = clamp(parseFloat(hslParts[2]) / 100, 0, 1);
        if (!Number.isNaN(h) && !Number.isNaN(s) && !Number.isNaN(l)) {
          const [r, g, b] = hslToRgb(h, s, l);
          result = alphaRaw.includes("var(")
            ? { r, g, b, a: 1, alphaExpr: alphaRaw }
            : { r, g, b, a: alphaRaw ? parseAlphaNum(alphaRaw) : 1, alphaExpr: null };
        }
      }
    }

    if (!result && !str.includes("var(")) {
      try {
        const ctx = getProbeContext();
        if (ctx) {
          ctx.clearRect(0, 0, 1, 1);
          ctx.fillStyle = "#010203";
          ctx.fillStyle = str;
          if (ctx.fillStyle !== "#010203" || low === "#010203" || low === "rgb(1, 2, 3)") {
            ctx.fillRect(0, 0, 1, 1);
            const d = ctx.getImageData(0, 0, 1, 1).data;
            if (d[3] > 0) {
              result = { r: d[0], g: d[1], b: d[2], a: d[3] / 255, alphaExpr: null };
            }
          }
        }
      } catch {
        result = null;
      }
    }

    if (colorParseCache.size > 800) colorParseCache.clear();
    colorParseCache.set(str, result);
    return result;
  }

  function formatRgb(r, g, b, a, alphaExpr) {
    if (alphaExpr) return `rgb(${r} ${g} ${b} / ${alphaExpr})`;
    if (a < 0.995) return `rgba(${r}, ${g}, ${b}, ${Number(a.toFixed(3))})`;
    return `rgb(${r}, ${g}, ${b})`;
  }

  function transformColor(raw, role, tokens, preserveCascade = false) {
    if (!raw) return null;
    if (isTransparentKeyword(raw)) {
      return preserveCascade ? "transparent" : null;
    }

    const c = parseColor(raw);
    if (!c) return null;
    if (c.a < 0.02 && !c.alphaExpr) {
      return preserveCascade ? "transparent" : null;
    }

    const [h, s, l] = rgbToHsl(c.r, c.g, c.b);
    const lum = relativeLuminance(c.r, c.g, c.b);

    if (role === "bg" || role === "bg-canvas") {
      // Calm overly neon solid badges (e.g. #0bc15c bright emerald) while preserving rich dark/brand buttons
      if (lum < 0.20 || (lum < 0.35 && s <= 0.60)) {
        return preserveCascade ? formatRgb(c.r, c.g, c.b, c.a, c.alphaExpr) : null;
      }
      if (lum < 0.42 && s > 0.60) {
        const [r, g, b] = hslToRgb(h, Math.min(s, 0.66), Math.min(l, 0.31));
        return formatRgb(r, g, b, c.a, c.alphaExpr);
      }

      let newH = h;
      let newS = s;
      let newL;

      if (s < 0.08) {
        newH = tokens.neutralHue;
        newS = tokens.neutralSat;
        if (role === "bg-canvas") {
          // Grounded page canvas (#1a1b1e in smart, #090a0c in oled)
          newL = tokens.baseFloor + Math.max(0, 1 - lum) * 0.04;
        } else if (lum >= 0.96) {
          // Pure white component surfaces (cards, headers, sidebars, modals) -> Elevated (#232529 / #14161a)
          newL = tokens.elevL;
        } else if (lum >= 0.82) {
          // Off-white / light-gray wells, search inputs, filter pills (#f3f4f6..#fafafa) -> Subtle (#2a2d32)
          const t = (0.96 - lum) / 0.14; // 0 .. 1
          newL = tokens.elevL + 0.014 + t * (tokens.subtleL - tokens.elevL);
        } else {
          // Mid-light gray hover states, chips & inactive switch tracks (#d4d4d8..#e5e7eb)
          newL = tokens.subtleL + 0.024 + (0.82 - lum) * 0.095;
        }
      } else {
        // Pastel / semantic / bright-tinted surfaces -> calm low-glare dark tint
        newS = clamp(s * 0.46 + 0.06, 0.10, 0.34);
        newL = clamp(tokens.elevL + 0.015 + (1 - lum) * 0.09, 0.13, 0.24);
      }

      const [r, g, b] = hslToRgb(newH, newS, clamp(newL, 0.0, 0.29));
      return formatRgb(r, g, b, c.a, c.alphaExpr);
    }

    if (role === "fg") {
      if (lum > 0.40) {
        // Soften overly neon colored accents on dark backgrounds to prevent optical vibration
        if (s > 0.80 && l > 0.45 && l < 0.72) {
          const [r, g, b] = hslToRgb(h, 0.76, clamp(l + 0.05, 0.58, 0.76));
          return formatRgb(r, g, b, c.a, c.alphaExpr);
        }
        return preserveCascade ? formatRgb(c.r, c.g, c.b, c.a, c.alphaExpr) : null;
      }
      let newH = h;
      let newS = s;
      let newL;
      if (s < 0.12) {
        newH = tokens.fgHue;
        newS = Math.max(s * 0.35, tokens.fgSat);
        newL = tokens.fgTop - Math.sqrt(clamp(lum / 0.40, 0, 1)) * 0.24;
      } else {
        newS = clamp(s * 0.80, 0.36, 0.78);
        newL = clamp((tokens.fgTop - 0.09) - lum * 0.15, 0.64, 0.81);
      }
      const [r, g, b] = hslToRgb(newH, newS, clamp(newL, 0.55, 0.96));
      return formatRgb(r, g, b, c.a, c.alphaExpr);
    }

    if (role === "border") {
      if (lum >= 0.35) {
        const newS = s < 0.1 ? tokens.neutralSat : Math.min(s, 0.30);
        const newH = s < 0.1 ? tokens.neutralHue : h;
        // Whisper-soft hairline border (+5% above card, eliminates wireframe grid glare!)
        const newL = tokens.borderL + (1 - lum) * 0.06;
        const [r, g, b] = hslToRgb(newH, newS, clamp(newL, 0.12, 0.28));
        return formatRgb(r, g, b, c.a, c.alphaExpr);
      }
      if (lum < 0.03) {
        const [r, g, b] = hslToRgb(h, Math.min(s, 0.15), clamp(tokens.borderL + 0.04, 0.17, 0.28));
        return formatRgb(r, g, b, c.a, c.alphaExpr);
      }
      return preserveCascade ? formatRgb(c.r, c.g, c.b, c.a, c.alphaExpr) : null;
    }

    return null;
  }

  // Channel triplet formats used by Tailwind, shadcn, Vuetify, Bootstrap & MUI
  const BARE_HSL_RE = /^(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)%\s+(\d+(?:\.\d+)?)%$/;
  const BARE_RGB_COMMA_RE = /^(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})$/;
  const BARE_RGB_SPACE_RE = /^(\d{1,3})\s+(\d{1,3})\s+(\d{1,3})$/;

  function transformSemanticVarValue(rawVal, role, tokens) {
    const trimmed = rawVal.trim();
    const mHsl = trimmed.match(BARE_HSL_RE);
    if (mHsl) {
      const transformed = transformColor(`hsl(${mHsl[1]} ${mHsl[2]}% ${mHsl[3]}%)`, role, tokens, false);
      if (!transformed) return null;
      const parsed = parseColor(transformed);
      if (!parsed) return null;
      const [nh, ns, nl] = rgbToHsl(parsed.r, parsed.g, parsed.b);
      return `${Math.round(nh * 360)} ${Math.round(ns * 100)}% ${Math.round(nl * 100)}%`;
    }

    const mRgbComma = trimmed.match(BARE_RGB_COMMA_RE);
    if (mRgbComma) {
      const transformed = transformColor(`rgb(${mRgbComma[1]}, ${mRgbComma[2]}, ${mRgbComma[3]})`, role, tokens, false);
      const parsed = transformed ? parseColor(transformed) : null;
      return parsed ? `${parsed.r}, ${parsed.g}, ${parsed.b}` : null;
    }

    const mRgbSpace = trimmed.match(BARE_RGB_SPACE_RE);
    if (mRgbSpace) {
      const transformed = transformColor(`rgb(${mRgbSpace[1]}, ${mRgbSpace[2]}, ${mRgbSpace[3]})`, role, tokens, false);
      const parsed = transformed ? parseColor(transformed) : null;
      return parsed ? `${parsed.r} ${parsed.g} ${parsed.b}` : null;
    }

    return transformColor(trimmed, role, tokens, false);
  }

  function classifySemanticVar(prop) {
    const low = prop.toLowerCase();
    if (
      /(?:opacity|alpha|shadow|blur|radius|width|height|size|gap|space|spacing|padding|margin|inset|offset|z-index|duration|delay|scale|rotate|translate|skew|weight|family|line-height|letter|order|flex|grid|aspect|ring-offset)/i.test(low)
    ) {
      return null;
    }
    if (/^--(?:tw-|palette-|white$|black$|(?:color-)?(?:gray|grey|slate|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)(?:-\d+)?$)/i.test(low)) {
      return null;
    }

    if (/(?:^|[-_])(?:foreground|fg|fgcolor|text-color|font-color|heading-color|title-color|body-color|label-color|ink|on-surface|on-background|color-text)(?:$|[-_])/i.test(low)) {
      return "fg";
    }
    if (/^--(?:[a-z0-9]+-)*(?:text|color)-(?:primary|secondary|tertiary|regular|muted|default|base|main|body|heading|title)(?:-[a-z0-9]+)*$/i.test(low)) {
      return "fg";
    }
    if (/(?:^|[-_])(?:border|divider|separator|outline-color|rule-color)(?:$|[-_])/i.test(low)) {
      return "border";
    }
    if (/(?:^|[-_])(?:body-bg|page-bg|bg-layout|canvas|background-default|bg-default)(?:$|[-_])/i.test(low)) {
      return "bg-canvas";
    }
    if (
      /(?:^|[-_])(?:background|bg|bgcolor|surface|paper|card|popover|panel|modal|drawer|dialog|sheet|dropdown|tooltip|sidebar|navbar|topbar|header-bg|footer-bg|nav-bg|table-bg|container-bg|box-bg|item-bg|row-bg|input-bg|field-bg|control-bg|fill-color-blank|fill-blank|elevated|bg-container|bg-elevated|bg-overlay|bg-paper|bg-surface|bg-primary|bg-secondary|bg-tertiary|bg-subtle|bg-muted)(?:$|[-_])/i.test(low)
    ) {
      if (/(?:foreground|fg|text|ink|icon|border|stroke|outline)/i.test(low)) return null;
      return "bg";
    }
    return null;
  }

  // ---------- Stylesheet Scanner & Universal CSSOM Rewriter ----------

  const DARK_THEME_SEL_RE = /(?:^|[\s>+~,(])(?:\.dark|\.theme-dark|\.dark-theme|\.night-mode)(?![-\w])|\[data-(?:[a-z0-9]+-)?(?:theme|color-scheme|color-mode|mode)=["']?dark["']?\]/i;
  const ROOT_LIKE_SEL_RE = /(?:^|,\s*)(?::root|html|body|:host|\*|#app|#__next|#root|\[data-(?:[a-z0-9]+-)?(?:theme|color-scheme|color-mode)=["']?light["']?\]|\.(?:light|theme-light|light-theme)(?![-\w]))(?=$|[\s>+~,:.[])/i;
  const CANVAS_SEL_RE = /^\s*(?::root|html|body|#app|#__next|#root|main)(?:\.[a-z0-9_-]+|\[[^\]]+\])*\s*(?:,\s*(?::root|html|body|#app|#__next|#root|main)(?:\.[a-z0-9_-]+|\[[^\]]+\])*\s*)*$/i;

  function isDarkScopedSelector(sel) {
    return Boolean(sel && DARK_THEME_SEL_RE.test(sel));
  }

  function isRootLikeSelector(sel) {
    return Boolean(sel && ROOT_LIKE_SEL_RE.test(sel));
  }

  function isCanvasSelector(sel) {
    return Boolean(sel && CANVAS_SEL_RE.test(sel));
  }

  function collectVarsFromRules(ruleList, rootVars, scopedVars, sheetHref) {
    if (!ruleList) return;
    for (let i = 0; i < ruleList.length; i++) {
      const rule = ruleList[i];
      if (rule.type === 1) {
        const sel = rule.selectorText || "";
        if (isDarkScopedSelector(sel)) continue;
        const targetMap = isRootLikeSelector(sel) ? rootVars : scopedVars;
        const style = rule.style;
        if (style) {
          for (let j = 0; j < style.length; j++) {
            const prop = style[j];
            if (prop.startsWith("--") && !prop.startsWith("--zld-")) {
              const val = style.getPropertyValue(prop).trim();
              if (val && (targetMap === rootVars || !targetMap.has(prop))) {
                targetMap.set(prop, val);
              }
            }
          }
        }
        if (rule.cssRules && rule.cssRules.length > 0) {
          collectVarsFromRules(rule.cssRules, rootVars, scopedVars, sheetHref);
        }
      } else if (rule.type === 3) { // CSSImportRule
        const impSheet = getImportedSheet(rule, sheetHref);
        if (impSheet) {
          try {
            collectVarsFromRules(impSheet.cssRules, rootVars, scopedVars, impSheet.__zldHref || rule.href || sheetHref);
          } catch {
            // Ignore inaccessible import
          }
        }
      } else if (rule.cssRules) {
        if (rule.type === 4) {
          const cond = rule.conditionText || rule.media?.mediaText || "";
          if (/\bprint\b/i.test(cond) || /prefers-color-scheme\s*:\s*dark/i.test(cond)) continue;
        }
        collectVarsFromRules(rule.cssRules, rootVars, scopedVars, sheetHref);
      }
    }
  }

  function collectInlineRootVars(el, rootVars) {
    if (!el || !el.style) return;
    const style = el.style;
    for (let i = 0; i < style.length; i++) {
      const prop = style[i];
      if (prop.startsWith("--") && !prop.startsWith("--zld-")) {
        const val = style.getPropertyValue(prop).trim();
        if (val) rootVars.set(prop, val);
      }
    }
  }

  function lookupVar(name, localVars, varMap) {
    if (localVars && localVars.has(name)) return localVars.get(name);
    if (varMap && varMap.has(name)) return varMap.get(name);
    return undefined;
  }

  function resolveCssVars(value, varMap, localVars = null, depth = 0) {
    if (!value || !value.includes("var(") || depth > 5) return value;
    let out = "";
    let i = 0;
    while (i < value.length) {
      const idx = value.indexOf("var(", i);
      if (idx === -1) {
        out += value.slice(i);
        break;
      }
      out += value.slice(i, idx);
      let paren = 1;
      let j = idx + 4;
      while (j < value.length && paren > 0) {
        if (value[j] === "(") paren++;
        else if (value[j] === ")") paren--;
        j++;
      }
      const inside = value.slice(idx + 4, j - 1).trim();
      const commaIdx = inside.indexOf(",");
      const varName = (commaIdx === -1 ? inside : inside.slice(0, commaIdx)).trim();
      const fallback = commaIdx === -1 ? "" : inside.slice(commaIdx + 1).trim();

      if (/^--tw-(?:bg|text|border|ring|shadow|divide)-opacity$/i.test(varName)) {
        out += value.slice(idx, j);
      } else {
        const found = lookupVar(varName, localVars, varMap);
        if (found !== undefined) {
          out += resolveCssVars(found, varMap, localVars, depth + 1);
        } else if (fallback) {
          out += resolveCssVars(fallback, varMap, localVars, depth + 1);
        } else {
          out += value.slice(idx, j);
        }
      }
      i = j;
    }
    return out;
  }

  function resolveRelativeCssUrls(cssVal, baseHref) {
    if (!baseHref || !cssVal || !/url\(/i.test(cssVal)) return cssVal;
    return cssVal.replace(/url\(\s*(['"]?)([^'")]+)\1\s*\)/gi, (full, quote, rawUrl) => {
      const u = rawUrl.trim();
      if (!u || u.startsWith("data:") || u.startsWith("blob:") || u.startsWith("#") || u.startsWith("http://") || u.startsWith("https://") || u.startsWith("//")) {
        return full;
      }
      try {
        const abs = new URL(u, baseHref).href;
        const q = quote || '"';
        return `url(${q}${abs}${q})`;
      } catch {
        return full;
      }
    });
  }

  const COLOR_TOKEN_RE = /#[0-9a-fA-F]{3,8}\b|(?:rgba?|hsla?|oklch|oklab|lab|lch|color-mix|color)\([^()]*(?:\([^()]*\)[^()]*)*\)|\b(?:white|snow|ivory|ghostwhite|whitesmoke|aliceblue|azure|beige|cornsilk|floralwhite|honeydew|lavender|lavenderblush|lemonchiffon|linen|mintcream|mistyrose|oldlace|papayawhip|seashell|lightgray|lightgrey|gainsboro|silver|black|dimgray|dimgrey|darkgray|darkgrey|gray|grey|slategray|slategrey|darkslategray|darkslategrey)\b/gi;

  function transformGradientOrMulti(val, role, varMap, localVars, tokens, sheetHref) {
    const resolved = resolveCssVars(val, varMap, localVars);
    let changed = false;
    const replaced = resolved.replace(COLOR_TOKEN_RE, (tok) => {
      const next = transformColor(tok, role, tokens, false);
      if (next) {
        changed = true;
        return next;
      }
      return tok;
    });
    if (!changed) return null;
    return resolveRelativeCssUrls(replaced, sheetHref);
  }

  function extractColorFromShorthand(val) {
    if (!val) return null;
    const stripped = val.replace(/url\([^)]*\)/gi, " ").trim();
    if (!stripped) return null;
    const parts = stripped.match(/(?:rgba?|hsla?|oklch|oklab|lab|lch|color-mix|color|var)\([^()]*(?:\([^()]*\)[^()]*)*\)|#[0-9a-fA-F]{3,8}\b|[a-zA-Z]+/gi);
    if (!parts) return null;
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      if (/^(?:none|hidden|dotted|dashed|solid|double|groove|ridge|inset|outset|thin|medium|thick|repeat|repeat-x|repeat-y|no-repeat|space|round|scroll|fixed|local|border-box|padding-box|content-box|text|auto|contain|cover|left|right|top|bottom|center|px|em|rem|vh|vw|vmin|vmax|ch|ex|cm|mm|in|pt|pc|deg|rad|turn|s|ms)$/i.test(p)) {
        continue;
      }
      return p;
    }
    return null;
  }

  function transformBoxShadow(rawVal, varMap, localVars, tokens) {
    if (!rawVal || rawVal === "none") return null;
    const resolved = resolveCssVars(rawVal, varMap, localVars);
    let changed = false;
    const hasInsetOrSpread = /\binset\b/i.test(resolved) || /0(?:px)?\s+0(?:px)?\s+0(?:px)?\s+\d+/i.test(resolved);

    const replaced = resolved.replace(COLOR_TOKEN_RE, (tok) => {
      const c = parseColor(tok);
      if (!c) return tok;
      const lum = relativeLuminance(c.r, c.g, c.b);
      if (hasInsetOrSpread && c.a >= 0.45 && lum >= 0.45) {
        const next = transformColor(tok, "bg", tokens, false);
        if (next) {
          changed = true;
          return next;
        }
      } else if (!hasInsetOrSpread && lum >= 0.65 && c.a >= 0.15) {
        // Soften glaring light drop-shadows on dark backgrounds
        changed = true;
        return `rgba(0, 0, 0, ${Number(Math.min(c.a * 1.4, 0.35).toFixed(2))})`;
      }
      return tok;
    });
    return changed ? replaced : null;
  }

  const BORDER_COLOR_LONGHANDS = new Set([
    "border-color",
    "border-top-color",
    "border-right-color",
    "border-bottom-color",
    "border-left-color",
    "border-inline-start-color",
    "border-inline-end-color",
    "border-block-start-color",
    "border-block-end-color",
    "outline-color",
    "column-rule-color"
  ]);

  const BORDER_SHORTHAND_FALLBACKS = [
    ["border", "border-color"],
    ["border-top", "border-top-color"],
    ["border-right", "border-right-color"],
    ["border-bottom", "border-bottom-color"],
    ["border-left", "border-left-color"],
    ["border-inline", "border-inline-color"],
    ["border-block", "border-block-color"]
  ];

  function rewriteStyleDeclaration(style, selectorText, varMap, tokens, sheetHref) {
    const outDecls = [];
    const isRoot = isRootLikeSelector(selectorText);
    const isHtmlOrRoot = /^\s*(?::root|html)\s*$/i.test(selectorText || "");
    const bgRole = isCanvasSelector(selectorText) ? "bg-canvas" : "bg";

    const isSwitchKnobRule = Boolean(
      selectorText &&
      /(?:::before|::after|knob|thumb|handle|switch|toggle)/i.test(selectorText) &&
      (() => {
        const w = parseFloat(style.getPropertyValue("width"));
        const h = parseFloat(style.getPropertyValue("height"));
        return w > 0 && w <= 28 && h > 0 && h <= 28 && Boolean(style.getPropertyValue("border-radius") || style.getPropertyValue("border-top-left-radius"));
      })()
    );

    let localVars = null;
    for (let i = 0; i < style.length; i++) {
      const prop = style[i];
      if (prop.startsWith("--") && !prop.startsWith("--zld-")) {
        const val = style.getPropertyValue(prop).trim();
        if (val) {
          if (!localVars) localVars = new Map();
          localVars.set(prop, val);
        }
      }
    }

    let seenBgColor = false;
    let seenBgImage = false;
    let seenAnyBorderColor = false;
    let seenOutlineColor = false;

    for (let i = 0; i < style.length; i++) {
      const prop = style[i];
      const rawVal = style.getPropertyValue(prop).trim();
      if (!rawVal) continue;
      const imp = style.getPropertyPriority(prop) ? " !important" : "";

      if (prop.startsWith("--")) {
        if (!prop.startsWith("--zld-")) {
          const semRole = classifySemanticVar(prop);
          if (semRole) {
            const resolved = resolveCssVars(rawVal, varMap, localVars);
            const next = transformSemanticVarValue(resolved, semRole, tokens);
            if (next) outDecls.push(`${prop}: ${next}${imp}`);
          }
        }
        continue;
      }

      if (prop === "background-color") {
        seenBgColor = true;
        if (isSwitchKnobRule) {
          outDecls.push(`background-color: ${tokens.fgPrimary}${imp}`);
          continue;
        }
        const resolved = resolveCssVars(rawVal, varMap, localVars);
        const next = transformColor(resolved, bgRole, tokens, !isHtmlOrRoot);
        if (next) outDecls.push(`background-color: ${next}${imp}`);
      } else if (prop === "background-image") {
        seenBgImage = true;
        if (/gradient\(/i.test(rawVal) || (rawVal.includes("var(") && /gradient\(/i.test(resolveCssVars(rawVal, varMap, localVars)))) {
          const next = transformGradientOrMulti(rawVal, bgRole, varMap, localVars, tokens, sheetHref);
          if (next) outDecls.push(`background-image: ${next}${imp}`);
        }
      } else if (prop === "color" || prop === "text-decoration-color" || prop === "caret-color" || prop === "-webkit-text-fill-color") {
        const resolved = resolveCssVars(rawVal, varMap, localVars);
        const next = transformColor(resolved, "fg", tokens, prop === "color");
        if (next) outDecls.push(`${prop}: ${next}${imp}`);
      } else if (BORDER_COLOR_LONGHANDS.has(prop)) {
        if (prop === "outline-color") seenOutlineColor = true;
        else seenAnyBorderColor = true;
        const resolved = resolveCssVars(rawVal, varMap, localVars);
        const next = transformColor(resolved, "border", tokens, prop !== "outline-color" && !isRoot);
        if (next) outDecls.push(`${prop}: ${next}${imp}`);
      } else if (prop === "box-shadow" || prop === "-webkit-box-shadow") {
        const next = transformBoxShadow(rawVal, varMap, localVars, tokens);
        if (next) outDecls.push(`${prop}: ${next}${imp}`);
      } else if (prop === "fill" || prop === "stroke") {
        if (!rawVal.startsWith("url(")) {
          const resolved = resolveCssVars(rawVal, varMap, localVars);
          const next = transformColor(resolved, "fg", tokens, false);
          if (next) outDecls.push(`${prop}: ${next}${imp}`);
        }
      }
    }

    // Chromium CSSOM Pending-Substitution Recovery for `background: var(...)` & `border: ... var(...)`
    if (!seenBgColor) {
      const bgShorthand = style.getPropertyValue("background").trim();
      if (bgShorthand) {
        const bgImp = style.getPropertyPriority("background") ? " !important" : "";
        if (isSwitchKnobRule) {
          outDecls.push(`background-color: ${tokens.fgPrimary}${bgImp}`);
        } else {
          const resolvedBg = resolveCssVars(bgShorthand, varMap, localVars).trim();
          if (/gradient\(/i.test(resolvedBg)) {
            if (!seenBgImage) {
              const nextGrad = transformGradientOrMulti(resolvedBg, bgRole, varMap, localVars, tokens, sheetHref);
              if (nextGrad) outDecls.push(`background: ${nextGrad}${bgImp}`);
            }
          } else if (/url\(/i.test(resolvedBg)) {
            const colorTok = extractColorFromShorthand(resolvedBg);
            if (colorTok) {
              const nextCol = transformColor(colorTok, bgRole, tokens, !isHtmlOrRoot);
              if (nextCol) outDecls.push(`background-color: ${nextCol}${bgImp}`);
            }
          } else {
            const nextCol = transformColor(resolvedBg, bgRole, tokens, !isHtmlOrRoot);
            if (nextCol) {
              outDecls.push(`background: ${nextCol}${bgImp}`);
            } else {
              const colorTok = extractColorFromShorthand(resolvedBg);
              if (colorTok) {
                const extractedNext = transformColor(colorTok, bgRole, tokens, !isHtmlOrRoot);
                if (extractedNext) outDecls.push(`background-color: ${extractedNext}${bgImp}`);
              }
            }
          }
        }
      }
    }

    if (!seenAnyBorderColor) {
      const bcShort = style.getPropertyValue("border-color").trim();
      if (bcShort) {
        const imp = style.getPropertyPriority("border-color") ? " !important" : "";
        const resolved = resolveCssVars(bcShort, varMap, localVars);
        const next = transformColor(resolved, "border", tokens, !isRoot);
        if (next) {
          outDecls.push(`border-color: ${next}${imp}`);
          seenAnyBorderColor = true;
        }
      }
      if (!seenAnyBorderColor) {
        for (let k = 0; k < BORDER_SHORTHAND_FALLBACKS.length; k++) {
          const [shProp, targetProp] = BORDER_SHORTHAND_FALLBACKS[k];
          const shVal = style.getPropertyValue(shProp).trim();
          if (!shVal) continue;
          const imp = style.getPropertyPriority(shProp) ? " !important" : "";
          const resolvedSh = resolveCssVars(shVal, varMap, localVars);
          const tok = extractColorFromShorthand(resolvedSh);
          if (tok) {
            const next = transformColor(tok, "border", tokens, !isRoot);
            if (next) outDecls.push(`${targetProp}: ${next}${imp}`);
          }
        }
      }
    }

    if (!seenOutlineColor) {
      const outShort = style.getPropertyValue("outline").trim();
      if (outShort) {
        const imp = style.getPropertyPriority("outline") ? " !important" : "";
        const resolvedOut = resolveCssVars(outShort, varMap, localVars);
        const tok = extractColorFromShorthand(resolvedOut);
        if (tok) {
          const next = transformColor(tok, "border", tokens, false);
          if (next) outDecls.push(`outline-color: ${next}${imp}`);
        }
      }
    }

    return outDecls;
  }

  function resolveUrlSafe(rel, base) {
    if (!rel) return "";
    try {
      return new URL(rel, base || location.href).href;
    } catch {
      return rel;
    }
  }

  function getImportedSheet(importRule, parentHref) {
    try {
      if (importRule.styleSheet && importRule.styleSheet.cssRules) {
        return importRule.styleSheet;
      }
    } catch {
      // Cross-origin @import — fall through to remote fetch
    }
    const targetUrl = resolveUrlSafe(importRule.href || importRule.styleSheet?.href, parentHref);
    if (targetUrl) {
      if (remoteSheetCache.has(targetUrl)) return remoteSheetCache.get(targetUrl);
      requestRemoteCss(targetUrl);
    }
    return null;
  }

  function rewriteRuleList(ruleList, varMap, tokens, osPrefersDark, sheetHref, out) {
    if (!ruleList) return;
    for (let i = 0; i < ruleList.length; i++) {
      const rule = ruleList[i];
      if (rule.type === 1) { // CSSStyleRule
        const sel = rule.selectorText || "";
        if (isDarkScopedSelector(sel)) continue;

        const decls = rewriteStyleDeclaration(rule.style, sel, varMap, tokens, sheetHref);
        const nested = [];
        if (rule.cssRules && rule.cssRules.length > 0) {
          rewriteRuleList(rule.cssRules, varMap, tokens, osPrefersDark, sheetHref, nested);
        }
        if (decls.length > 0 || nested.length > 0) {
          const parts = [];
          if (decls.length > 0) parts.push(`${decls.join("; ")};`);
          if (nested.length > 0) parts.push(nested.join("\n"));
          out.push(`${sel} {\n${parts.join("\n")}\n}`);
        }
      } else if (rule.type === 3) { // CSSImportRule
        const mediaText = rule.media && rule.media.mediaText ? rule.media.mediaText.trim() : "";
        if (/\bprint\b/i.test(mediaText)) continue;
        const impSheet = getImportedSheet(rule, sheetHref);
        if (impSheet) {
          const inner = [];
          try {
            rewriteRuleList(impSheet.cssRules, varMap, tokens, osPrefersDark, impSheet.__zldHref || resolveUrlSafe(rule.href, sheetHref), inner);
          } catch {
            // Ignore inaccessible imported rules
          }
          if (inner.length > 0) {
            out.push(mediaText ? `@media ${mediaText} {\n${inner.join("\n")}\n}` : inner.join("\n"));
          }
        }
      } else if (rule.type === 4) { // CSSMediaRule
        const cond = (rule.conditionText || rule.media?.mediaText || "").trim();
        if (/\bprint\b/i.test(cond)) continue;

        if (/^\(\s*prefers-color-scheme\s*:\s*dark\s*\)$/i.test(cond)) {
          if (!osPrefersDark) {
            for (let k = 0; k < rule.cssRules.length; k++) {
              out.push(resolveRelativeCssUrls(rule.cssRules[k].cssText, sheetHref));
            }
          }
          continue;
        }
        if (/prefers-color-scheme\s*:\s*dark/i.test(cond)) continue;

        const inner = [];
        rewriteRuleList(rule.cssRules, varMap, tokens, osPrefersDark, sheetHref, inner);
        if (inner.length > 0) {
          out.push(cond ? `@media ${cond} {\n${inner.join("\n")}\n}` : inner.join("\n"));
        }
      } else if (rule.type === 12) { // CSSSupportsRule
        const inner = [];
        rewriteRuleList(rule.cssRules, varMap, tokens, osPrefersDark, sheetHref, inner);
        if (inner.length > 0) {
          out.push(`@supports ${rule.conditionText} {\n${inner.join("\n")}\n}`);
        }
      } else if (rule.cssRules) {
        const ctorName = rule.constructor ? rule.constructor.name : "";
        const inner = [];
        rewriteRuleList(rule.cssRules, varMap, tokens, osPrefersDark, sheetHref, inner);
        if (inner.length === 0) continue;

        if (ctorName === "CSSContainerRule" || "containerName" in rule) {
          out.push(`@container ${rule.conditionText} {\n${inner.join("\n")}\n}`);
        } else if (ctorName === "CSSLayerBlockRule" || typeof rule.name === "string") {
          out.push(rule.name ? `@layer ${rule.name} {\n${inner.join("\n")}\n}` : `@layer {\n${inner.join("\n")}\n}`);
        } else if (ctorName === "CSSScopeRule" || "start" in rule) {
          const scopeHead = `${rule.start ? `(${rule.start})` : ""}${rule.end ? ` to (${rule.end})` : ""}`.trim();
          out.push(scopeHead ? `@scope ${scopeHead} {\n${inner.join("\n")}\n}` : `@scope {\n${inner.join("\n")}\n}`);
        } else if (ctorName === "CSSStartingStyleRule") {
          out.push(`@starting-style {\n${inner.join("\n")}\n}`);
        } else {
          out.push(inner.join("\n"));
        }
      } else if (rule.style && rule.style.length > 0) { // CSSNestedDeclarations
        const decls = rewriteStyleDeclaration(rule.style, "", varMap, tokens, sheetHref);
        if (decls.length > 0) {
          out.push(`${decls.join("; ")};`);
        }
      }
    }
  }

  const CSS_IMPORT_RE = /@import\s+(?:url\(\s*(['"]?)([^'")]+)\1\s*\)|(['"])([^'"]+)\3)\s*([^;]*);/gi;

  function parseAndCacheRemoteCss(href, rawCss) {
    remoteFetchedUrls.add(href);
    const deps = [];
    const strippedCss = rawCss.replace(CSS_IMPORT_RE, (_m, _q1, u1, _q2, u2, mediaPart) => {
      if (mediaPart && /\bprint\b/i.test(mediaPart)) return "";
      const impUrl = resolveUrlSafe((u1 || u2 || "").trim(), href);
      if (impUrl && (impUrl.startsWith("http://") || impUrl.startsWith("https://"))) {
        deps.push(impUrl);
        requestRemoteCss(impUrl);
      }
      return "";
    });
    if (deps.length > 0) remoteImportDeps.set(href, deps);

    try {
      const parsedSheet = new CSSStyleSheet();
      parsedSheet.replaceSync(strippedCss);
      Object.defineProperty(parsedSheet, "__zldHref", { value: href, enumerable: false });
      if (remoteSheetCache.size >= 24) {
        const oldest = remoteSheetCache.keys().next().value;
        remoteSheetCache.delete(oldest);
      }
      remoteSheetCache.set(href, parsedSheet);
    } catch {
      // Ignore unparseable stylesheet
    }
  }

  function requestRemoteCss(href) {
    if (!href || (!href.startsWith("http://") && !href.startsWith("https://"))) return;
    if (remoteFetchedUrls.has(href) || remoteCssPending.has(href)) return;
    remoteCssPending.add(href);

    const onLoaded = (cssText) => {
      remoteCssPending.delete(href);
      if (!cssText) return;
      parseAndCacheRemoteCss(href, cssText);
      if (smartEngineActive) {
        clearComputedFallbacksAndRescan();
        scheduleSmartRebuild(20);
      }
    };

    fetch(href, { credentials: "omit", cache: "force-cache" })
      .then((r) => (r.ok ? r.text() : Promise.reject()))
      .then((txt) => onLoaded(txt))
      .catch(() => {
        try {
          chrome.runtime.sendMessage({ type: "FETCH_CSS", url: href }, (res) => {
            if (chrome.runtime.lastError || !res || !res.ok || !res.css) {
              remoteCssPending.delete(href);
              return;
            }
            onLoaded(res.css);
          });
        } catch {
          remoteCssPending.delete(href);
        }
      });
  }

  function appendRemoteSheetWithDeps(href, outList, visited) {
    if (!href || visited.has(href)) return;
    visited.add(href);
    const deps = remoteImportDeps.get(href);
    if (deps) {
      for (let i = 0; i < deps.length; i++) {
        appendRemoteSheetWithDeps(deps[i], outList, visited);
      }
    }
    if (remoteSheetCache.has(href)) {
      outList.push(remoteSheetCache.get(href));
    } else {
      requestRemoteCss(href);
    }
  }

  function getCandidateSheets(rootDoc = document) {
    const result = [];
    const visitedRemote = new Set();
    const docSheets = rootDoc.styleSheets;
    if (docSheets) {
      for (let i = 0; i < docSheets.length; i++) {
        const sheet = docSheets[i];
        if (sheet.disabled) continue;
        const owner = sheet.ownerNode;
        if (owner && owner.id && owner.id.startsWith("zld-")) continue;
        if (owner && owner.hasAttribute && owner.hasAttribute("data-zld-shadow")) continue;
        try {
          if (sheet.cssRules) {
            result.push(sheet);
          }
        } catch {
          if (sheet.href) {
            appendRemoteSheetWithDeps(sheet.href, result, visitedRemote);
          }
        }
      }
    }

    if (rootDoc.adoptedStyleSheets && rootDoc.adoptedStyleSheets.length > 0) {
      for (const s of rootDoc.adoptedStyleSheets) {
        try {
          if (s && !s.disabled && !s.__zldInternal && s.cssRules) result.push(s);
        } catch {
          // Ignore inaccessible adopted sheet
        }
      }
    }
    return result;
  }

  function computeVarSignature(tokens, osPrefersDark, varMap) {
    let h = hashFnv1a(`${tokens.cacheKey}|d:${osPrefersDark ? 1 : 0}`);
    for (const [k, v] of varMap) {
      h = hashFnv1a(k, h);
      h = hashFnv1a(v, h);
    }
    return `${tokens.cacheKey}|${h.toString(36)}`;
  }

  function ensureTrailingRootStyle(id) {
    const parent = document.documentElement || document.head;
    if (!parent) return null;
    let el = document.getElementById(id);
    if (!el) {
      el = document.createElement("style");
      el.id = id;
      parent.appendChild(el);
    } else if (el.parentNode !== parent) {
      parent.appendChild(el);
    }
    return el;
  }

  function syncStyleOrder() {
    const root = document.documentElement;
    if (!root) return;
    const smartEl = document.getElementById(SMART_STYLE_ID);
    const guardEl = document.getElementById(GUARD_STYLE_ID);
    if (smartEl && guardEl) {
      if (guardEl.previousElementSibling !== smartEl || root.lastElementChild !== guardEl) {
        root.appendChild(smartEl);
        root.appendChild(guardEl);
      }
    } else if (smartEl && root.lastElementChild !== smartEl) {
      root.appendChild(smartEl);
    } else if (guardEl && root.lastElementChild !== guardEl) {
      root.appendChild(guardEl);
    }
  }

  function rebuildSmartCss() {
    if (!smartEngineActive || !document.documentElement) return;

    const tokens = computePaletteTokens(currentEffective);
    const sheets = getCandidateSheets(document);
    lastKnownSheetCount = document.styleSheets ? document.styleSheets.length : 0;
    const osPrefersDark = Boolean(window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches);

    const rootVars = new Map();
    const scopedVars = new Map();
    for (const s of sheets) {
      const sHref = s.href || s.__zldHref || location.href;
      collectVarsFromRules(s.cssRules, rootVars, scopedVars, sHref);
    }
    collectInlineRootVars(document.documentElement, rootVars);
    if (document.body) collectInlineRootVars(document.body, rootVars);

    const mergedVars = new Map(scopedVars);
    for (const [k, v] of rootVars) mergedVars.set(k, v);
    latestVarMap = mergedVars;

    const varSig = computeVarSignature(tokens, osPrefersDark, mergedVars);

    const chunks = [];
    for (const s of sheets) {
      const ruleLen = s.cssRules.length;
      if (ruleLen === 0) continue;

      const cached = sheetRewriteCache.get(s);
      if (cached && cached.ruleLen === ruleLen && cached.varSig === varSig) {
        if (cached.css) chunks.push(cached.css);
        continue;
      }

      const out = [];
      const sHref = s.href || s.__zldHref || location.href;
      rewriteRuleList(s.cssRules, mergedVars, tokens, osPrefersDark, sHref, out);
      const css = out.join("\n");
      sheetRewriteCache.set(s, { ruleLen, varSig, css });
      if (css) chunks.push(css);
    }

    const styleEl = ensureTrailingRootStyle(SMART_STYLE_ID);
    if (styleEl) {
      const nextText = chunks.join("\n");
      if (styleEl.textContent !== nextText) {
        styleEl.textContent = nextText;
      }
    }

    if (guardEntries.size > 0 && lastGuardPaletteKey !== tokens.cacheKey) {
      renderGuardStyle(tokens);
    }
    syncStyleOrder();

    if (trackedShadowRefs.length > 0) {
      const aliveRefs = [];
      for (let i = 0; i < trackedShadowRefs.length; i++) {
        const sr = trackedShadowRefs[i].deref();
        if (sr && sr.host && sr.host.isConnected) {
          aliveRefs.push(trackedShadowRefs[i]);
          rebuildShadowRootCss(sr, tokens, osPrefersDark);
        }
      }
      trackedShadowRefs = aliveRefs;
    }

    if (document.body) {
      queueSubtreeScan(document.body);
    }
  }

  function hasCssInJsRuleChanges() {
    const docSheets = document.styleSheets;
    if (!docSheets) return false;
    if (docSheets.length !== lastKnownSheetCount) return true;
    for (let i = 0; i < docSheets.length; i++) {
      const s = docSheets[i];
      if (s.disabled) continue;
      const owner = s.ownerNode;
      if (owner && owner.id && owner.id.startsWith("zld-")) continue;
      try {
        const len = s.cssRules.length;
        const cached = sheetRewriteCache.get(s);
        if (!cached && len > 0) return true;
        if (cached && cached.ruleLen !== len) return true;
      } catch {
        // Cross-origin sheet handled via remoteSheetCache
      }
    }
    return false;
  }

  // ---------- Shadow DOM Support ----------

  function rebuildShadowRootCss(shadowRoot, tokens, osPrefersDark) {
    const sheets = getCandidateSheets(shadowRoot);
    const sRootVars = new Map(latestVarMap);
    const sScopedVars = new Map();
    for (const s of sheets) {
      collectVarsFromRules(s.cssRules, sRootVars, sScopedVars, s.href || location.href);
    }
    const merged = new Map(sScopedVars);
    for (const [k, v] of sRootVars) merged.set(k, v);

    const out = [
      `:host { color-scheme: dark; color: ${tokens.fgPrimary}; }`,
      `[data-zld-sbg] { background-color: ${tokens.surfaceElevated} !important; color: ${tokens.fgPrimary} !important; }`,
      `[data-zld-sfg] { color: ${tokens.fgPrimary} !important; }`
    ];
    for (const s of sheets) {
      if (s.cssRules.length === 0) continue;
      rewriteRuleList(s.cssRules, merged, tokens, osPrefersDark, s.href || location.href, out);
    }

    let styleEl = shadowRoot.querySelector("style[data-zld-shadow]");
    if (!styleEl) {
      styleEl = document.createElement("style");
      styleEl.setAttribute("data-zld-shadow", "1");
      shadowRoot.appendChild(styleEl);
    }
    const css = out.join("\n");
    if (styleEl.textContent !== css) {
      styleEl.textContent = css;
    }
  }

  function registerShadowRoot(shadowRoot) {
    if (!shadowRoot || observedShadows.has(shadowRoot)) return;
    observedShadows.add(shadowRoot);
    trackedShadowRefs.push(new WeakRef(shadowRoot));
    if (smartEngineActive) {
      const tokens = computePaletteTokens(currentEffective);
      const osPrefersDark = Boolean(window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches);
      rebuildShadowRootCss(shadowRoot, tokens, osPrefersDark);
      queueSubtreeScan(shadowRoot);
    }
  }

  // ---------- Tier 2: Zero-Lag Pooled Guard + SVG/Logo Rescue (0 el.style mutations!) ----------

  function getOrCreateGuardId(rawBg, rawBgRole, rawBgImg, rawFg, rawBd) {
    const sig = `${rawBg || ""}\x1f${rawBgRole || "bg"}\x1f${rawBgImg || ""}\x1f${rawFg || ""}\x1f${rawBd || ""}`;
    let entry = guardEntries.get(sig);
    if (!entry) {
      guardSeq += 1;
      entry = { id: `g${guardSeq}`, rawBg, rawBgRole: rawBgRole || "bg", rawBgImg, rawFg, rawBd };
      guardEntries.set(sig, entry);
      if (smartEngineActive) {
        renderGuardStyle(computePaletteTokens(currentEffective));
      }
    }
    return entry.id;
  }

  function renderGuardStyle(tokens) {
    lastGuardPaletteKey = tokens.cacheKey;
    if (guardEntries.size === 0) {
      const existing = document.getElementById(GUARD_STYLE_ID);
      if (existing && existing.textContent) existing.textContent = "";
      return;
    }

    const rules = [];
    for (const entry of guardEntries.values()) {
      const decls = [];
      if (entry.rawBg) {
        const nextBg = transformColor(entry.rawBg, entry.rawBgRole, tokens, false);
        if (nextBg) decls.push(`background-color: ${nextBg} !important`);
      }
      if (entry.rawBgImg) {
        const nextGrad = transformGradientOrMulti(entry.rawBgImg, entry.rawBgRole, latestVarMap, null, tokens, location.href);
        if (nextGrad) decls.push(`background-image: ${nextGrad} !important`);
      }
      if (entry.rawFg) {
        const nextFg = transformColor(entry.rawFg, "fg", tokens, false);
        if (nextFg) decls.push(`color: ${nextFg} !important`);
      }
      if (entry.rawBd) {
        const nextBd = transformColor(entry.rawBd, "border", tokens, false);
        if (nextBd) decls.push(`border-color: ${nextBd} !important`);
      }
      if (decls.length > 0) {
        const sel = `html[data-zld="smart"] :is([data-zld-inl="${entry.id}"], [data-zld-fb="${entry.id}"]), html[data-zld="oled"] :is([data-zld-inl="${entry.id}"], [data-zld-fb="${entry.id}"])`;
        rules.push(`${sel} { ${decls.join("; ")}; }`);
      }
    }

    const guardEl = ensureTrailingRootStyle(GUARD_STYLE_ID);
    if (guardEl) {
      const nextText = rules.join("\n");
      if (guardEl.textContent !== nextText) {
        guardEl.textContent = nextText;
      }
      syncStyleOrder();
    }
  }

  function hasDirectText(el) {
    for (let n = el.firstChild; n; n = n.nextSibling) {
      if (n.nodeType === 3 && n.nodeValue && n.nodeValue.trim().length > 0) return true;
    }
    return false;
  }

  function isTinyDecorativeLeaf(el) {
    if (el.childElementCount > 0 || FORM_CONTROL_TAGS.has(el.tagName)) return false;
    if (el.textContent && el.textContent.trim().length > 0) return false;
    const rect = el.getBoundingClientRect();
    return rect.width > 0 && rect.height > 0 && rect.width <= 36 && rect.height <= 36;
  }

  // Rescue invisible black-on-black inline `<svg>` wordmarks & icons (while preserving colored paths & payment badges)
  function svgHasOwnLightBackdrop(svgEl, svgRect) {
    const kids = svgEl.children;
    const maxCheck = Math.min(kids.length, 4);
    for (let i = 0; i < maxCheck; i++) {
      const ch = kids[i];
      const tag = ch.tagName ? ch.tagName.toUpperCase() : "";
      if (tag !== "RECT" && tag !== "CIRCLE" && tag !== "PATH") continue;
      const fill = getComputedStyle(ch).fill;
      const c = parseColor(fill);
      if (c && c.a >= 0.7 && relativeLuminance(c.r, c.g, c.b) >= 0.45) {
        const r = ch.getBoundingClientRect();
        if (r.width >= svgRect.width * 0.55 && r.height >= svgRect.height * 0.55) {
          return true;
        }
      }
    }
    return false;
  }

  function inspectSvgElement(svgEl) {
    const rect = svgEl.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0 || rect.width > 380 || rect.height > 140) return;

    const bgLum = findEffectiveOpaqueBgLuminance(svgEl.parentElement);
    if (bgLum !== null && bgLum >= 0.25) return;
    if (svgHasOwnLightBackdrop(svgEl, rect)) return;

    const nodes = svgEl.querySelectorAll("path, polygon, polyline, rect, circle, ellipse, line, text, tspan");
    const limit = Math.min(nodes.length, 48);
    for (let i = 0; i < limit; i++) {
      const sh = nodes[i];
      const cs = getComputedStyle(sh);
      const fillStr = cs.fill;
      if (fillStr && fillStr !== "none" && !fillStr.startsWith("url(")) {
        const fc = parseColor(fillStr);
        if (fc && fc.a >= 0.5) {
          const [, fs] = rgbToHsl(fc.r, fc.g, fc.b);
          const flum = relativeLuminance(fc.r, fc.g, fc.b);
          if (flum < 0.16 && fs < 0.22) {
            sh.setAttribute("data-zld-svgf", "1");
          }
        }
      }
      const strokeStr = cs.stroke;
      if (strokeStr && strokeStr !== "none" && !strokeStr.startsWith("url(")) {
        const sc = parseColor(strokeStr);
        if (sc && sc.a >= 0.5) {
          const [, ss] = rgbToHsl(sc.r, sc.g, sc.b);
          const slum = relativeLuminance(sc.r, sc.g, sc.b);
          if (slum < 0.20 && ss < 0.22) {
            sh.setAttribute("data-zld-svgs", "1");
          }
        }
      }
    }
  }

  // Rescue `<img src="*.svg">` dark wordmark logos (e.g. Trendyol `ty-plus.svg`) sitting on darkened headers
  function inspectSvgImageLogo(imgEl) {
    const src = imgEl.getAttribute("src") || "";
    if (!src) return;
    const isSvgSrc = /\.svg(?:$|[?#])/i.test(src) || /^data:image\/svg/i.test(src);
    if (!isSvgSrc) return;

    const checkNow = () => {
      if (!smartEngineActive || !imgEl.isConnected) return;
      const rect = imgEl.getBoundingClientRect();
      if (rect.width < 18 || rect.width > 340 || rect.height < 8 || rect.height > 110) return;

      const bgLum = findEffectiveOpaqueBgLuminance(imgEl);
      if (bgLum !== null && bgLum >= 0.25) return;

      // Try exact pixel luminance sampling if same-origin / CORS-allowed
      try {
        if (!svgImgProbeCanvas) {
          svgImgProbeCanvas = document.createElement("canvas");
          svgImgProbeCanvas.width = 24;
          svgImgProbeCanvas.height = 12;
          svgImgProbeCtx = svgImgProbeCanvas.getContext("2d", { willReadFrequently: true });
        }
        if (svgImgProbeCtx && imgEl.complete && imgEl.naturalWidth > 0) {
          svgImgProbeCtx.clearRect(0, 0, 24, 12);
          svgImgProbeCtx.drawImage(imgEl, 0, 0, 24, 12);
          const data = svgImgProbeCtx.getImageData(0, 0, 24, 12).data;
          let opaqueMono = 0;
          let darkMono = 0;
          let brightMono = 0;
          for (let p = 0; p < data.length; p += 4) {
            if (data[p + 3] < 64) continue;
            const [, sat] = rgbToHsl(data[p], data[p + 1], data[p + 2]);
            if (sat > 0.28) continue; // ignore colored brand part (e.g. orange "plus")
            opaqueMono++;
            const l = relativeLuminance(data[p], data[p + 1], data[p + 2]);
            if (l < 0.16) darkMono++;
            else if (l > 0.60) brightMono++;
          }
          if (opaqueMono >= 4 && darkMono / opaqueMono >= 0.65 && brightMono / opaqueMono < 0.15) {
            imgEl.setAttribute("data-zld-svglogo", "1");
          }
          return;
        }
      } catch {
        // Tainted cross-origin SVG image — use structural logo heuristic below
      }

      const isLogoContext = Boolean(
        /logo|brand/i.test(src) ||
        /logo|brand/i.test(imgEl.className || "") ||
        /logo|brand/i.test(imgEl.id || "") ||
        imgEl.closest('[id*="logo" i], [class*="logo" i], header a[href="/"]')
      );
      if (isLogoContext) {
        imgEl.setAttribute("data-zld-svglogo", "1");
      }
    };

    if (imgEl.complete) {
      checkNow();
    } else {
      imgEl.addEventListener("load", checkNow, { once: true });
    }
  }

  const INLINE_COLOR_HINT_RE = /color|background|border|shadow|fill|stroke/i;

  function inspectInlineAttributes(el, tokens) {
    let rawBg = "";
    let rawBgImg = "";
    let rawFg = "";
    let rawBd = "";
    const isCanvasEl = el === document.documentElement || el === document.body || el.id === "app" || el.id === "__next" || el.id === "root";
    const bgRole = isCanvasEl ? "bg-canvas" : "bg";

    if (el.hasAttribute("bgcolor")) {
      const bgAttr = el.getAttribute("bgcolor").trim();
      const norm = /^[0-9a-fA-F]{3,6}$/.test(bgAttr) ? `#${bgAttr}` : bgAttr;
      if (transformColor(norm, bgRole, tokens, false)) rawBg = norm;
    }

    if (el.tagName === "FONT" && el.hasAttribute("color")) {
      const fgAttr = el.getAttribute("color").trim();
      const norm = /^[0-9a-fA-F]{3,6}$/.test(fgAttr) ? `#${fgAttr}` : fgAttr;
      if (transformColor(norm, "fg", tokens, false)) rawFg = norm;
    }

    if (el.hasAttribute("style")) {
      const styleAttr = el.getAttribute("style");
      if (styleAttr && INLINE_COLOR_HINT_RE.test(styleAttr)) {
        const st = el.style;
        const inlBgCol = st.getPropertyValue("background-color").trim();
        const inlBgShort = st.getPropertyValue("background").trim();
        const inlBgImg = st.getPropertyValue("background-image").trim();

        if (inlBgCol) {
          const res = resolveCssVars(inlBgCol, latestVarMap);
          if (transformColor(res, bgRole, tokens, false)) rawBg = res;
        } else if (inlBgShort) {
          const res = resolveCssVars(inlBgShort, latestVarMap);
          if (/gradient\(/i.test(res)) {
            if (transformGradientOrMulti(res, bgRole, latestVarMap, null, tokens, location.href)) rawBgImg = res;
          } else {
            const tok = /url\(/i.test(res) ? extractColorFromShorthand(res) : res;
            if (tok && transformColor(tok, bgRole, tokens, false)) rawBg = tok;
          }
        }

        if (!rawBgImg && inlBgImg && /gradient\(/i.test(inlBgImg)) {
          const res = resolveCssVars(inlBgImg, latestVarMap);
          if (transformGradientOrMulti(res, bgRole, latestVarMap, null, tokens, location.href)) rawBgImg = res;
        }

        const inlFg = st.getPropertyValue("color").trim();
        if (inlFg) {
          const res = resolveCssVars(inlFg, latestVarMap);
          if (transformColor(res, "fg", tokens, false)) rawFg = res;
        }

        const inlBd = st.getPropertyValue("border-color").trim() || extractColorFromShorthand(resolveCssVars(st.getPropertyValue("border").trim(), latestVarMap));
        if (inlBd) {
          const res = resolveCssVars(inlBd, latestVarMap);
          if (transformColor(res, "border", tokens, false)) rawBd = res;
        }
      }
    }

    if (rawBg || rawBgImg || rawFg || rawBd) {
      const gid = getOrCreateGuardId(rawBg, bgRole, rawBgImg, rawFg, rawBd);
      if (el.getAttribute("data-zld-inl") !== gid) {
        el.setAttribute("data-zld-inl", gid);
      }
    } else if (el.hasAttribute("data-zld-inl")) {
      el.removeAttribute("data-zld-inl");
    }
  }

  function inspectElement(el, tokens) {
    if (!el || el.nodeType !== 1) return;
    const tag = el.tagName;
    if (SKIP_SCAN_TAGS.has(tag)) return;

    if (tag === "IMG") {
      inspectSvgImageLogo(el);
      return;
    }

    if (tag === "SVG" || tag === "svg") {
      inspectSvgElement(el);
      return;
    }

    if (el instanceof SVGElement || SVG_SHAPE_TAGS.has(tag)) return;

    if (el.shadowRoot) registerShadowRoot(el.shadowRoot);

    inspectInlineAttributes(el, tokens);

    if (el.hasAttribute("data-zld-fb")) return;

    let cs;
    try {
      cs = getComputedStyle(el);
    } catch {
      return;
    }
    if (!cs || cs.display === "none" || cs.visibility === "hidden") return;

    const isCanvasEl = el === document.documentElement || el === document.body || el.id === "app" || el.id === "__next" || el.id === "root" || tag === "MAIN";
    const bgRole = isCanvasEl ? "bg-canvas" : "bg";

    let fbBg = "";
    let fbBgImg = "";
    let fbFg = "";
    let fbBd = "";

    const bgStr = cs.backgroundColor;
    if (bgStr && bgStr !== "rgba(0, 0, 0, 0)" && bgStr !== "transparent") {
      const bgParsed = parseColor(bgStr);
      if (bgParsed && bgParsed.a >= 0.16) {
        const bgLum = relativeLuminance(bgParsed.r, bgParsed.g, bgParsed.b);
        if (bgLum >= 0.42 && !isTinyDecorativeLeaf(el)) {
          if (el.getRootNode() instanceof ShadowRoot) {
            el.setAttribute("data-zld-sbg", "1");
            return;
          }
          fbBg = bgStr;
        }
      }
    }

    const bgImg = cs.backgroundImage;
    if (bgImg && bgImg !== "none" && !bgImg.includes("url(") && bgImg.includes("gradient(")) {
      if (transformGradientOrMulti(bgImg, bgRole, latestVarMap, null, tokens, location.href)) {
        fbBgImg = bgImg;
      }
    }

    if (hasDirectText(el) || FORM_CONTROL_TAGS.has(tag)) {
      const fgStr = cs.color;
      if (fgStr) {
        const fgParsed = parseColor(fgStr);
        if (fgParsed && fgParsed.a >= 0.25) {
          const fgLum = relativeLuminance(fgParsed.r, fgParsed.g, fgParsed.b);
          if (fgLum < 0.34) {
            const hasPhotoBg = bgImg && bgImg !== "none" && bgImg.includes("url(") && !fbBg && (bgStr === "rgba(0, 0, 0, 0)" || bgStr === "transparent");
            if (!hasPhotoBg) {
              if (el.getRootNode() instanceof ShadowRoot) {
                el.setAttribute("data-zld-sfg", "1");
              } else {
                fbFg = fgStr;
              }
            }
          }
        }
      }
    }

    const btStr = cs.borderTopColor;
    if (btStr && btStr !== "rgba(0, 0, 0, 0)" && btStr !== "transparent" && parseFloat(cs.borderTopWidth) > 0) {
      const bdParsed = parseColor(btStr);
      if (bdParsed && bdParsed.a >= 0.35 && relativeLuminance(bdParsed.r, bdParsed.g, bdParsed.b) >= 0.55) {
        fbBd = btStr;
      }
    }

    if (fbBg || fbBgImg || fbFg || fbBd) {
      const gid = getOrCreateGuardId(fbBg, bgRole, fbBgImg, fbFg, fbBd);
      el.setAttribute("data-zld-fb", gid);
    }
  }

  // Budgeted incremental queue — <= 4ms per frame slice, 0% CPU during scroll!
  const scanQueue = [];

  function enqueueElementTree(root) {
    if (!root) return;
    if (root.nodeType === 1) {
      if (!inspectedElements.has(root)) {
        inspectedElements.add(root);
        scanQueue.push(root);
      }
      if (root.shadowRoot) registerShadowRoot(root.shadowRoot);
    }
    if (!root.querySelectorAll) return;
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT);
    let node = walker.nextNode();
    while (node) {
      if (!inspectedElements.has(node)) {
        inspectedElements.add(node);
        scanQueue.push(node);
      }
      if (node.shadowRoot) registerShadowRoot(node.shadowRoot);
      node = walker.nextNode();
    }
  }

  function flushScanSlice() {
    guardFrameId = null;
    guardIdleId = null;
    if (!smartEngineActive) {
      scanQueue.length = 0;
      pendingScanRoots.clear();
      return;
    }

    if (pendingScanRoots.size > 0) {
      for (const r of pendingScanRoots) {
        enqueueElementTree(r);
      }
      pendingScanRoots.clear();
    }

    if (scanQueue.length === 0) return;

    const tokens = computePaletteTokens(currentEffective);
    const deadline = performance.now() + 4.0;
    while (scanQueue.length > 0 && performance.now() < deadline) {
      const el = scanQueue.shift();
      if (el && el.isConnected) {
        inspectElement(el, tokens);
      }
    }

    if (scanQueue.length > 0) {
      scheduleGuardDrain(false);
    }
  }

  function scheduleGuardDrain(immediate = true) {
    if (guardFrameId || guardIdleId) return;
    if (immediate) {
      guardFrameId = requestAnimationFrame(flushScanSlice);
    } else if (typeof requestIdleCallback === "function") {
      guardIdleId = requestIdleCallback(flushScanSlice, { timeout: 120 });
    } else {
      guardFrameId = requestAnimationFrame(flushScanSlice);
    }
  }

  function queueSubtreeScan(root) {
    if (!smartEngineActive || !root) return;
    pendingScanRoots.add(root);
    scheduleGuardDrain(true);
  }

  function clearComputedFallbacksAndRescan() {
    if (!document.documentElement) return;
    const marked = document.querySelectorAll("[data-zld-fb]");
    for (let i = 0; i < marked.length; i++) {
      marked[i].removeAttribute("data-zld-fb");
    }
    inspectedElements = new WeakSet();
    scanQueue.length = 0;
    if (document.body) queueSubtreeScan(document.body);
  }

  function clearAllGuardMarks() {
    if (!document.documentElement) return;
    const marked = document.querySelectorAll("[data-zld-inl], [data-zld-fb], [data-zld-svgf], [data-zld-svgs], [data-zld-svglogo]");
    for (let i = 0; i < marked.length; i++) {
      marked[i].removeAttribute("data-zld-inl");
      marked[i].removeAttribute("data-zld-fb");
      marked[i].removeAttribute("data-zld-svgf");
      marked[i].removeAttribute("data-zld-svgs");
      marked[i].removeAttribute("data-zld-svglogo");
    }
    for (let i = 0; i < trackedShadowRefs.length; i++) {
      const sr = trackedShadowRefs[i].deref();
      if (!sr) continue;
      const shadowStyle = sr.querySelector && sr.querySelector("style[data-zld-shadow]");
      if (shadowStyle) shadowStyle.remove();
      const sbg = sr.querySelectorAll && sr.querySelectorAll("[data-zld-sbg], [data-zld-sfg]");
      if (sbg) {
        for (let j = 0; j < sbg.length; j++) {
          sbg[j].removeAttribute("data-zld-sbg");
          sbg[j].removeAttribute("data-zld-sfg");
        }
      }
    }
    inspectedElements = new WeakSet();
    scanQueue.length = 0;
    pendingScanRoots.clear();
  }

  // ---------- Watchers & Lifecycle ----------

  function scheduleSmartRebuild(delayMs = 60) {
    if (rebuildTimer) clearTimeout(rebuildTimer);
    rebuildTimer = setTimeout(() => {
      rebuildTimer = null;
      rebuildSmartCss();
    }, delayMs);
  }

  function isSheetElement(node) {
    if (!node || node.nodeType !== 1) return false;
    if (node.id && node.id.startsWith("zld-")) return false;
    const tag = node.tagName;
    if (tag === "STYLE") return true;
    if (tag === "LINK") {
      const rel = (node.getAttribute("rel") || "").toLowerCase();
      return rel.includes("stylesheet");
    }
    return false;
  }

  function startStyleWatcher() {
    if (docObserver || !document.documentElement) return;
    docObserver = new MutationObserver((mutations) => {
      if (!smartEngineActive) return;
      let needsSheetRebuild = false;
      let sawElementAddOrClassChange = false;

      for (let i = 0; i < mutations.length; i++) {
        const m = mutations[i];
        if (m.type === "childList") {
          for (let j = 0; j < m.addedNodes.length; j++) {
            const node = m.addedNodes[j];
            if (node.nodeType !== 1) continue;
            if (node.id && node.id.startsWith("zld-")) continue;

            if (isSheetElement(node)) {
              needsSheetRebuild = true;
              if (node.tagName === "LINK") {
                node.addEventListener("load", () => {
                  if (smartEngineActive) {
                    clearComputedFallbacksAndRescan();
                    scheduleSmartRebuild(20);
                  }
                }, { once: true });
              }
            } else {
              sawElementAddOrClassChange = true;
              if (node.querySelector && node.querySelector('style, link[rel*="stylesheet" i]')) {
                needsSheetRebuild = true;
              }
              pendingScanRoots.add(node);
            }
          }
          for (let j = 0; j < m.removedNodes.length; j++) {
            const rNode = m.removedNodes[j];
            if (isSheetElement(rNode)) needsSheetRebuild = true;
          }
        } else if (m.type === "attributes") {
          const target = m.target;
          if (!target || target.nodeType !== 1) continue;
          if (target.id && target.id.startsWith("zld-")) continue;

          if (m.attributeName === "style") {
            const st = target.getAttribute("style") || "";
            if (st.includes("--") && (target === document.documentElement || target === document.body)) {
              needsSheetRebuild = true;
            }
            if (INLINE_COLOR_HINT_RE.test(st) || target.hasAttribute("data-zld-inl")) {
              inspectedElements.delete(target);
              pendingScanRoots.add(target);
            }
          } else if (m.attributeName === "class" || m.attributeName === "bgcolor") {
            sawElementAddOrClassChange = true;
            if (target.hasAttribute("data-zld-fb")) target.removeAttribute("data-zld-fb");
            inspectedElements.delete(target);
            pendingScanRoots.add(target);
          }
        } else if (m.type === "characterData") {
          const p = m.target && m.target.parentNode;
          if (p && p.nodeType === 1 && p.tagName === "STYLE" && !(p.id && p.id.startsWith("zld-"))) {
            needsSheetRebuild = true;
          }
        }
      }

      if (!needsSheetRebuild && sawElementAddOrClassChange && hasCssInJsRuleChanges()) {
        needsSheetRebuild = true;
      }

      if (needsSheetRebuild) {
        scheduleSmartRebuild(45);
      }
      if (pendingScanRoots.size > 0) {
        scheduleGuardDrain(true);
      }
    });

    docObserver.observe(document.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["style", "class", "bgcolor"]
    });
  }

  function stopSmartEngine() {
    smartEngineActive = false;
    if (rebuildTimer) {
      clearTimeout(rebuildTimer);
      rebuildTimer = null;
    }
    if (guardFrameId) {
      cancelAnimationFrame(guardFrameId);
      guardFrameId = null;
    }
    if (guardIdleId && typeof cancelIdleCallback === "function") {
      cancelIdleCallback(guardIdleId);
      guardIdleId = null;
    }
    if (docObserver) {
      docObserver.disconnect();
      docObserver = null;
    }
    const smartEl = document.getElementById(SMART_STYLE_ID);
    if (smartEl) smartEl.remove();
    const guardEl = document.getElementById(GUARD_STYLE_ID);
    if (guardEl) guardEl.remove();
    clearAllGuardMarks();
  }

  // ---------- Core DOM Application ----------

  function ensureCoreStyle() {
    let el = document.getElementById(CORE_STYLE_ID);
    if (!el) {
      el = document.createElement("style");
      el.id = CORE_STYLE_ID;
      el.textContent = CORE_CSS;
      (document.head || document.documentElement).appendChild(el);
    }
    return el;
  }

  function removeStyleState() {
    stopSmartEngine();
    const root = document.documentElement;
    if (!root) return;
    root.removeAttribute("data-zld");
    root.removeAttribute("data-zld-dim");
    root.removeAttribute("data-zld-media");
    root.removeAttribute("data-zld-canvas");
    root.removeAttribute("data-zld-crisp");
    root.style.removeProperty("--zld-surface-base");
    root.style.removeProperty("--zld-surface-elevated");
    root.style.removeProperty("--zld-surface-subtle");
    root.style.removeProperty("--zld-border");
    root.style.removeProperty("--zld-fg-primary");
    root.style.removeProperty("--zld-fg-muted");
  }

  function applyVisualSettings(settings) {
    const root = document.documentElement;
    if (!root) return;
    currentEffective = settings;
    ensureCoreStyle();

    const mode = settings.mode || "smart";
    const tokens = computePaletteTokens(settings);

    root.style.setProperty("--zld-surface-base", tokens.surfaceBase);
    root.style.setProperty("--zld-surface-elevated", tokens.surfaceElevated);
    root.style.setProperty("--zld-surface-subtle", tokens.surfaceSubtle);
    root.style.setProperty("--zld-border", tokens.border);
    root.style.setProperty("--zld-fg-primary", tokens.fgPrimary);
    root.style.setProperty("--zld-fg-muted", tokens.fgMuted);

    root.setAttribute("data-zld-dim", settings.dimImages !== false ? "1" : "0");
    root.setAttribute("data-zld-media", settings.protectMedia ? "1" : "0");
    root.setAttribute("data-zld-canvas", settings.protectCanvas ? "1" : "0");
    if (settings.crispFonts) {
      root.setAttribute("data-zld-crisp", "1");
    } else {
      root.removeAttribute("data-zld-crisp");
    }

    root.setAttribute("data-zld", mode);

    if (mode === "smart" || mode === "oled") {
      smartEngineActive = true;
      if (document.readyState !== "loading") {
        rebuildSmartCss();
        startStyleWatcher();
      }
    } else {
      stopSmartEngine();
    }
  }

  function findEffectiveOpaqueBgLuminance(startEl) {
    let cur = startEl;
    while (cur && cur.nodeType === 1) {
      const bg = getComputedStyle(cur).backgroundColor;
      const c = parseColor(bg);
      if (c && c.a >= 0.5) {
        return relativeLuminance(c.r, c.g, c.b);
      }
      cur = cur.parentElement;
    }
    return null;
  }

  function checkNativeDark() {
    const root = document.documentElement;
    if (!root || !document.body) return false;

    if (!IS_TOP_FRAME && window.innerWidth <= 4 && window.innerHeight <= 4) {
      return true;
    }

    const prevMode = root.getAttribute("data-zld");
    const coreEl = document.getElementById(CORE_STYLE_ID);
    const smartEl = document.getElementById(SMART_STYLE_ID);
    const guardEl = document.getElementById(GUARD_STYLE_ID);
    if (prevMode) root.removeAttribute("data-zld");
    if (coreEl) coreEl.disabled = true;
    if (smartEl) smartEl.disabled = true;
    if (guardEl) guardEl.disabled = true;

    let isDark = false;
    try {
      const meta = document.querySelector('meta[name="color-scheme"]');
      const metaContent = meta ? (meta.getAttribute("content") || "").trim().toLowerCase() : "";
      const metaDarkOnly = metaContent === "dark";

      const rootBodyLum = findEffectiveOpaqueBgLuminance(document.body);

      const appContainers = [
        document.querySelector("#__next"),
        document.querySelector("#root"),
        document.querySelector("#app"),
        document.querySelector("main"),
        document.querySelector('[role="main"]')
      ];

      let containerLum = null;
      const vw = Math.max(window.innerWidth || 0, 1);
      const vh = Math.max(window.innerHeight || 0, 1);
      for (const el of appContainers) {
        if (!el) continue;
        const rect = el.getBoundingClientRect();
        if (rect.width >= vw * 0.45 && rect.height >= Math.min(vh * 0.35, 180)) {
          const lum = findEffectiveOpaqueBgLuminance(el);
          if (lum !== null) {
            containerLum = lum;
            break;
          }
        }
      }

      if (containerLum === null && vw > 40 && vh > 40 && typeof document.elementFromPoint === "function") {
        const centerEl = document.elementFromPoint(Math.floor(vw * 0.5), Math.floor(vh * 0.38));
        if (centerEl && centerEl !== root && centerEl !== document.body && !(centerEl instanceof HTMLImageElement) && !(centerEl instanceof HTMLVideoElement)) {
          containerLum = findEffectiveOpaqueBgLuminance(centerEl);
        }
      }

      if (containerLum !== null && containerLum >= 0.35) {
        isDark = false;
      } else if (containerLum !== null && containerLum < 0.09) {
        isDark = true;
      } else if (rootBodyLum !== null) {
        isDark = rootBodyLum < 0.09;
      } else if (metaDarkOnly) {
        isDark = true;
      }
    } catch {
      isDark = false;
    }

    if (coreEl) coreEl.disabled = false;
    if (smartEl) smartEl.disabled = false;
    if (guardEl) guardEl.disabled = false;
    if (prevMode) root.setAttribute("data-zld", prevMode);
    return isDark;
  }

  function migrateConfig(cfg) {
    if (!cfg || (cfg.schemaVersion || 1) >= SCHEMA_VERSION) return cfg;
    // Upgrade to v4 calibrated eye-comfort defaults while preserving per-site manual on/off switches
    const cleanedSites = {};
    for (const [host, s] of Object.entries(cfg.sites || {})) {
      if (!s || typeof s !== "object") continue;
      if (typeof s.enabled === "boolean") {
        cleanedSites[host] = { enabled: s.enabled };
      }
    }
    const migrated = {
      ...DEFAULTS,
      uiLang: cfg.uiLang,
      globalEnabled: cfg.globalEnabled ?? true,
      listMode: cfg.listMode || "all",
      autoSkipDark: cfg.autoSkipDark ?? true,
      schemaVersion: SCHEMA_VERSION,
      defaults: { ...DEFAULTS.defaults },
      sites: cleanedSites
    };
    chrome.storage.local.set(migrated);
    return migrated;
  }

  function resolveConfig(rawCfg) {
    const cfg = migrateConfig(rawCfg || {});
    const merged = {
      schemaVersion: SCHEMA_VERSION,
      globalEnabled: cfg.globalEnabled ?? DEFAULTS.globalEnabled,
      listMode: cfg.listMode || DEFAULTS.listMode,
      autoSkipDark: cfg.autoSkipDark ?? DEFAULTS.autoSkipDark,
      defaults: { ...DEFAULTS.defaults, ...(cfg.defaults || {}) },
      sites: cfg.sites || {}
    };

    const siteCfg = merged.sites[HOST] || null;
    const effective = { ...merged.defaults, ...(siteCfg || {}) };

    if (!merged.globalEnabled) {
      return { active: false, reason: "global_off", effective };
    }
    if (siteCfg && siteCfg.enabled === false) {
      return { active: false, reason: "site_off", effective };
    }
    if (siteCfg && siteCfg.enabled === true) {
      return { active: true, reason: "site_forced", effective };
    }
    if (merged.listMode === "whitelist") {
      return { active: false, reason: "not_in_whitelist", effective };
    }
    if (merged.autoSkipDark && detectedNativeDark) {
      return { active: false, reason: "native_dark", effective };
    }
    return { active: true, reason: "global_on", effective };
  }

  function saveFastCache(active, effective) {
    try {
      sessionStorage.setItem(CACHE_KEY, JSON.stringify({ active, effective }));
    } catch {
      // Ignore restricted sessionStorage
    }
  }

  function reportStateToBadge() {
    if (!IS_TOP_FRAME) return;
    try {
      chrome.runtime.sendMessage({ type: "REPORT_STATE", state: lastAppliedState }, () => {
        void chrome.runtime.lastError;
      });
    } catch {
      // Ignore orphaned content script context
    }
  }

  function applyFromConfig(cfg) {
    currentConfig = cfg;
    const res = resolveConfig(cfg);
    lastAppliedState = {
      active: res.active,
      reason: res.reason,
      mode: res.effective.mode,
      detectedNativeDark,
      host: HOST
    };

    if (res.active) {
      applyVisualSettings(res.effective);
    } else {
      removeStyleState();
    }
    saveFastCache(res.active, res.effective);
    reportStateToBadge();
  }

  function applyFastCacheSync() {
    try {
      const raw = sessionStorage.getItem(CACHE_KEY);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (parsed && parsed.active && parsed.effective) {
        applyVisualSettings(parsed.effective);
      }
    } catch {
      // Ignore invalid cache
    }
  }

  function loadAndApply() {
    chrome.storage.local.get(null, (stored) => {
      if (chrome.runtime.lastError) return;
      applyFromConfig(stored && Object.keys(stored).length ? stored : DEFAULTS);
    });
  }

  function runPostLoadTasks() {
    detectedNativeDark = checkNativeDark();
    if (currentConfig) {
      applyFromConfig(currentConfig);
    }
    if (smartEngineActive) {
      rebuildSmartCss();
      startStyleWatcher();
    }
  }

  function toggleCurrentSite() {
    if (!IS_TOP_FRAME) return;
    chrome.storage.local.get(null, (stored) => {
      if (chrome.runtime.lastError) return;
      const base = stored && Object.keys(stored).length ? stored : DEFAULTS;
      const res = resolveConfig(base);
      const sites = { ...(base.sites || {}) };
      const existing = sites[HOST] ? { ...sites[HOST] } : {};
      existing.enabled = !res.active;
      sites[HOST] = existing;
      chrome.storage.local.set({ sites });
    });
  }

  // 1. Pre-paint cache (0ms, zero white flash)
  applyFastCacheSync();

  // 2. Load config
  loadAndApply();

  // 3. Post-load + hydration + SPA route change hooks (zero scroll polling!)
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => {
      runPostLoadTasks();
      setTimeout(() => { if (smartEngineActive) rebuildSmartCss(); }, 300);
      setTimeout(() => { if (smartEngineActive) rebuildSmartCss(); }, 1100);
    }, { once: true });
    window.addEventListener("load", () => {
      if (smartEngineActive) {
        clearComputedFallbacksAndRescan();
        rebuildSmartCss();
      }
    }, { once: true });
  } else {
    runPostLoadTasks();
  }

  if ("navigation" in window && window.navigation && typeof window.navigation.addEventListener === "function") {
    window.navigation.addEventListener("navigatesuccess", () => {
      if (smartEngineActive) {
        scheduleSmartRebuild(90);
        if (document.body) queueSubtreeScan(document.body);
      }
    });
  }

  // 4. Cross-tab sync
  chrome.storage.onChanged.addListener((_changes, area) => {
    if (area === "local") loadAndApply();
  });

  // 5. Popup / shortcut messaging
  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg || !msg.type) return;
    if (msg.type === "GET_STATE") {
      if (!IS_TOP_FRAME) return;
      sendResponse(lastAppliedState);
      return true;
    }
    if (msg.type === "APPLY_CONFIG" && msg.config) {
      applyFromConfig(msg.config);
      if (IS_TOP_FRAME) {
        sendResponse(lastAppliedState);
        return true;
      }
      return;
    }
    if (msg.type === "TOGGLE_SITE") {
      if (!IS_TOP_FRAME) return;
      toggleCurrentSite();
      sendResponse({ ok: true });
      return true;
    }
  });
})();
