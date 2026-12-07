// content.js — Vespera v3.1 Universal Zero-Guesswork Dark Engine
(() => {
  "use strict";

  const IS_TOP_FRAME = (() => {
    try {
      return window.self === window.top;
    } catch {
      return false;
    }
  })();

  // Zero-allocation immediate bailout on invisible ad, pixel, and telemetry subframes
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
      // Cross-origin frameElement restricted — continue
    }
  }

  const CORE_STYLE_ID = "zld-style-core";
  const SMART_STYLE_ID = "zld-style-smart";
  const ICON_STYLE_ID = "zld-style-icons";
  const GUARD_STYLE_ID = "zld-style-guard";
  const CACHE_KEY = "zld_fast_cache_v7";
  const SCHEMA_VERSION = 6;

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
    listMode: "all",
    autoSkipDark: true,
    defaults: {
      mode: "smart",     // "smart" (Calm Matte Slate) | "oled" | "palette" | "filter"
      bgTone: 0,         // -15 .. +15 — 0 CSS filter on root!
      fgTone: 79,        // 70 .. 94 (%) — 79% (~7.3:1) eliminates halation day & night!
      warmth: 5,         // 0 .. 35 (%) — gentle blue-light balance
      dimImages: true,   // softens glaring #ffffff studio photos (0 text filter!)
      crispFonts: false,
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
  let inlineScanTimer = null;
  let lastKnownSheetCount = 0;

  const colorParseCache = new Map();
  const sheetRewriteCache = new WeakMap();

  // Memory-lean remote CSS storage: stores ONLY extracted vars + rewritten output string,
  // releasing temporary Blink CSSStyleSheet objects immediately so 0 duplicate C++ sheets remain in RAM!
  const remoteSheetData = new Map();       // url -> { rootVars, scopedVars, deps, rawCssLen, varSig, css }
  const remoteRawTemp = new Map();         // url -> strippedCss (evicted right after compile; re-fetched from SW LRU on slider drag)
  const remoteCssPending = new Set();

  // External SVG & transparent-cutout raster logo/icon rescue (0 filter: invert hue corruption!)
  const svgDataUriCache = new Map();       // `${svgUrl}|${fgHex}` -> rewritten data:image/svg+xml URI | null
  const svgPendingUrls = new Set();
  const pendingCssSvgRules = new Map();    // `${sel}\x1f${prop}` -> { sel, prop, svgUrl, imp }
  const rasterRewriteCache = new Map();    // `${imgUrl}|${fgHex}` -> rewritten data:image/png URI | "skip"
  const rasterPendingCbs = new Map();      // `${imgUrl}|${fgHex}` -> Array<(uri) => void>

  // Lightweight inline [style] / [bgcolor] + Tag-Agnostic IntersectionObserver safety net (0 offscreen DOM walks!)
  const guardEntries = new Map();
  let guardSeq = 0;
  let lastGuardPaletteKey = "";
  let viewportObserver = null;
  let interactionTimer = null;
  let cutoutProbeCanvas = null;
  let cutoutProbeCtx = null;
  const NON_VISUAL_TAGS = new Set([
    "SCRIPT", "STYLE", "LINK", "META", "HEAD", "TITLE", "BASE", "NOSCRIPT", "TEMPLATE",
    "IMG", "VIDEO", "AUDIO", "PICTURE", "SOURCE", "TRACK", "CANVAS", "IFRAME", "OBJECT",
    "EMBED", "MAP", "AREA", "BR", "WBR", "PARAM"
  ]);
  const FORM_TAGS = new Set(["INPUT", "TEXTAREA", "SELECT", "BUTTON", "TD", "TH"]);

  const observedShadows = new WeakSet();
  let trackedShadowRefs = [];
  let latestVarMap = new Map();
  let latestVarRoles = new Map(); // `--var` -> "bg" | "fg" | "border" | "conflict" (inferred from actual CSS usage!)
  let probeCtx = null;

  // Base CSS — Zero `filter:` on <html> in smart / oled / palette modes -> 100% ClearType!
  const CORE_CSS = `
html[data-zld="smart"],
html[data-zld="oled"] {
  color-scheme: dark;
  background-color: var(--zld-surface-base, #1f2228);
}
:where(html[data-zld="smart"]),
:where(html[data-zld="smart"] body),
:where(html[data-zld="oled"]),
:where(html[data-zld="oled"] body) {
  background-color: var(--zld-surface-base, #1f2228);
  color: var(--zld-fg-primary, #c5cad3);
}
:where(html[data-zld="smart"], html[data-zld="oled"]) :where(
  input:not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="color"]):not([type="file"]):not([type="image"]):not([type="button"]):not([type="submit"]):not([type="reset"]),
  textarea,
  select
) {
  background-color: var(--zld-surface-well, #23272e);
  color: var(--zld-fg-primary, #c5cad3);
  border-color: var(--zld-border, #363b44);
}
:where(html[data-zld="smart"], html[data-zld="oled"]) :where(input[type="checkbox"], input[type="radio"]) {
  color-scheme: dark;
  accent-color: #4c8bf5;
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
  -webkit-box-shadow: 0 0 0 1000px var(--zld-surface-well, #23272e) inset !important;
  -webkit-text-fill-color: var(--zld-fg-primary, #c5cad3) !important;
  caret-color: var(--zld-fg-primary, #c5cad3) !important;
}
html[data-zld-crisp="1"] body {
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
}
html[data-zld="smart"] ::selection,
html[data-zld="oled"] ::selection,
html[data-zld="palette"] ::selection {
  background-color: rgba(88, 154, 230, 0.32);
  color: #eef1f6;
}
html[data-zld="smart"] ::placeholder,
html[data-zld="oled"] ::placeholder,
html[data-zld="palette"] ::placeholder {
  color: var(--zld-fg-muted, #8e95a2) !important;
  opacity: 0.88;
}

/* Soft anti-glare photo dimming (only bitmap <img>, 0 filter on text -> 100% ClearType!) */
html[data-zld="smart"][data-zld-dim="1"] img:not([src$=".svg" i]):not([src*=".svg?" i]):not([src^="data:image/svg" i]):not([data-zld-icoinv]),
html[data-zld="oled"][data-zld-dim="1"] img:not([src$=".svg" i]):not([src*=".svg?" i]):not([src^="data:image/svg" i]):not([data-zld-icoinv]) {
  filter: brightness(0.85) contrast(1.01);
  transition: filter 0.18s ease;
}
html[data-zld="smart"][data-zld-dim="1"] :is(img:hover, a:hover img):not([data-zld-icoinv]),
html[data-zld="oled"][data-zld-dim="1"] :is(img:hover, a:hover img):not([data-zld-icoinv]) {
  filter: brightness(0.97) contrast(1.01);
}
html[data-zld="smart"] img[data-zld-icoinv="1"],
html[data-zld="oled"] img[data-zld-icoinv="1"] {
  filter: invert(0.83) hue-rotate(180deg) !important;
}
html[data-zld="smart"] img[data-zld-icoinv="2"],
html[data-zld="oled"] img[data-zld-icoinv="2"] {
  filter: none !important;
}

/* Universal Pure-CSS SVG & <svg><use href="#sprite"> Icon Rescue (0 JS / 0 RAM!) */
:where(html[data-zld="smart"], html[data-zld="oled"]) :where(svg:not([fill])) {
  fill: currentColor;
}
html[data-zld="smart"] svg :is(path, g, polygon, polyline, circle, ellipse, rect, use, text, tspan):is(
  [fill="#000" i], [fill="#000000" i], [fill="black" i],
  [fill="#111" i], [fill="#111111" i], [fill="#111827" i], [fill="#0f172a" i],
  [fill="#1a1a1a" i], [fill="#1b1b1b" i], [fill="#1c1c1c" i], [fill="#1e1e1e" i], [fill="#1f1f1f" i], [fill="#1f2937" i],
  [fill="#202020" i], [fill="#212121" i], [fill="#222" i], [fill="#222222" i], [fill="#231f20" i], [fill="#242424" i], [fill="#282828" i], [fill="#2b2b2b" i],
  [fill="#333" i], [fill="#333333" i], [fill="#374151" i], [fill="#334155" i], [fill="#3c3c3c" i], [fill="#404040" i], [fill="#444" i], [fill="#484848" i],
  [fill^="rgb(0,"], [fill^="rgb(17,"], [fill^="rgb(26,"], [fill^="rgb(31,"], [fill^="rgb(33,"], [fill^="rgb(34,"], [fill^="rgb(35,"], [fill^="rgb(51,"]
),
html[data-zld="oled"] svg :is(path, g, polygon, polyline, circle, ellipse, rect, use, text, tspan):is(
  [fill="#000" i], [fill="#000000" i], [fill="black" i],
  [fill="#111" i], [fill="#111111" i], [fill="#111827" i], [fill="#0f172a" i],
  [fill="#1a1a1a" i], [fill="#1b1b1b" i], [fill="#1c1c1c" i], [fill="#1e1e1e" i], [fill="#1f1f1f" i], [fill="#1f2937" i],
  [fill="#202020" i], [fill="#212121" i], [fill="#222" i], [fill="#222222" i], [fill="#231f20" i], [fill="#242424" i], [fill="#282828" i], [fill="#2b2b2b" i],
  [fill="#333" i], [fill="#333333" i], [fill="#374151" i], [fill="#334155" i], [fill="#3c3c3c" i], [fill="#404040" i], [fill="#444" i], [fill="#484848" i],
  [fill^="rgb(0,"], [fill^="rgb(17,"], [fill^="rgb(26,"], [fill^="rgb(31,"], [fill^="rgb(33,"], [fill^="rgb(34,"], [fill^="rgb(35,"], [fill^="rgb(51,"]
) {
  fill: var(--zld-fg-primary, #c5cad3) !important;
}

html[data-zld="smart"] svg :is(path, g, polygon, polyline, circle, ellipse, rect, line, use):is(
  [stroke="#000" i], [stroke="#000000" i], [stroke="black" i],
  [stroke="#111" i], [stroke="#111111" i], [stroke="#111827" i], [stroke="#0f172a" i],
  [stroke="#1a1a1a" i], [stroke="#1b1b1b" i], [stroke="#1e1e1e" i], [stroke="#1f1f1f" i], [stroke="#1f2937" i],
  [stroke="#202020" i], [stroke="#212121" i], [stroke="#222" i], [stroke="#222222" i], [stroke="#231f20" i], [stroke="#2b2b2b" i],
  [stroke="#333" i], [stroke="#333333" i], [stroke="#374151" i], [stroke="#3c3c3c" i], [stroke="#444" i], [stroke="#484848" i], [stroke="#555" i],
  [stroke^="rgb(0,"], [stroke^="rgb(17,"], [stroke^="rgb(26,"], [stroke^="rgb(31,"], [stroke^="rgb(33,"], [stroke^="rgb(34,"], [stroke^="rgb(35,"], [stroke^="rgb(51,"]
),
html[data-zld="oled"] svg :is(path, g, polygon, polyline, circle, ellipse, rect, line, use):is(
  [stroke="#000" i], [stroke="#000000" i], [stroke="black" i],
  [stroke="#111" i], [stroke="#111111" i], [stroke="#111827" i], [stroke="#0f172a" i],
  [stroke="#1a1a1a" i], [stroke="#1b1b1b" i], [stroke="#1e1e1e" i], [stroke="#1f1f1f" i], [stroke="#1f2937" i],
  [stroke="#202020" i], [stroke="#212121" i], [stroke="#222" i], [stroke="#222222" i], [stroke="#231f20" i], [stroke="#2b2b2b" i],
  [stroke="#333" i], [stroke="#333333" i], [stroke="#374151" i], [stroke="#3c3c3c" i], [stroke="#444" i], [stroke="#484848" i], [stroke="#555" i],
  [stroke^="rgb(0,"], [stroke^="rgb(17,"], [stroke^="rgb(26,"], [stroke^="rgb(31,"], [stroke^="rgb(33,"], [stroke^="rgb(34,"], [stroke^="rgb(35,"], [stroke^="rgb(51,"]
) {
  stroke: var(--zld-fg-primary, #c5cad3) !important;
}

html[data-zld="smart"] svg :is(text, tspan):is(
  [fill="#4b5563" i], [fill="#475569" i], [fill="#666" i], [fill="#666666" i],
  [fill="#6b7280" i], [fill="#64748b" i], [fill="#71717a" i], [fill="#808080" i], [fill="#888" i]
),
html[data-zld="oled"] svg :is(text, tspan):is(
  [fill="#4b5563" i], [fill="#475569" i], [fill="#666" i], [fill="#666666" i],
  [fill="#6b7280" i], [fill="#64748b" i], [fill="#71717a" i], [fill="#808080" i], [fill="#888" i]
) {
  fill: var(--zld-fg-muted, #9299a6) !important;
}

html[data-zld="smart"] svg :is(line, path):is([stroke="#ccc" i], [stroke="#cccccc" i], [stroke="#ddd" i], [stroke="#e5e7eb" i], [stroke="#e2e8f0" i], [stroke="#f3f4f6" i], [stroke="#f1f5f9" i], [stroke="#ebebeb" i]),
html[data-zld="oled"] svg :is(line, path):is([stroke="#ccc" i], [stroke="#cccccc" i], [stroke="#ddd" i], [stroke="#e5e7eb" i], [stroke="#e2e8f0" i], [stroke="#f3f4f6" i], [stroke="#f1f5f9" i], [stroke="#ebebeb" i]) {
  stroke: var(--zld-border, #363b44) !important;
}

/* Mode 3: Sade Palet (Static CSS, Zero filter, 100% ClearType) */
html[data-zld="palette"] {
  color-scheme: dark !important;
  background-color: var(--zld-surface-base, #1f2228) !important;
  min-height: 100vh !important;
}
html[data-zld="palette"] body {
  background-color: var(--zld-surface-base, #1f2228) !important;
  color: var(--zld-fg-primary, #c5cad3) !important;
}
html[data-zld="palette"] :where(section, main, article, aside, header, footer, nav, dialog, table, thead, tbody, tfoot, tr, th, td, blockquote, pre, code, div, ul, ol, li, dl, form, fieldset) {
  background-color: var(--zld-surface-elevated, #272b33) !important;
  color: var(--zld-fg-primary, #c5cad3) !important;
  border-color: var(--zld-border, #363b44) !important;
}
html[data-zld="palette"] :where(p, span, h1, h2, h3, h4, h5, h6, li, dt, dd, label, caption, legend, strong, em, small, b) {
  color: var(--zld-fg-primary, #c5cad3) !important;
}
html[data-zld="palette"] a {
  color: #79aef2 !important;
}
html[data-zld="palette"] a:visited {
  color: #ae9bf0 !important;
}
html[data-zld="palette"] :where(input, textarea, select, button) {
  background-color: var(--zld-surface-well, #23272e) !important;
  color: var(--zld-fg-primary, #c5cad3) !important;
  border-color: var(--zld-border, #3a3f49) !important;
}
html[data-zld="palette"] th {
  background-color: var(--zld-surface-well, #23272e) !important;
}

/* Mode 4: GPU Filter fallback */
html[data-zld="filter"] {
  background-color: #ffffff !important;
  min-height: 100vh !important;
  color-scheme: light !important;
  filter: invert(0.89) hue-rotate(180deg) !important;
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

  // ---------- Color Math, True RGB Chroma & Monotonic Elevation ----------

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
    if (max === min) return [0, 0, l, 0];
    const d = max - min; // True RGB chroma (0..1) — immune to HSL near-white saturation explosion!
    const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    let h;
    if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    return [h / 6, s, l, d];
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

  function rgbToHex(r, g, b) {
    const hex = (n) => clamp(Math.round(n), 0, 255).toString(16).padStart(2, "0");
    return `#${hex(r)}${hex(g)}${hex(b)}`;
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
    const bgShift = clamp(Number(settings.bgTone ?? 0), -15, 15) / 260;
    const rawFg = clamp(Number(settings.fgTone ?? 79), 70, 94) / 100;
    const fgTop = isOled && rawFg <= 0.84 ? Math.min(rawFg, 0.80) : rawFg;
    const warmth = clamp(Number(settings.warmth ?? 5), 0, 35) / 100;

    // Unified GitHub-Dimmed / Darcula calm neutral slate (zero bruised-rainbow tinting!)
    let neutralHue = 218 / 360;
    let neutralSat = isOled ? 0.05 : 0.08;
    if (warmth > 0.08) {
      const wFactor = clamp((warmth - 0.08) / 0.27, 0, 1);
      neutralHue = ((218 * (1 - wFactor * 0.84) + 38 * (wFactor * 0.84) + 360) % 360) / 360;
      neutralSat = clamp(0.05 + wFactor * 0.11, 0.05, 0.15);
    } else if (warmth > 0.02) {
      neutralSat = isOled ? 0.045 : 0.065;
    }

    // Daytime- & Nighttime-comfortable base floor (~13.2% #1f2228 in smart, ~5.6% #0d0f12 in oled)
    const baseFloor = isOled
      ? clamp(0.056 + bgShift * 0.65, 0.0, 0.11)
      : clamp(0.132 + bgShift, 0.065, 0.20);
    // Recessed wells / wrappers (#22262c) < Elevated white cards (#282c34)
    const wellL = clamp(baseFloor + (isOled ? 0.026 : 0.016), 0.045, 0.22);
    const elevL = clamp(baseFloor + (isOled ? 0.056 : 0.042), 0.075, 0.25);
    const borderL = clamp(elevL + 0.050, 0.14, 0.30);

    const fgHue = warmth > 0.06 ? 40 / 360 : 216 / 360;
    const fgSat = warmth > 0.08 ? clamp((warmth - 0.04) * 0.28, 0.04, 0.13) : 0.07;
    const mutedL = clamp(fgTop - 0.18, 0.50, 0.70);

    const [fgR, fgG, fgB] = hslToRgb(fgHue, fgSat, fgTop);
    const [mutR, mutG, mutB] = hslToRgb(fgHue, fgSat * 0.75, mutedL);
    const [wellR, wellG, wellB] = hslToRgb(neutralHue, neutralSat, wellL);
    const [bdR, bdG, bdB] = hslToRgb(neutralHue, neutralSat, borderL);
    const toCssRgb = (h, s, l) => {
      const [r, g, b] = hslToRgb(h, s, l);
      return `rgb(${r}, ${g}, ${b})`;
    };

    return {
      isOled,
      baseFloor,
      wellL,
      elevL,
      borderL,
      fgTop,
      warmth,
      neutralHue,
      neutralSat,
      fgHue,
      fgSat,
      fgR,
      fgG,
      fgB,
      fgHex: rgbToHex(fgR, fgG, fgB),
      fgMutedHex: rgbToHex(mutR, mutG, mutB),
      wellHex: rgbToHex(wellR, wellG, wellB),
      borderHex: rgbToHex(bdR, bdG, bdB),
      surfaceBase: toCssRgb(neutralHue, neutralSat, baseFloor),
      surfaceWell: `rgb(${wellR}, ${wellG}, ${wellB})`,
      surfaceElevated: toCssRgb(neutralHue, neutralSat, elevL),
      border: `rgb(${bdR}, ${bdG}, ${bdB})`,
      fgPrimary: `rgb(${fgR}, ${fgG}, ${fgB})`,
      fgMuted: `rgb(${mutR}, ${mutG}, ${mutB})`,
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

  function splitTopLevelCommas(str) {
    const out = [];
    let depth = 0;
    let start = 0;
    for (let i = 0; i < str.length; i++) {
      const ch = str[i];
      if (ch === "(") depth++;
      else if (ch === ")") { if (depth > 0) depth--; }
      else if (ch === "," && depth === 0) {
        out.push(str.slice(start, i).trim());
        start = i + 1;
      }
    }
    out.push(str.slice(start).trim());
    return out;
  }

  function findTopLevelSlash(str) {
    let depth = 0;
    for (let i = 0; i < str.length; i++) {
      const ch = str[i];
      if (ch === "(") depth++;
      else if (ch === ")") { if (depth > 0) depth--; }
      else if (ch === "/" && depth === 0) return i;
    }
    return -1;
  }

  // Lift trailing `var(...)` alpha out of ANY CSS color function:
  // `rgba(255, 255, 255, var(--tw-bg-opacity, 1))` -> { core: "rgb(255, 255, 255)", alphaExpr: "var(--tw-bg-opacity, 1)" }
  // `oklch(0.98 0.002 247 / var(--tw-bg-opacity, 1))` -> { core: "oklch(0.98 0.002 247)", alphaExpr: "var(--tw-bg-opacity, 1)" }
  function extractVarAlphaFromColorFn(str) {
    if (!str.includes("var(") || !str.endsWith(")")) return null;
    const parenIdx = str.indexOf("(");
    if (parenIdx === -1) return null;
    const fnName = str.slice(0, parenIdx).trim();
    const inner = str.slice(parenIdx + 1, -1).trim();

    const slashIdx = findTopLevelSlash(inner);
    if (slashIdx !== -1) {
      const left = inner.slice(0, slashIdx).trim();
      const right = inner.slice(slashIdx + 1).trim();
      if (right.includes("var(") && !left.includes("var(")) {
        const cleanFn = fnName.replace(/^(rgb|hsl)a$/i, "$1");
        return { core: `${cleanFn}(${left})`, alphaExpr: right };
      }
    }

    const commaParts = splitTopLevelCommas(inner);
    if (commaParts.length === 4 && commaParts[3].includes("var(")) {
      const baseThree = `${commaParts[0]}, ${commaParts[1]}, ${commaParts[2]}`;
      if (!baseThree.includes("var(")) {
        const cleanFn = fnName.replace(/^(rgb|hsl)a$/i, "$1");
        return { core: `${cleanFn}(${baseThree})`, alphaExpr: commaParts[3] };
      }
    }
    return null;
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

    const lifted = extractVarAlphaFromColorFn(str);
    if (lifted) {
      const baseParsed = parseColor(lifted.core);
      const out = baseParsed ? { r: baseParsed.r, g: baseParsed.g, b: baseParsed.b, a: 1, alphaExpr: lifted.alphaExpr } : null;
      if (colorParseCache.size > 700) colorParseCache.clear();
      colorParseCache.set(str, out);
      return out;
    }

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
      const slashIdx = findTopLevelSlash(inner);
      if (slashIdx !== -1) {
        const rgbParts = inner.slice(0, slashIdx).trim().split(/[\s,]+/).filter(Boolean);
        const alphaRaw = inner.slice(slashIdx + 1).trim();
        if (rgbParts.length === 3) {
          const r = rgbParts[0].endsWith("%") ? parseFloat(rgbParts[0]) * 2.55 : parseFloat(rgbParts[0]);
          const g = rgbParts[1].endsWith("%") ? parseFloat(rgbParts[1]) * 2.55 : parseFloat(rgbParts[1]);
          const b = rgbParts[2].endsWith("%") ? parseFloat(rgbParts[2]) * 2.55 : parseFloat(rgbParts[2]);
          if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
            result = { r: clamp(Math.round(r), 0, 255), g: clamp(Math.round(g), 0, 255), b: clamp(Math.round(b), 0, 255), a: parseAlphaNum(alphaRaw), alphaExpr: null };
          }
        }
      } else {
        const parts = inner.includes(",") ? splitTopLevelCommas(inner) : inner.split(/\s+/);
        if (parts.length === 3 || parts.length === 4) {
          const p0 = parts[0].trim();
          const p1 = parts[1].trim();
          const p2 = parts[2].trim();
          const r = p0.endsWith("%") ? parseFloat(p0) * 2.55 : parseFloat(p0);
          const g = p1.endsWith("%") ? parseFloat(p1) * 2.55 : parseFloat(p1);
          const b = p2.endsWith("%") ? parseFloat(p2) * 2.55 : parseFloat(p2);
          if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
            const alphaRaw = parts[3] ? parts[3].trim() : "";
            result = { r: clamp(Math.round(r), 0, 255), g: clamp(Math.round(g), 0, 255), b: clamp(Math.round(b), 0, 255), a: parts.length === 4 ? parseAlphaNum(alphaRaw) : 1, alphaExpr: null };
          }
        }
      }
    }

    if (!result && /^hsla?\(/i.test(str) && str.endsWith(")")) {
      const inner = str.slice(str.indexOf("(") + 1, -1).trim();
      const slashIdx = findTopLevelSlash(inner);
      let hslParts, alphaRaw = "";
      if (slashIdx !== -1) {
        hslParts = inner.slice(0, slashIdx).trim().split(/[\s,]+/).filter(Boolean);
        alphaRaw = inner.slice(slashIdx + 1).trim();
      } else {
        const all = inner.includes(",") ? splitTopLevelCommas(inner) : inner.split(/\s+/);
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
          result = { r, g, b, a: alphaRaw ? parseAlphaNum(alphaRaw) : 1, alphaExpr: null };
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

    if (colorParseCache.size > 700) colorParseCache.clear();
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

    const [h, s, l, chroma] = rgbToHsl(c.r, c.g, c.b);
    const lum = relativeLuminance(c.r, c.g, c.b);

    if (role === "bg" || role === "bg-canvas") {
      // Preserve dark surfaces and saturated brand buttons (purple, blue, dark charcoal)
      if (lum < 0.20 || (lum < 0.35 && chroma <= 0.45)) {
        return preserveCascade ? formatRgb(c.r, c.g, c.b, c.a, c.alphaExpr) : null;
      }
      // Calm overly neon solid badges (e.g. #0bc15c emerald)
      if (lum < 0.42 && chroma > 0.45) {
        const [r, g, b] = hslToRgb(h, Math.min(s, 0.58), Math.min(l, 0.30));
        return formatRgb(r, g, b, c.a, c.alphaExpr);
      }

      let newH = tokens.neutralHue;
      let newS = tokens.neutralSat;
      let newL;

      // CRITICAL FIX: Use true RGB chroma (`chroma < 0.11`, i.e. < 28 RGB spread) instead of HSL `s`!
      // Prevents off-white grays (#eff1f6, #f5f4f0, #f0f5fa, #f6f5f9) from turning brown/teal/purple!
      if (chroma < 0.11) {
        if (role === "bg-canvas") {
          // Grounded page canvas (#1f2228 in smart, #0a0b0d in oled)
          newL = tokens.baseFloor;
        } else if (lum >= 0.985) {
          // Pure white foreground cards, headers, modals & buttons -> Elevated (#282c34)
          newL = tokens.elevL;
        } else if (lum >= 0.78) {
          // Monotonic curve: #eff1f6 / #f3f4f6 wrappers & recessed search inputs stay DARKER (#21252b..#262a31) than #ffffff cards (#282c34)!
          const t = (lum - 0.78) / 0.205; // 0 .. 1
          newL = tokens.wellL + t * (tokens.elevL - tokens.wellL - 0.008);
        } else {
          // Mid-light controls, chips, hover states & inactive switch tracks (#d1d5db..#e5e7eb)
          newL = tokens.elevL + 0.028 + (0.78 - lum) * 0.08;
        }
      } else {
        // Genuine colored pastel alerts (mint #edf9ed, rose #fdebf7, yellow #fff8c5) -> ultra-subtle calm 10%..18% tint!
        newH = h;
        newS = clamp(chroma * 0.45 + 0.07, 0.08, 0.20);
        newL = clamp(tokens.elevL + 0.006, 0.09, 0.23);
      }

      const [r, g, b] = hslToRgb(newH, newS, clamp(newL, 0.0, 0.30));
      return formatRgb(r, g, b, c.a, c.alphaExpr);
    }

    if (role === "fg") {
      if (lum > 0.40) {
        // Soften neon colored links/prices (magenta, neon orange, neon green) on dark cards
        if (chroma > 0.50 && l > 0.42 && l < 0.75) {
          const [r, g, b] = hslToRgb(h, Math.min(s, 0.65), clamp(l + 0.06, 0.60, 0.74));
          return formatRgb(r, g, b, c.a, c.alphaExpr);
        }
        return preserveCascade ? formatRgb(c.r, c.g, c.b, c.a, c.alphaExpr) : null;
      }
      let newH = h;
      let newS = s;
      let newL;
      // Treat neutral charcoals AND cool grays (`text-gray-700`, `text-slate-600..900` up to 40 RGB spread) as neutral ink!
      if (chroma < 0.16) {
        newH = tokens.fgHue;
        newS = tokens.fgSat;
        newL = tokens.fgTop - Math.sqrt(clamp(lum / 0.40, 0, 1)) * 0.22;
      } else {
        // Calm readable accent text (no neon eye vibration)
        newS = clamp(s * 0.72, 0.30, 0.66);
        newL = clamp((tokens.fgTop - 0.06) - lum * 0.14, 0.62, 0.78);
      }
      const [r, g, b] = hslToRgb(newH, newS, clamp(newL, 0.52, 0.94));
      return formatRgb(r, g, b, c.a, c.alphaExpr);
    }

    if (role === "border") {
      if (lum >= 0.35) {
        const newS = chroma < 0.11 ? tokens.neutralSat : Math.min(s, 0.20);
        const newH = chroma < 0.11 ? tokens.neutralHue : h;
        const newL = tokens.borderL + (1 - lum) * 0.04;
        const [r, g, b] = hslToRgb(newH, newS, clamp(newL, 0.13, 0.29));
        return formatRgb(r, g, b, c.a, c.alphaExpr);
      }
      if (lum < 0.03) {
        const [r, g, b] = hslToRgb(tokens.neutralHue, tokens.neutralSat, clamp(tokens.borderL + 0.03, 0.17, 0.28));
        return formatRgb(r, g, b, c.a, c.alphaExpr);
      }
      return preserveCascade ? formatRgb(c.r, c.g, c.b, c.a, c.alphaExpr) : null;
    }

    return null;
  }

  // ---------- True Color-Math Brand-Safe SVG XML & Inline SVG Rewriter ----------

  const SVG_ATTR_COLOR_RE = /\b(fill|stroke|stop-color)\s*=\s*(['"])([^'"]+)\2/gi;
  const SVG_CSS_COLOR_RE = /\b(fill|stroke|stop-color)\s*:\s*([^;}"']+)/gi;

  function mapSvgColorValue(rawVal, propName, isSmallControlBox, tokens) {
    if (!rawVal) return null;
    const v = rawVal.trim();
    if (!v || v === "none" || v === "currentColor" || v.startsWith("url(") || v.startsWith("var(")) return null;
    const c = parseColor(v);
    if (!c || c.a < 0.25) return null;
    const [, , , ch] = rgbToHsl(c.r, c.g, c.b);
    const lum = relativeLuminance(c.r, c.g, c.b);

    // 1. Dark & mid-dark neutral monochrome strokes/fills (#000000 .. #757575, including #0a0a0a, #0f172a, #484848, #666666)
    if (ch < 0.16 && lum < 0.26) {
      return lum < 0.13 ? tokens.fgHex : (tokens.fgMutedHex || tokens.fgHex);
    }
    // 2. Small square unchecked checkbox/radio SVG (`<= 28x28`) with white fill or light border
    if (isSmallControlBox && ch < 0.10) {
      if (propName === "fill" && lum > 0.80) return tokens.wellHex || "#23272e";
      if (propName === "stroke" && lum >= 0.35) return tokens.borderHex || "#424957";
    }
    // All saturated brand hues (#ff6000 Trendyol orange, #5d3ebc n11 purple, payment badges) stay 100% untouched!
    return null;
  }

  function isSmallCheckboxLikeSvg(svgXml) {
    const open = svgXml.match(/^<svg\b[^>]*>/i);
    if (!open) return false;
    const tag = open[0];
    let w = 0, h = 0;
    const wm = tag.match(/\bwidth\s*=\s*['"]?(\d+(?:\.\d+)?)(?:px)?['"]?/i);
    const hm = tag.match(/\bheight\s*=\s*['"]?(\d+(?:\.\d+)?)(?:px)?['"]?/i);
    if (wm && hm) {
      w = parseFloat(wm[1]);
      h = parseFloat(hm[1]);
    } else {
      const vbm = tag.match(/\bviewBox\s*=\s*['"][-\d.]+\s+[-\d.]+\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)['"]/i);
      if (vbm) { w = parseFloat(vbm[1]); h = parseFloat(vbm[2]); }
    }
    return w >= 10 && w <= 28 && h >= 10 && h <= 28 && Math.abs(w - h) <= 4 && /<(?:rect|circle)\b/i.test(svgXml);
  }

  function rewriteDarkSvgXml(rawSvg, tokensOrHex) {
    if (!rawSvg || rawSvg.length > 130_000) return null;
    const tokens = typeof tokensOrHex === "string"
      ? { fgHex: tokensOrHex, fgMutedHex: tokensOrHex, wellHex: "#23272e", borderHex: "#424957" }
      : tokensOrHex;
    const svgStart = rawSvg.search(/<svg[\s>]/i);
    if (svgStart === -1) return null;
    if (/<image[\s>]/i.test(rawSvg)) return null;

    let xml = rawSvg.slice(svgStart);
    const smallCtrl = isSmallCheckboxLikeSvg(xml);

    // Skip multi-layer payment/flag badges that carry a full 100% white card plate (unless it's a tiny <=28px checkbox SVG)
    if (!smallCtrl && /<rect[^>]+width\s*=\s*['"]100%['"][^>]+fill\s*=\s*['"](?:#fff(?:fff)?|white)['"]/i.test(xml)) {
      return null;
    }

    let changed = false;

    xml = xml.replace(SVG_ATTR_COLOR_RE, (full, attr, q, val) => {
      const mapped = mapSvgColorValue(val, attr.toLowerCase(), smallCtrl, tokens);
      if (!mapped) return full;
      changed = true;
      return `${attr}=${q}${mapped}${q}`;
    });

    xml = xml.replace(SVG_CSS_COLOR_RE, (full, prop, val) => {
      const bang = /\s*!important\s*$/i.test(val) ? " !important" : "";
      const cleanVal = bang ? val.replace(/\s*!important\s*$/i, "") : val;
      const mapped = mapSvgColorValue(cleanVal, prop.toLowerCase(), smallCtrl, tokens);
      if (!mapped) return full;
      changed = true;
      return `${prop}:${mapped}${bang}`;
    });

    // If <svg> has shapes without explicit fill/stroke (defaulting to SVG black #000!), set root fill=fgHex
    const openTagMatch = xml.match(/^<svg\b[^>]*>/i);
    if (openTagMatch && !/\bfill\s*=/i.test(openTagMatch[0])) {
      if (/<(?:path|polygon|circle|rect|g|use)\b/i.test(xml)) {
        xml = xml.replace(/^<svg\b/i, `<svg fill="${tokens.fgHex}"`);
        changed = true;
      }
    }

    if (!changed) return null;
    return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(xml)}`;
  }

  function rewriteInlineSvgDataUri(cssVal, tokens) {
    if (!cssVal || !/data:image\/svg\+xml/i.test(cssVal)) return null;
    let changed = false;
    const out = cssVal.replace(/url\(\s*(['"]?)(data:image\/svg\+xml[^'")]+)\1\s*\)/gi, (full, q, dataUri) => {
      const comma = dataUri.indexOf(",");
      if (comma === -1) return full;
      const meta = dataUri.slice(0, comma).toLowerCase();
      const body = dataUri.slice(comma + 1);
      let decoded = "";
      try {
        if (meta.includes(";base64")) {
          decoded = atob(body);
        } else {
          decoded = decodeURIComponent(body);
        }
      } catch {
        return full;
      }
      const nextUri = rewriteDarkSvgXml(decoded, tokens);
      if (!nextUri) return full;
      changed = true;
      const quote = q || '"';
      return `url(${quote}${nextUri}${quote})`;
    });
    return changed ? out : null;
  }

  function renderIconOverridesStyle(tokens) {
    if (pendingCssSvgRules.size === 0) return;
    const rules = [];
    for (const item of pendingCssSvgRules.values()) {
      const key = `${item.svgUrl}|${tokens.fgHex}`;
      const dataUri = svgDataUriCache.get(key);
      if (dataUri) {
        rules.push(`html[data-zld="smart"] ${item.sel}, html[data-zld="oled"] ${item.sel} { background-image: url("${dataUri}")${item.imp}; }`);
      }
    }
    const el = ensureTrailingRootStyle(ICON_STYLE_ID);
    if (el) {
      const txt = rules.join("\n");
      if (el.textContent !== txt) el.textContent = txt;
      syncStyleOrder();
    }
  }

  function requestSvgRewrite(svgUrl, tokens, onReady) {
    const cacheKey = `${svgUrl}|${tokens.fgHex}`;
    if (svgDataUriCache.has(cacheKey)) {
      onReady(svgDataUriCache.get(cacheKey));
      return;
    }
    if (svgPendingUrls.has(cacheKey)) return;
    svgPendingUrls.add(cacheKey);

    const handleRaw = (svgXml) => {
      svgPendingUrls.delete(cacheKey);
      const rewritten = svgXml ? rewriteDarkSvgXml(svgXml, tokens) : null;
      if (svgDataUriCache.size > 140) svgDataUriCache.clear();
      svgDataUriCache.set(cacheKey, rewritten);
      onReady(rewritten);
    };

    fetch(svgUrl, { credentials: "omit", cache: "force-cache" })
      .then((r) => (r.ok ? r.text() : Promise.reject()))
      .then(handleRaw)
      .catch(() => {
        try {
          chrome.runtime.sendMessage({ type: "FETCH_SVG", url: svgUrl }, (res) => {
            if (chrome.runtime.lastError || !res || !res.ok || !res.text) {
              handleRaw(null);
              return;
            }
            handleRaw(res.text);
          });
        } catch {
          svgPendingUrls.delete(cacheKey);
        }
      });
  }

  function rescueSingleSvgImg(img, tokens) {
    const origSrc = img.getAttribute("data-zld-orig-src") || img.getAttribute("src") || "";
    if (!origSrc || origSrc.startsWith("data:") || !/\.svg(?:$|[?#])/i.test(origSrc)) return;
    const absUrl = resolveUrlSafe(origSrc, location.href);
    if (!absUrl.startsWith("http://") && !absUrl.startsWith("https://")) return;

    requestSvgRewrite(absUrl, tokens, (dataUri) => {
      if (!smartEngineActive || !img.isConnected || !dataUri) return;
      if (!img.hasAttribute("data-zld-orig-src")) {
        img.setAttribute("data-zld-orig-src", origSrc);
      }
      if (img.getAttribute("src") !== dataUri) {
        img.setAttribute("src", dataUri);
      }
    });
  }

  function rescueSvgImgElements(root, tokens) {
    if (!root) return;
    if (root.nodeType === 1 && root.tagName === "IMG") {
      rescueSingleSvgImg(root, tokens);
      return;
    }
    if (!root.querySelectorAll) return;
    const imgs = root.querySelectorAll('img[src*=".svg" i], img[data-zld-orig-src]');
    for (let i = 0; i < imgs.length; i++) {
      rescueSingleSvgImg(imgs[i], tokens);
    }
  }

  function rescueInlineSvgElements(root, tokens) {
    if (!root) return;
    const isRootSvg = Boolean(root.tagName && root.tagName.toLowerCase() === "svg");
    if (!isRootSvg && !root.querySelectorAll) return;
    const svgs = isRootSvg ? [root] : root.querySelectorAll("svg");
    for (let i = 0; i < svgs.length; i++) {
      const svg = svgs[i];
      const wAttr = parseFloat(svg.getAttribute("width") || "0");
      const hAttr = parseFloat(svg.getAttribute("height") || "0");
      const smallCtrl = wAttr >= 10 && wAttr <= 28 && hAttr >= 10 && hAttr <= 28 && Math.abs(wAttr - hAttr) <= 4;
      const shapes = svg.querySelectorAll("[fill], [stroke], [stop-color], style");
      for (let j = 0; j < shapes.length; j++) {
        const node = shapes[j];
        if (node.tagName === "STYLE" || node.tagName === "style") {
          const origCss = node.getAttribute("data-zld-orig-css") ?? node.textContent ?? "";
          let cssChanged = false;
          const nextCss = origCss.replace(SVG_CSS_COLOR_RE, (full, prop, val) => {
            const bang = /\s*!important\s*$/i.test(val) ? " !important" : "";
            const cleanVal = bang ? val.replace(/\s*!important\s*$/i, "") : val;
            const mapped = mapSvgColorValue(cleanVal, prop.toLowerCase(), smallCtrl, tokens);
            if (!mapped) return full;
            cssChanged = true;
            return `${prop}:${mapped}${bang}`;
          });
          if (cssChanged && node.textContent !== nextCss) {
            if (!node.hasAttribute("data-zld-orig-css")) node.setAttribute("data-zld-orig-css", origCss);
            node.textContent = nextCss;
          }
          continue;
        }
        for (const attr of ["fill", "stroke", "stop-color"]) {
          const origKey = `data-zld-orig-${attr}`;
          const raw = node.getAttribute(origKey) ?? node.getAttribute(attr);
          if (!raw) continue;
          const mapped = mapSvgColorValue(raw, attr, smallCtrl, tokens);
          if (mapped && node.getAttribute(attr) !== mapped) {
            if (!node.hasAttribute(origKey)) node.setAttribute(origKey, raw);
            node.setAttribute(attr, mapped);
          }
        }
      }
    }
  }

  // ---------- CSS Variables & Stylesheet Rewriter ----------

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

  const DARK_THEME_SEL_RE = /(?:^|[\s>+~,(])(?:\.dark|\.theme-dark|\.dark-theme|\.night-mode)(?![-\w])|\[data-(?:[a-z0-9]+-)?(?:theme|color-scheme|color-mode|mode)=["']?dark["']?\]/i;
  const ROOT_LIKE_SEL_RE = /(?:^|,\s*)(?::root|html|body|:host|\*|#app|#__next|#root|\[data-(?:[a-z0-9]+-)?(?:theme|color-scheme|color-mode)=["']?light["']?\]|\.(?:light|theme-light|light-theme)(?![-\w]))(?=$|[\s>+~,:.[])/i;
  const CANVAS_SEL_RE = /^\s*(?::root|html|body)(?:\.[a-z0-9_-]+|\[[^\]]+\])*\s*(?:,\s*(?::root|html|body)(?:\.[a-z0-9_-]+|\[[^\]]+\])*\s*)*$/i;

  function isDarkScopedSelector(sel) {
    return Boolean(sel && DARK_THEME_SEL_RE.test(sel));
  }

  function isRootLikeSelector(sel) {
    return Boolean(sel && ROOT_LIKE_SEL_RE.test(sel));
  }

  function isCanvasSelector(sel) {
    return Boolean(sel && CANVAS_SEL_RE.test(sel));
  }

  const VAR_REF_EXTRACT_RE = /var\(\s*(--[a-zA-Z0-9_-]+)/g;

  function recordVarRole(usageMap, varName, role) {
    if (!varName || /^--tw-(?:bg|text|border|ring|shadow|divide)-opacity$/i.test(varName)) return;
    const prev = usageMap.get(varName);
    if (!prev) {
      usageMap.set(varName, role);
    } else if (prev !== role && prev !== "conflict") {
      // Compatible bg roles (`bg` + `bg-canvas`) stay `"bg"`, otherwise mark `"conflict"` (e.g. `--white` used in both bg and fg!)
      if ((prev === "bg" || prev === "bg-canvas") && (role === "bg" || role === "bg-canvas")) {
        usageMap.set(varName, "bg");
      } else {
        usageMap.set(varName, "conflict");
      }
    }
  }

  function scanValForVarRoles(rawVal, role, usageMap) {
    if (!rawVal || !rawVal.includes("var(--")) return;
    VAR_REF_EXTRACT_RE.lastIndex = 0;
    let m;
    while ((m = VAR_REF_EXTRACT_RE.exec(rawVal)) !== null) {
      recordVarRole(usageMap, m[1], role);
    }
  }

  function styleHasMask(style) {
    if (!style) return false;
    const m1 = style.getPropertyValue("-webkit-mask-image") || style.getPropertyValue("mask-image");
    if (m1 && m1.trim() !== "none") return true;
    const m2 = style.getPropertyValue("-webkit-mask") || style.getPropertyValue("mask");
    return Boolean(m2 && m2.trim() !== "none");
  }

  function collectVarsFromRules(ruleList, rootVars, scopedVars, sheetHref, usageMap = null) {
    if (!ruleList) return;
    for (let i = 0; i < ruleList.length; i++) {
      const rule = ruleList[i];
      if (rule.type === 1) {
        const sel = rule.selectorText || "";
        if (isDarkScopedSelector(sel)) continue;
        const targetMap = isRootLikeSelector(sel) ? rootVars : scopedVars;
        const style = rule.style;
        if (style) {
          const masked = usageMap ? styleHasMask(style) : false;
          for (let j = 0; j < style.length; j++) {
            const prop = style[j];
            if (prop.startsWith("--") && !prop.startsWith("--zld-")) {
              const val = style.getPropertyValue(prop).trim();
              if (val && (targetMap === rootVars || !targetMap.has(prop))) {
                targetMap.set(prop, val);
              }
            } else if (usageMap) {
              const v = style.getPropertyValue(prop);
              if (v && v.includes("var(--")) {
                if (prop === "background-color" || prop === "background-image") {
                  scanValForVarRoles(v, masked ? "fg" : "bg", usageMap);
                } else if (prop === "color" || prop === "fill" || prop === "stroke" || prop === "-webkit-text-fill-color") {
                  scanValForVarRoles(v, "fg", usageMap);
                } else if (BORDER_COLOR_LONGHANDS.has(prop)) {
                  scanValForVarRoles(v, "border", usageMap);
                }
              }
            }
          }
          if (usageMap) {
            const bgSh = style.getPropertyValue("background");
            if (bgSh && bgSh.includes("var(--")) scanValForVarRoles(bgSh, masked ? "fg" : "bg", usageMap);
            const bdSh = style.getPropertyValue("border") || style.getPropertyValue("border-color");
            if (bdSh && bdSh.includes("var(--")) scanValForVarRoles(bdSh, "border", usageMap);
          }
        }
        if (rule.cssRules && rule.cssRules.length > 0) {
          collectVarsFromRules(rule.cssRules, rootVars, scopedVars, sheetHref, usageMap);
        }
      } else if (rule.type === 3) {
        const impUrl = resolveUrlSafe(rule.href || rule.styleSheet?.href, sheetHref);
        try {
          if (rule.styleSheet && rule.styleSheet.cssRules) {
            collectVarsFromRules(rule.styleSheet.cssRules, rootVars, scopedVars, impUrl || sheetHref, usageMap);
            continue;
          }
        } catch {
          // Cross-origin @import
        }
        if (impUrl) {
          const cached = remoteSheetData.get(impUrl);
          if (cached) {
            for (const [k, v] of cached.scopedVars) if (!scopedVars.has(k)) scopedVars.set(k, v);
            for (const [k, v] of cached.rootVars) rootVars.set(k, v);
            if (usageMap && cached.varUsage) {
              for (const [k, role] of cached.varUsage) recordVarRole(usageMap, k, role);
            }
          } else {
            requestRemoteCss(impUrl);
          }
        }
      } else if (rule.cssRules) {
        if (rule.type === 4) {
          const cond = rule.conditionText || rule.media?.mediaText || "";
          if (/\bprint\b/i.test(cond) || /prefers-color-scheme\s*:\s*dark/i.test(cond)) continue;
        }
        collectVarsFromRules(rule.cssRules, rootVars, scopedVars, sheetHref, usageMap);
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

  function collectInlineScopedVars(scopedVars) {
    if (!document.body) return;
    const nodes = document.body.querySelectorAll('[style*="--"]');
    const limit = Math.min(nodes.length, 160);
    for (let i = 0; i < limit; i++) {
      const st = nodes[i].style;
      for (let j = 0; j < st.length; j++) {
        const prop = st[j];
        if (prop.startsWith("--") && !prop.startsWith("--zld-") && !scopedVars.has(prop)) {
          const val = st.getPropertyValue(prop).trim();
          if (val) scopedVars.set(prop, val);
        }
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

  function resolveUrlSafe(rel, base) {
    if (!rel) return "";
    try {
      return new URL(rel, base || location.href).href;
    } catch {
      return rel;
    }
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
      } else if (!hasInsetOrSpread && lum >= 0.65 && c.a >= 0.12) {
        changed = true;
        return `rgba(0, 0, 0, ${Number(Math.min(c.a * 1.3, 0.30).toFixed(2))})`;
      }
      return tok;
    });
    return changed ? replaced : null;
  }

  // Detect CSS `background-image: url("...svg")` or small PNG sprite icon rules (`🔍`, `📍`, `🛒`, `♡`, `.i-user`, `.account-icon`)
  const CSS_URL_EXTRACT_RE = /url\(\s*(['"]?)([^'")]+)\1\s*\)/i;
  const PURE_ICON_PSEUDO_SEL_RE = /(?::before|:after|(?:^|[\s>+~])i(?:\.[a-z0-9_-]+)?|\.(?:i|ico|icon)[-_][a-z0-9_-]+|\.[a-z0-9_-]*[-_](?:ico|icon|sprite)|\[class\*=["']?(?:ico|sprite)[^"']*["']?\])\s*$/i;

  function maybeHandleBackgroundIconUrl(rawBgImg, style, selectorText, imp, tokens, sheetHref, outDecls) {
    if (!rawBgImg || !selectorText) return;
    // 1. Inline data:image/svg+xml background icon
    if (/data:image\/svg\+xml/i.test(rawBgImg)) {
      const rewrittenData = rewriteInlineSvgDataUri(rawBgImg, tokens);
      if (rewrittenData) {
        outDecls.push(`background-image: ${rewrittenData}${imp}`);
      }
      return;
    }

    const m = rawBgImg.match(CSS_URL_EXTRACT_RE);
    if (!m) return;
    const rawUrl = m[2].trim();
    if (!rawUrl || rawUrl.startsWith("data:") || rawUrl.startsWith("blob:")) return;
    const absUrl = resolveUrlSafe(rawUrl, sheetHref);

    // 2. External `.svg` background icon (e.g. search.svg, location.svg, basket.svg, heart.svg)
    if (/\.svg(?:$|[?#])/i.test(absUrl) && (absUrl.startsWith("http://") || absUrl.startsWith("https://"))) {
      const bgCol = style.getPropertyValue("background-color").trim();
      const parsedBg = bgCol ? parseColor(bgCol) : null;
      // Skip if sitting on an intentionally dark/brand button surface
      if (parsedBg && parsedBg.a >= 0.5 && relativeLuminance(parsedBg.r, parsedBg.g, parsedBg.b) < 0.30) {
        return;
      }
      const cacheKey = `${absUrl}|${tokens.fgHex}`;
      if (svgDataUriCache.has(cacheKey)) {
        const uri = svgDataUriCache.get(cacheKey);
        if (uri) outDecls.push(`background-image: url("${uri}")${imp}`);
      } else if (pendingCssSvgRules.size < 160) {
        pendingCssSvgRules.set(`${selectorText}\x1f${absUrl}`, { sel: selectorText, svgUrl: absUrl, imp });
        requestSvgRewrite(absUrl, tokens, (uri) => {
          if (uri && smartEngineActive) {
            renderIconOverridesStyle(computePaletteTokens(currentEffective));
          }
        });
      }
      return;
    }

    // 3. Small raster PNG/WebP sprite icon on pure icon pseudo-element / <i> tag (`<= 42x42`, transparent bg)
    if (/\.(?:png|webp|gif)(?:$|[?#])/i.test(absUrl) && PURE_ICON_PSEUDO_SEL_RE.test(selectorText)) {
      const w = parseFloat(style.getPropertyValue("width"));
      const h = parseFloat(style.getPropertyValue("height"));
      const bgCol = style.getPropertyValue("background-color").trim();
      const sizeOk = (Number.isNaN(w) && Number.isNaN(h)) || (w >= 10 && w <= 42 && h >= 10 && h <= 42);
      if (sizeOk && (!bgCol || isTransparentKeyword(bgCol))) {
        outDecls.push(`filter: invert(0.83) hue-rotate(180deg)${imp}`);
      }
    }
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

  // Precision switch-knob rule: ONLY actual switch/toggle/slider thumbs (never `+` square buttons!)
  const SWITCH_KNOB_SEL_RE = /(?:switch|toggle|slider)[-\w]*(?:::?before|::?after|\s+\.[-\w]*(?:knob|thumb|dot|circle|handle))|\.[-\w]*(?:switch|toggle)[-\w]*(?:knob|thumb|handle)\b/i;

  function resolveVarRole(prop) {
    const inferred = latestVarRoles.get(prop);
    if (inferred === "conflict") return null;
    if (inferred) return inferred;
    return classifySemanticVar(prop);
  }

  function rewriteStyleDeclaration(style, selectorText, varMap, tokens, sheetHref) {
    const outDecls = [];
    const isRoot = isRootLikeSelector(selectorText);
    const isHtmlOrRoot = /^\s*(?::root|html)\s*$/i.test(selectorText || "");
    // CSS mask icons (`-webkit-mask-image` / `mask-image`) use `background-color` as FOREGROUND ink!
    const hasMaskIcon = styleHasMask(style);
    const bgRole = hasMaskIcon ? "fg" : (isCanvasSelector(selectorText) ? "bg-canvas" : "bg");

    const isSwitchKnobRule = Boolean(
      selectorText &&
      SWITCH_KNOB_SEL_RE.test(selectorText) &&
      (() => {
        const w = parseFloat(style.getPropertyValue("width"));
        const h = parseFloat(style.getPropertyValue("height"));
        const rad = style.getPropertyValue("border-radius") || style.getPropertyValue("border-top-left-radius");
        return w > 0 && w <= 28 && h > 0 && h <= 28 && (rad.includes("50%") || parseFloat(rad) >= w * 0.4);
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
          const semRole = resolveVarRole(prop);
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
        const resolvedImg = rawVal.includes("var(") ? resolveCssVars(rawVal, varMap, localVars) : rawVal;
        if (/gradient\(/i.test(resolvedImg)) {
          const next = transformGradientOrMulti(resolvedImg, bgRole, varMap, localVars, tokens, sheetHref);
          if (next) outDecls.push(`background-image: ${next}${imp}`);
        } else if (/url\(/i.test(resolvedImg)) {
          maybeHandleBackgroundIconUrl(resolvedImg, style, selectorText, imp, tokens, sheetHref, outDecls);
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

    // Chromium CSSOM Pending-Substitution Recovery (`background: var(...)`, `border: ... var(...)`)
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
            if (!seenBgImage) {
              maybeHandleBackgroundIconUrl(resolvedBg, style, selectorText, bgImp, tokens, sheetHref, outDecls);
            }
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

  function rewriteRuleList(ruleList, varMap, tokens, osPrefersDark, sheetHref, out) {
    if (!ruleList) return;
    for (let i = 0; i < ruleList.length; i++) {
      const rule = ruleList[i];
      if (rule.type === 1) {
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
      } else if (rule.type === 3) {
        const mediaText = rule.media && rule.media.mediaText ? rule.media.mediaText.trim() : "";
        if (/\bprint\b/i.test(mediaText)) continue;
        const impUrl = resolveUrlSafe(rule.href || rule.styleSheet?.href, sheetHref);
        try {
          if (rule.styleSheet && rule.styleSheet.cssRules) {
            const inner = [];
            rewriteRuleList(rule.styleSheet.cssRules, varMap, tokens, osPrefersDark, impUrl || sheetHref, inner);
            if (inner.length > 0) {
              out.push(mediaText ? `@media ${mediaText} {\n${inner.join("\n")}\n}` : inner.join("\n"));
            }
            continue;
          }
        } catch {
          // Cross-origin @import
        }
        if (impUrl) {
          const cached = compileRemoteSheetIfNeeded(impUrl, varMap, tokens, osPrefersDark);
          if (cached && cached.css) {
            out.push(mediaText ? `@media ${mediaText} {\n${cached.css}\n}` : cached.css);
          } else if (!cached) {
            requestRemoteCss(impUrl);
          }
        }
      } else if (rule.type === 4) {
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
      } else if (rule.type === 12) {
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
      } else if (rule.style && rule.style.length > 0) {
        const decls = rewriteStyleDeclaration(rule.style, "", varMap, tokens, sheetHref);
        if (decls.length > 0) {
          out.push(`${decls.join("; ")};`);
        }
      }
    }
  }

  // ---------- Zero-Retained-CSSOM Remote Stylesheet Pipeline ----------

  const CSS_IMPORT_RE = /@import\s+(?:url\(\s*(['"]?)([^'")]+)\1\s*\)|(['"])([^'"]+)\3)\s*([^;]*);/gi;

  function ingestRemoteCssText(href, rawCss) {
    const deps = [];
    const strippedCss = rawCss
      .replace(/@charset\s+[^;]+;/gi, "")
      .replace(CSS_IMPORT_RE, (_m, _q1, u1, _q2, u2, mediaPart) => {
        if (mediaPart && /\bprint\b/i.test(mediaPart)) return "";
        const impUrl = resolveUrlSafe((u1 || u2 || "").trim(), href);
        if (impUrl && (impUrl.startsWith("http://") || impUrl.startsWith("https://"))) {
          deps.push(impUrl);
          requestRemoteCss(impUrl);
        }
        return "";
      });

    const rootVars = new Map();
    const scopedVars = new Map();
    const varUsage = new Map();
    try {
      const tempSheet = new CSSStyleSheet();
      tempSheet.replaceSync(strippedCss);
      collectVarsFromRules(tempSheet.cssRules, rootVars, scopedVars, href, varUsage);
      // tempSheet is NOT stored -> Blink frees C++ StyleSheetContents immediately!
    } catch {
      // Ignore unparseable CSS
    }

    if (remoteSheetData.size >= 30) {
      const oldest = remoteSheetData.keys().next().value;
      remoteSheetData.delete(oldest);
    }
    remoteSheetData.set(href, { rootVars, scopedVars, varUsage, deps, varSig: "", css: "" });
    remoteRawTemp.set(href, strippedCss);
  }

  function compileRemoteSheetIfNeeded(href, mergedVars, tokens, osPrefersDark, varSig) {
    const meta = remoteSheetData.get(href);
    if (!meta) return null;
    if (meta.varSig === varSig) return meta;

    const stripped = remoteRawTemp.get(href);
    if (!stripped) {
      // Slider changed after temp text was evicted — re-pull from Service Worker 8MB LRU cache in ~1ms
      remoteCssPending.delete(href);
      requestRemoteCss(href, true);
      return meta;
    }

    try {
      const tempSheet = new CSSStyleSheet();
      tempSheet.replaceSync(stripped);
      const out = [];
      rewriteRuleList(tempSheet.cssRules, mergedVars, tokens, osPrefersDark, href, out);
      meta.css = out.join("\n");
      meta.varSig = varSig;
    } catch {
      meta.css = "";
      meta.varSig = varSig;
    }
    // Free raw multi-MB CSS string from tab heap right after compiling!
    remoteRawTemp.delete(href);
    return meta;
  }

  function requestRemoteCss(href, forceRecompile = false) {
    if (!href || (!href.startsWith("http://") && !href.startsWith("https://"))) return;
    if (!forceRecompile && remoteSheetData.has(href)) return;
    if (remoteCssPending.has(href)) return;
    remoteCssPending.add(href);

    const onLoaded = (cssText) => {
      remoteCssPending.delete(href);
      if (!cssText) return;
      ingestRemoteCssText(href, cssText);
      if (smartEngineActive) {
        resetViewportFallbacks();
        scheduleSmartRebuild(20);
      }
    };

    fetch(href, { credentials: "omit", cache: "force-cache" })
      .then((r) => (r.ok ? r.text() : Promise.reject()))
      .then(onLoaded)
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

  function collectCandidateItems(rootDoc, outItems, visitedRemote) {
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
            outItems.push({ kind: "local", sheet });
          }
        } catch {
          if (sheet.href) {
            appendRemoteUrlsInOrder(sheet.href, outItems, visitedRemote);
          }
        }
      }
    }
    if (rootDoc.adoptedStyleSheets && rootDoc.adoptedStyleSheets.length > 0) {
      for (const s of rootDoc.adoptedStyleSheets) {
        try {
          if (s && !s.disabled && !s.__zldInternal && s.cssRules) {
            outItems.push({ kind: "local", sheet: s });
          }
        } catch {
          // Ignore inaccessible adopted sheet
        }
      }
    }
  }

  function appendRemoteUrlsInOrder(href, outItems, visited) {
    if (!href || visited.has(href)) return;
    visited.add(href);
    const meta = remoteSheetData.get(href);
    if (!meta) {
      requestRemoteCss(href);
      return;
    }
    for (let i = 0; i < meta.deps.length; i++) {
      appendRemoteUrlsInOrder(meta.deps[i], outItems, visited);
    }
    outItems.push({ kind: "remote", href, meta });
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
    const ids = [SMART_STYLE_ID, ICON_STYLE_ID, GUARD_STYLE_ID];
    for (let i = 0; i < ids.length; i++) {
      const el = document.getElementById(ids[i]);
      if (el && root.lastElementChild !== el) {
        root.appendChild(el);
      }
    }
  }

  function rebuildSmartCss() {
    if (!smartEngineActive || !document.documentElement) return;

    const tokens = computePaletteTokens(currentEffective);
    const items = [];
    collectCandidateItems(document, items, new Set());
    lastKnownSheetCount = document.styleSheets ? document.styleSheets.length : 0;
    const osPrefersDark = Boolean(window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches);

    const rootVars = new Map();
    const scopedVars = new Map();
    const usageRoles = new Map();
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (it.kind === "local") {
        collectVarsFromRules(it.sheet.cssRules, rootVars, scopedVars, it.sheet.href || location.href, usageRoles);
      } else {
        for (const [k, v] of it.meta.scopedVars) if (!scopedVars.has(k)) scopedVars.set(k, v);
        for (const [k, v] of it.meta.rootVars) rootVars.set(k, v);
        if (it.meta.varUsage) {
          for (const [k, role] of it.meta.varUsage) recordVarRole(usageRoles, k, role);
        }
      }
    }
    latestVarRoles = usageRoles;
    collectInlineRootVars(document.documentElement, rootVars);
    if (document.body) {
      collectInlineRootVars(document.body, rootVars);
      collectInlineScopedVars(scopedVars);
    }

    const mergedVars = new Map(scopedVars);
    for (const [k, v] of rootVars) mergedVars.set(k, v);
    latestVarMap = mergedVars;

    const varSig = computeVarSignature(tokens, osPrefersDark, mergedVars);

    const chunks = [];
    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (it.kind === "local") {
        const s = it.sheet;
        const ruleLen = s.cssRules.length;
        if (ruleLen === 0) continue;

        const cached = sheetRewriteCache.get(s);
        if (cached && cached.ruleLen === ruleLen && cached.varSig === varSig) {
          if (cached.css) chunks.push(cached.css);
          continue;
        }
        const out = [];
        rewriteRuleList(s.cssRules, mergedVars, tokens, osPrefersDark, s.href || location.href, out);
        const css = out.join("\n");
        sheetRewriteCache.set(s, { ruleLen, varSig, css });
        if (css) chunks.push(css);
      } else {
        const compiled = compileRemoteSheetIfNeeded(it.href, mergedVars, tokens, osPrefersDark, varSig);
        if (compiled && compiled.css) chunks.push(compiled.css);
      }
    }

    const styleEl = ensureTrailingRootStyle(SMART_STYLE_ID);
    if (styleEl) {
      const nextText = chunks.join("\n");
      if (styleEl.textContent !== nextText) {
        styleEl.textContent = nextText;
      }
    }

    if (pendingCssSvgRules.size > 0) {
      renderIconOverridesStyle(tokens);
    }
    if (guardEntries.size > 0 && lastGuardPaletteKey !== tokens.cacheKey) {
      renderGuardStyle(tokens);
    }
    syncStyleOrder();

    if (trackedShadowRefs.length > 0) {
      const alive = [];
      for (let i = 0; i < trackedShadowRefs.length; i++) {
        const sr = trackedShadowRefs[i].deref();
        if (sr && sr.host && sr.host.isConnected) {
          alive.push(trackedShadowRefs[i]);
          rebuildShadowRootCss(sr, tokens, osPrefersDark);
        }
      }
      trackedShadowRefs = alive;
    }

    if (document.body) {
      scanInlineAndSvgAssets(document.body, tokens);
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
        // Cross-origin sheet
      }
    }
    return false;
  }

  // ---------- Shadow DOM Support (WeakRef-Safe, 0 Detached DOM Retention) ----------

  function rebuildShadowRootCss(shadowRoot, tokens, osPrefersDark) {
    const items = [];
    collectCandidateItems(shadowRoot, items, new Set());
    const sRootVars = new Map(latestVarMap);
    const sScopedVars = new Map();
    const sUsageRoles = new Map(latestVarRoles);
    for (const it of items) {
      if (it.kind === "local") {
        collectVarsFromRules(it.sheet.cssRules, sRootVars, sScopedVars, it.sheet.href || location.href, sUsageRoles);
      }
    }
    const merged = new Map(sScopedVars);
    for (const [k, v] of sRootVars) merged.set(k, v);

    const out = [
      `:host { color-scheme: dark; color: ${tokens.fgPrimary}; }`,
      `:where(svg:not([fill])) { fill: currentColor; }`,
      `img[data-zld-icoinv="1"] { filter: invert(0.83) hue-rotate(180deg) !important; }`
    ];
    const prevRoles = latestVarRoles;
    latestVarRoles = sUsageRoles;
    try {
      for (const it of items) {
        if (it.kind === "local" && it.sheet.cssRules.length > 0) {
          rewriteRuleList(it.sheet.cssRules, merged, tokens, osPrefersDark, it.sheet.href || location.href, out);
        }
      }
    } finally {
      latestVarRoles = prevRoles;
    }

    let styleEl = shadowRoot.querySelector("style[data-zld-shadow]");
    if (!styleEl) {
      styleEl = document.createElement("style");
      styleEl.setAttribute("data-zld-shadow", "1");
      shadowRoot.appendChild(styleEl);
    }
    const css = out.join("\n");
    if (styleEl.textContent !== css) styleEl.textContent = css;
    syncShadowGuardStyle(shadowRoot, tokens);
    scanInlineAndSvgAssets(shadowRoot, tokens);
  }

  function registerShadowRoot(shadowRoot) {
    if (!shadowRoot || observedShadows.has(shadowRoot)) return;
    observedShadows.add(shadowRoot);
    trackedShadowRefs.push(new WeakRef(shadowRoot));
    if (smartEngineActive) {
      const tokens = computePaletteTokens(currentEffective);
      const osPrefersDark = Boolean(window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches);
      rebuildShadowRootCss(shadowRoot, tokens, osPrefersDark);
    }
  }

  // ---------- Surgical Inline-Only Guard (0 Full-DOM getComputedStyle Walk!) ----------

  const INLINE_COLOR_HINT_RE = /color|background|border|shadow|fill|stroke/i;

  function getOrCreateGuardId(rawBg, rawBgRole, rawBgImg, rawFg, rawBd, isPseudo = false) {
    const sig = `${rawBg || ""}\x1f${rawBgRole || "bg"}\x1f${rawBgImg || ""}\x1f${rawFg || ""}\x1f${rawBd || ""}\x1f${isPseudo ? 1 : 0}`;
    let entry = guardEntries.get(sig);
    if (!entry) {
      if (guardEntries.size > 300) return "";
      guardSeq += 1;
      entry = { id: `g${guardSeq}`, rawBg, rawBgRole: rawBgRole || "bg", rawBgImg, rawFg, rawBd, isPseudo };
      guardEntries.set(sig, entry);
      if (smartEngineActive) {
        renderGuardStyle(computePaletteTokens(currentEffective));
      }
    }
    return entry.id;
  }

  function buildGuardRules(tokens) {
    const lightRules = [];
    const shadowRules = [];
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
        const dStr = decls.join("; ");
        if (entry.isPseudo) {
          lightRules.push(`html[data-zld="smart"] [data-zld-fbb="${entry.id}"]::before, html[data-zld="oled"] [data-zld-fbb="${entry.id}"]::before, html[data-zld="smart"] [data-zld-fba="${entry.id}"]::after, html[data-zld="oled"] [data-zld-fba="${entry.id}"]::after { ${dStr}; }`);
          shadowRules.push(`[data-zld-fbb="${entry.id}"]::before, [data-zld-fba="${entry.id}"]::after { ${dStr}; }`);
        } else {
          lightRules.push(`html[data-zld="smart"] :is([data-zld-inl="${entry.id}"], [data-zld-fb="${entry.id}"]), html[data-zld="oled"] :is([data-zld-inl="${entry.id}"], [data-zld-fb="${entry.id}"]) { ${dStr}; }`);
          shadowRules.push(`:is([data-zld-inl="${entry.id}"], [data-zld-fb="${entry.id}"]) { ${dStr}; }`);
        }
      }
    }
    return { lightText: lightRules.join("\n"), shadowText: shadowRules.join("\n") };
  }

  function syncShadowGuardStyle(shadowRoot, tokens, prebuiltShadowText) {
    if (!shadowRoot || guardEntries.size === 0) return;
    const text = prebuiltShadowText !== undefined ? prebuiltShadowText : buildGuardRules(tokens).shadowText;
    if (!text) return;
    let gEl = shadowRoot.querySelector("style[data-zld-shadow-guard]");
    if (!gEl) {
      gEl = document.createElement("style");
      gEl.setAttribute("data-zld-shadow-guard", "1");
      shadowRoot.appendChild(gEl);
    }
    if (gEl.textContent !== text) gEl.textContent = text;
  }

  function renderGuardStyle(tokens) {
    lastGuardPaletteKey = tokens.cacheKey;
    if (guardEntries.size === 0) return;

    const { lightText, shadowText } = buildGuardRules(tokens);
    const guardEl = ensureTrailingRootStyle(GUARD_STYLE_ID);
    if (guardEl) {
      if (guardEl.textContent !== lightText) guardEl.textContent = lightText;
      syncStyleOrder();
    }
    if (trackedShadowRefs.length > 0 && shadowText) {
      for (let i = 0; i < trackedShadowRefs.length; i++) {
        const sr = trackedShadowRefs[i].deref();
        if (sr && sr.host && sr.host.isConnected) {
          syncShadowGuardStyle(sr, tokens, shadowText);
        }
      }
    }
  }

  function inspectSingleInlineElement(el, tokens) {
    if (!el || el.nodeType !== 1 || el instanceof SVGElement) return;
    let rawBg = "";
    let rawBgImg = "";
    let rawFg = "";
    let rawBd = "";
    const isCanvasEl = el === document.documentElement || el === document.body;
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
      if (gid && el.getAttribute("data-zld-inl") !== gid) {
        el.setAttribute("data-zld-inl", gid);
      }
    } else if (el.hasAttribute("data-zld-inl")) {
      el.removeAttribute("data-zld-inl");
    }
  }

  function hasDirectText(el) {
    for (let n = el.firstChild; n; n = n.nextSibling) {
      if (n.nodeType === 3 && n.nodeValue && n.nodeValue.trim().length > 0) return true;
    }
    return false;
  }

  // Pixel-Selective Transparent-Cutout Raster Wordmark & Icon Rescue
  // Rewrites ONLY dark monochrome pixels (`#000` `"trendyol"`, dark icons) -> `fgPrimary` while keeping brand pixels (`#ff6000` `"plus"`, purple, etc.) 100% untouched & never touching product photos!
  function rewriteCutoutDrawableToDataUrl(drawable, natW, natH, tokens) {
    const w = clamp(Math.round(natW || 32), 10, 320);
    const h = clamp(Math.round(natH || 32), 10, 96);
    if (!cutoutProbeCanvas) {
      cutoutProbeCanvas = document.createElement("canvas");
      cutoutProbeCtx = cutoutProbeCanvas.getContext("2d", { willReadFrequently: true });
    }
    cutoutProbeCanvas.width = w;
    cutoutProbeCanvas.height = h;
    cutoutProbeCtx.clearRect(0, 0, w, h);
    cutoutProbeCtx.drawImage(drawable, 0, 0, w, h);
    const imgData = cutoutProbeCtx.getImageData(0, 0, w, h);
    const d = imgData.data;
    const totalPx = w * h;
    let transparentPx = 0;
    let opaquePx = 0;
    let darkMonoPx = 0;
    let lightMonoPx = 0;

    for (let p = 0; p < d.length; p += 4) {
      const a = d[p + 3];
      if (a < 40) {
        transparentPx++;
      } else {
        opaquePx++;
        const [, , , ch] = rgbToHsl(d[p], d[p + 1], d[p + 2]);
        const lum = relativeLuminance(d[p], d[p + 1], d[p + 2]);
        if (a >= 75 && ch < 0.16 && lum < 0.24) {
          darkMonoPx++;
        } else if (a >= 140 && ch < 0.14 && lum > 0.55) {
          lightMonoPx++;
        }
      }
    }

    // Must be a true transparent-cutout graphic (>= 16% transparent background), have dark ink, and NOT be an App Store / QR badge that already carries white text
    if (transparentPx / totalPx < 0.16 || opaquePx < 8 || darkMonoPx < 8 || lightMonoPx / opaquePx >= 0.12) {
      return null;
    }

    const fgR = tokens.fgR ?? 197;
    const fgG = tokens.fgG ?? 202;
    const fgB = tokens.fgB ?? 211;
    for (let p = 0; p < d.length; p += 4) {
      if (d[p + 3] < 10) continue;
      const [, , , ch] = rgbToHsl(d[p], d[p + 1], d[p + 2]);
      if (ch >= 0.16) continue; // Keep brand colors (Trendyol orange "plus", n11 purple, etc.) 100% original!
      const lum = relativeLuminance(d[p], d[p + 1], d[p + 2]);
      if (lum < 0.26) {
        const t = lum / 0.26;
        d[p]     = Math.round(fgR * (1 - t * 0.22));
        d[p + 1] = Math.round(fgG * (1 - t * 0.22));
        d[p + 2] = Math.round(fgB * (1 - t * 0.22));
      }
    }
    cutoutProbeCtx.putImageData(imgData, 0, 0);
    return cutoutProbeCanvas.toDataURL("image/png");
  }

  function requestCrossOriginCutoutRewrite(absUrl, tokens, onDone) {
    const cacheKey = `${absUrl}|${tokens.fgHex}`;
    if (rasterRewriteCache.has(cacheKey)) {
      const hit = rasterRewriteCache.get(cacheKey);
      onDone(hit === "skip" ? null : hit);
      return;
    }
    if (rasterPendingCbs.has(cacheKey)) {
      rasterPendingCbs.get(cacheKey).push(onDone);
      return;
    }
    rasterPendingCbs.set(cacheKey, [onDone]);

    const finish = (uri) => {
      if (rasterRewriteCache.size > 90) rasterRewriteCache.clear();
      rasterRewriteCache.set(cacheKey, uri || "skip");
      const cbs = rasterPendingCbs.get(cacheKey) || [];
      rasterPendingCbs.delete(cacheKey);
      for (let i = 0; i < cbs.length; i++) cbs[i](uri);
    };

    try {
      chrome.runtime.sendMessage({ type: "FETCH_IMG", url: absUrl }, (res) => {
        if (chrome.runtime.lastError || !res || !res.ok || !res.dataUri) {
          finish(null);
          return;
        }
        if (res.dataUri.startsWith("data:image/svg+xml")) {
          try {
            const comma = res.dataUri.indexOf(",");
            const xml = comma !== -1 ? atob(res.dataUri.slice(comma + 1)) : "";
            finish(rewriteDarkSvgXml(xml, tokens));
          } catch {
            finish(null);
          }
          return;
        }
        const loader = new Image();
        loader.onload = () => {
          try {
            finish(rewriteCutoutDrawableToDataUrl(loader, loader.naturalWidth, loader.naturalHeight, tokens));
          } catch {
            finish(null);
          }
        };
        loader.onerror = () => finish(null);
        loader.src = res.dataUri;
      });
    } catch {
      finish(null);
    }
  }

  function rescueTransparentCutoutRasterImg(img, tokens) {
    if (!img) return;
    const origSrc = img.getAttribute("data-zld-orig-src") || img.getAttribute("src") || "";
    if (!origSrc || /\.svg(?:$|[?#])/i.test(origSrc) || /^data:image\/svg/i.test(origSrc)) return;
    if (img.getAttribute("data-zld-icoinv-key") === tokens.fgHex) return;

    const applyUri = (outUri) => {
      if (!smartEngineActive || !img.isConnected) return;
      img.setAttribute("data-zld-icoinv-key", tokens.fgHex);
      if (!outUri) return;
      if (!img.hasAttribute("data-zld-orig-src")) {
        img.setAttribute("data-zld-orig-src", origSrc);
      }
      img.setAttribute("data-zld-icoinv", "2");
      if (img.getAttribute("src") !== outUri) {
        img.setAttribute("src", outUri);
      }
    };

    const tryProbe = () => {
      if (!smartEngineActive || !img.isConnected || !img.complete || img.naturalWidth <= 0) return;
      const rect = img.getBoundingClientRect();
      const isIconBox = rect.width >= 10 && rect.width <= 46 && rect.height >= 10 && rect.height <= 46;
      const isLogoBox = (
        rect.height >= 10 &&
        rect.height <= 60 &&
        rect.width >= 20 &&
        rect.width <= 320 &&
        (rect.width >= rect.height * 1.7 || Boolean(img.closest && img.closest("header, nav, footer, [class*='logo' i], [id*='logo' i]")))
      );
      if (!isIconBox && !isLogoBox) return;

      const bgLum = findEffectiveOpaqueBgLuminance(img.parentElement);
      if (bgLum !== null && bgLum >= 0.28) return;

      const curTokens = computePaletteTokens(currentEffective);
      // 1. Try zero-IPC direct canvas read (succeeds for same-origin and data: images)
      if (!img.hasAttribute("data-zld-orig-src")) {
        try {
          const directOut = rewriteCutoutDrawableToDataUrl(img, img.naturalWidth, img.naturalHeight, curTokens);
          applyUri(directOut);
          return;
        } catch {
          // Cross-origin CDN image (e.g. cdn.dsmcdn.com) -> fall through to CORS-exempt Service Worker fetch
        }
      }

      const absUrl = resolveUrlSafe(origSrc, location.href);
      if (absUrl.startsWith("http://") || absUrl.startsWith("https://")) {
        requestCrossOriginCutoutRewrite(absUrl, curTokens, applyUri);
      }
    };

    if (img.complete && img.naturalWidth > 0) tryProbe();
    else img.addEventListener("load", tryProbe, { once: true });
  }

  function isSwitchThumbOrColorSwatch(el, rect, cs, bgParsed) {
    if (rect.width > 36 || rect.height > 36) return false;
    if (el.childElementCount > 0 || FORM_TAGS.has(el.tagName)) return false;
    if (el.textContent && el.textContent.trim().length > 0) return false;

    // 1. Explicit product color-filter swatch dot
    if (bgParsed) {
      const [, , , ch] = rgbToHsl(bgParsed.r, bgParsed.g, bgParsed.b);
      if (ch >= 0.14) return true;
    }
    if (el.closest && el.closest('[class*="swatch" i], [class*="color-item" i], [class*="color-filter" i], [class*="renk" i]')) {
      return true;
    }

    // 2. Round toggle-switch knob sitting inside a compact pill-shaped switch track
    if (rect.width <= 28 && rect.height <= 28 && el.parentElement) {
      const rad = parseFloat(cs.borderTopLeftRadius) || 0;
      const isRound = rad >= rect.height * 0.36 || (cs.borderRadius && cs.borderRadius.includes("50%"));
      if (isRound) {
        const pRect = el.parentElement.getBoundingClientRect();
        if (pRect.width >= 24 && pRect.width <= 68 && pRect.height >= 12 && pRect.height <= 38 && pRect.width >= rect.width * 1.32) {
          return true;
        }
      }
    }
    return false;
  }

  // Tag-Agnostic Viewport-Only Rendered Invariant Check (`*`, Web Components, `::before`/`::after`, Mask Icons, Checkboxes, Icon-Fonts, Contrast Invariant)
  function verifyRenderedElement(el, rect, tokens) {
    if (!el || el.nodeType !== 1 || !el.isConnected || (el instanceof SVGElement)) return;
    const tag = el.tagName;
    if (NON_VISUAL_TAGS.has(tag)) return;

    let cs;
    try {
      cs = getComputedStyle(el);
    } catch {
      return;
    }
    if (!cs || cs.display === "none" || cs.visibility === "hidden") return;
    if (!rect) rect = el.getBoundingClientRect();
    if (rect.width <= 0 && rect.height <= 0) return;

    const hasMask = (cs.webkitMaskImage && cs.webkitMaskImage !== "none") || (cs.maskImage && cs.maskImage !== "none");

    // 1. Rescue runtime CSS `mask-image` dark icons (Iconify / UnoCSS / Nuxt icons)
    if (hasMask) {
      const mBg = parseColor(cs.backgroundColor);
      if (mBg && mBg.a >= 0.3 && relativeLuminance(mBg.r, mBg.g, mBg.b) < 0.30) {
        const mId = getOrCreateGuardId(cs.backgroundColor, "fg", "", "", "");
        if (mId) el.setAttribute("data-zld-fb", mId);
      }
      return;
    }

    let fbBg = "";
    let fbBgImg = "";
    let fbFg = "";
    let fbBd = "";

    const bgStr = cs.backgroundColor;
    if (bgStr && bgStr !== "rgba(0, 0, 0, 0)" && bgStr !== "transparent") {
      const bgParsed = parseColor(bgStr);
      if (bgParsed && bgParsed.a >= 0.16 && relativeLuminance(bgParsed.r, bgParsed.g, bgParsed.b) >= 0.38) {
        if (!isSwitchThumbOrColorSwatch(el, rect, cs, bgParsed)) {
          fbBg = bgStr;
          // Keep custom checkbox / switch track borders crisp when darkening their white/gray interior
          if (rect.width <= 60 && rect.height <= 36 && parseFloat(cs.borderTopWidth) >= 0.5) {
            const bdParsed = parseColor(cs.borderTopColor);
            if (bdParsed && bdParsed.a >= 0.2 && relativeLuminance(bdParsed.r, bdParsed.g, bdParsed.b) >= 0.35) {
              fbBd = cs.borderTopColor;
            }
          }
        }
      }
    }

    const bgImg = cs.backgroundImage;
    if (bgImg && bgImg !== "none" && !bgImg.includes("url(") && bgImg.includes("gradient(")) {
      if (transformGradientOrMulti(bgImg, "bg", latestVarMap, null, tokens, location.href)) {
        fbBgImg = bgImg;
      }
    }

    // 2. Check active ::before / ::after overlays, custom 16x16 checkboxes, and icon-font glyphs (`<i class="icon">::before`)
    if (rect.width >= 10 && rect.height >= 10) {
      for (const [pseudo, attrName] of [["::before", "data-zld-fbb"], ["::after", "data-zld-fba"]]) {
        const ps = getComputedStyle(el, pseudo);
        if (!ps || !ps.content || ps.content === "none" || ps.content === "normal") continue;
        let pBg = "";
        let pFg = "";
        let pBd = "";
        const pCol = parseColor(ps.backgroundColor);
        if (pCol && pCol.a >= 0.2 && relativeLuminance(pCol.r, pCol.g, pCol.b) >= 0.40) {
          const pw = parseFloat(ps.width) || rect.width;
          const ph = parseFloat(ps.height) || rect.height;
          const rad = parseFloat(ps.borderTopLeftRadius) || 0;
          const isPseudoSwitchKnob = pw <= 28 && ph <= 28 && (rad >= ph * 0.36 || (ps.borderRadius && ps.borderRadius.includes("50%"))) && rect.width >= pw * 1.32 && rect.width <= 68;
          if (!isPseudoSwitchKnob) {
            pBg = ps.backgroundColor;
            if (pw <= 40 && ph <= 40 && parseFloat(ps.borderTopWidth) >= 0.5) {
              const pBdCol = parseColor(ps.borderTopColor);
              if (pBdCol && pBdCol.a >= 0.2 && relativeLuminance(pBdCol.r, pBdCol.g, pBdCol.b) >= 0.35) {
                pBd = ps.borderTopColor;
              }
            }
          }
        }
        // Rescue dark icon-font glyphs (`content: "\e901"`) on ::before / ::after
        if (ps.content !== '""' && ps.content !== "''") {
          const pFgCol = parseColor(ps.color);
          if (pFgCol && pFgCol.a >= 0.25 && relativeLuminance(pFgCol.r, pFgCol.g, pFgCol.b) < 0.30) {
            pFg = ps.color;
          }
        }
        if (pBg || pFg || pBd) {
          const pId = getOrCreateGuardId(pBg, "bg", "", pFg, pBd, true);
          if (pId) el.setAttribute(attrName, pId);
        }
      }
    }

    // 3. Direct text & icon-element contrast invariant (neither black-on-black NOR white-on-white can survive!)
    const isIconCarrier = tag === "I" || (el.childElementCount === 0 && rect.width <= 40 && rect.height <= 40);
    if (hasDirectText(el) || FORM_TAGS.has(tag) || isIconCarrier) {
      const fgStr = cs.color;
      const fgParsed = fgStr ? parseColor(fgStr) : null;
      if (fgParsed && fgParsed.a >= 0.25) {
        const fgLum = relativeLuminance(fgParsed.r, fgParsed.g, fgParsed.b);
        if (fgLum < 0.30) {
          const hasPhotoBg = bgImg && bgImg !== "none" && bgImg.includes("url(") && !fbBg && (bgStr === "rgba(0, 0, 0, 0)" || bgStr === "transparent") && !isIconCarrier;
          if (!hasPhotoBg) fbFg = fgStr;
        } else if (fgLum > 0.45 && !fbBg && !isIconCarrier) {
          // Verify ancestor backdrop isn't still bright white
          let anc = el.parentElement;
          let hops = 0;
          while (anc && anc.nodeType === 1 && hops < 6) {
            const aBg = getComputedStyle(anc).backgroundColor;
            const aParsed = parseColor(aBg);
            if (aParsed && aParsed.a >= 0.25) {
              if (relativeLuminance(aParsed.r, aParsed.g, aParsed.b) >= 0.40) {
                const ancCanvas = anc === document.body || anc.id === "app" || anc.id === "__next" || anc.id === "__nuxt" || anc.id === "root";
                const ancId = getOrCreateGuardId(aBg, ancCanvas ? "bg-canvas" : "bg", "", "", "");
                if (ancId) anc.setAttribute("data-zld-fb", ancId);
              }
              break;
            }
            anc = anc.parentElement;
            hops++;
          }
        }
      }
    }

    if (fbBg || fbBgImg || fbFg || fbBd) {
      const isCanvasEl = el === document.body || el.id === "app" || el.id === "__next" || el.id === "__nuxt" || el.id === "root";
      const gid = getOrCreateGuardId(fbBg, isCanvasEl ? "bg-canvas" : "bg", fbBgImg, fbFg, fbBd);
      if (gid) el.setAttribute("data-zld-fb", gid);
    }
  }

  function ensureViewportObserver() {
    if (viewportObserver || typeof IntersectionObserver !== "function") return viewportObserver;
    viewportObserver = new IntersectionObserver((entries) => {
      if (!smartEngineActive) return;
      const tokens = computePaletteTokens(currentEffective);
      for (let i = 0; i < entries.length; i++) {
        const entry = entries[i];
        if (!entry.isIntersecting) continue;
        const el = entry.target;
        viewportObserver.unobserve(el);
        verifyRenderedElement(el, entry.boundingClientRect, tokens);
      }
    }, { rootMargin: "180px 0px" });
    return viewportObserver;
  }

  function observeViewportCandidates(root, tokens) {
    if (!smartEngineActive || !root) return;
    const io = ensureViewportObserver();
    if (!io) return;
    const curTokens = tokens || computePaletteTokens(currentEffective);
    if (root.nodeType === 1 && !(root instanceof SVGElement)) {
      if (root.tagName === "IMG") {
        rescueTransparentCutoutRasterImg(root, curTokens);
      } else if (!NON_VISUAL_TAGS.has(root.tagName)) {
        io.observe(root);
      }
    }
    if (root.querySelectorAll) {
      // Tag-agnostic `*` catches standard HTML tags, `<span>` pills, AND Custom Web Components (`<pz-card>`, `<ty-box>`)!
      const all = root.querySelectorAll("*");
      for (let i = 0; i < all.length; i++) {
        const node = all[i];
        if (node instanceof SVGElement) continue;
        const t = node.tagName;
        if (t === "IMG") {
          rescueTransparentCutoutRasterImg(node, curTokens);
        } else if (!NON_VISUAL_TAGS.has(t)) {
          io.observe(node);
        }
        if (node.shadowRoot) registerShadowRoot(node.shadowRoot);
      }
    }
  }

  function resetViewportFallbacks() {
    if (!document.documentElement) return;
    const marked = document.querySelectorAll("[data-zld-fb], [data-zld-fbb], [data-zld-fba]");
    for (let i = 0; i < marked.length; i++) {
      marked[i].removeAttribute("data-zld-fb");
      marked[i].removeAttribute("data-zld-fbb");
      marked[i].removeAttribute("data-zld-fba");
    }
    if (viewportObserver) {
      viewportObserver.disconnect();
    }
    if (smartEngineActive && document.body) {
      observeViewportCandidates(document.body);
    }
  }

  // Uses Blink's native C++ attribute index (`[style], [bgcolor], font[color]`) -> < 0.3ms, 0 full-DOM getComputedStyle walk!
  function scanInlineAndSvgAssets(root, tokens) {
    if (!root) return;
    if (root.nodeType === 1) {
      if (root.hasAttribute("style") || root.hasAttribute("bgcolor") || root.tagName === "FONT") {
        inspectSingleInlineElement(root, tokens);
      }
      if (root.shadowRoot) registerShadowRoot(root.shadowRoot);
    }
    if (!root.querySelectorAll) return;

    const styled = root.querySelectorAll("[style], [bgcolor], font[color]");
    for (let i = 0; i < styled.length; i++) {
      inspectSingleInlineElement(styled[i], tokens);
    }

    rescueSvgImgElements(root, tokens);
    rescueInlineSvgElements(root, tokens);
    observeViewportCandidates(root, tokens);
  }

  function clearAllInlineAndSvgMarks() {
    if (!document.documentElement) return;
    const marked = document.querySelectorAll("[data-zld-inl], [data-zld-fb], [data-zld-fbb], [data-zld-fba], [data-zld-icoinv], [data-zld-icoinv-key]");
    for (let i = 0; i < marked.length; i++) {
      marked[i].removeAttribute("data-zld-inl");
      marked[i].removeAttribute("data-zld-fb");
      marked[i].removeAttribute("data-zld-fbb");
      marked[i].removeAttribute("data-zld-fba");
      marked[i].removeAttribute("data-zld-icoinv");
      marked[i].removeAttribute("data-zld-icoinv-key");
    }
    const swappedImgs = document.querySelectorAll("img[data-zld-orig-src]");
    for (let i = 0; i < swappedImgs.length; i++) {
      const orig = swappedImgs[i].getAttribute("data-zld-orig-src");
      if (orig) swappedImgs[i].setAttribute("src", orig);
      swappedImgs[i].removeAttribute("data-zld-orig-src");
    }
    const moddedSvgNodes = document.querySelectorAll("[data-zld-orig-fill], [data-zld-orig-stroke], [data-zld-orig-stop-color], style[data-zld-orig-css]");
    for (let i = 0; i < moddedSvgNodes.length; i++) {
      const n = moddedSvgNodes[i];
      if (n.hasAttribute("data-zld-orig-css")) {
        n.textContent = n.getAttribute("data-zld-orig-css");
        n.removeAttribute("data-zld-orig-css");
      }
      for (const attr of ["fill", "stroke", "stop-color"]) {
        const k = `data-zld-orig-${attr}`;
        if (n.hasAttribute(k)) {
          n.setAttribute(attr, n.getAttribute(k));
          n.removeAttribute(k);
        }
      }
    }
    for (let i = 0; i < trackedShadowRefs.length; i++) {
      const sr = trackedShadowRefs[i].deref();
      if (!sr) continue;
      const shadowStyle = sr.querySelector && sr.querySelector("style[data-zld-shadow]");
      if (shadowStyle) shadowStyle.remove();
      const shadowGuard = sr.querySelector && sr.querySelector("style[data-zld-shadow-guard]");
      if (shadowGuard) shadowGuard.remove();
    }
  }

  // ---------- Low-Overhead Lifecycle & Watcher ----------

  function scheduleSmartRebuild(delayMs = 70) {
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
    const pendingInlineNodes = new Set();

    const flushInlineBatch = () => {
      inlineScanTimer = null;
      if (!smartEngineActive || pendingInlineNodes.size === 0) {
        pendingInlineNodes.clear();
        return;
      }
      const tokens = computePaletteTokens(currentEffective);
      for (const n of pendingInlineNodes) {
        if (n && n.isConnected) scanInlineAndSvgAssets(n, tokens);
      }
      pendingInlineNodes.clear();
    };

    docObserver = new MutationObserver((mutations) => {
      if (!smartEngineActive) return;
      let needsSheetRebuild = false;
      let sawAddedElement = false;

      for (let i = 0; i < mutations.length; i++) {
        const m = mutations[i];
        if (m.type === "childList") {
          for (let j = 0; j < m.addedNodes.length; j++) {
            const node = m.addedNodes[j];
            if (node.nodeType !== 1) continue;
            if (node.id && node.id.startsWith("zld-")) continue;

            if (isSheetElement(node) || node.tagName === "LINK") {
              if (isSheetElement(node)) needsSheetRebuild = true;
              if (node.tagName === "LINK") {
                node.addEventListener("load", () => {
                  if (smartEngineActive) {
                    rebuildSmartCss();
                    resetViewportFallbacks();
                  }
                }, { once: true });
              }
            } else {
              sawAddedElement = true;
              if (node.shadowRoot) registerShadowRoot(node.shadowRoot);
              if (node.querySelector && node.querySelector('style, link[rel*="stylesheet" i]')) {
                needsSheetRebuild = true;
              }
              if (!NON_VISUAL_TAGS.has(node.tagName) || node.tagName === "IMG") {
                pendingInlineNodes.add(node);
              }
            }
          }
          for (let j = 0; j < m.removedNodes.length; j++) {
            if (isSheetElement(m.removedNodes[j])) needsSheetRebuild = true;
          }
        } else if (m.type === "attributes") {
          const target = m.target;
          if (!target || target.nodeType !== 1 || (target.id && target.id.startsWith("zld-"))) continue;
          const attr = m.attributeName;
          if (attr === "rel" || attr === "media" || attr === "disabled" || attr === "href") {
            // Catch Nuxt/Vite/Next/WP async `<link rel="preload" onload="this.rel='stylesheet'">` and `media="print" -> "all"`!
            if (target.tagName === "LINK" || target.tagName === "STYLE") {
              needsSheetRebuild = true;
              if (target.tagName === "LINK") {
                target.addEventListener("load", () => {
                  if (smartEngineActive) {
                    rebuildSmartCss();
                    resetViewportFallbacks();
                  }
                }, { once: true });
              }
              setTimeout(() => {
                if (smartEngineActive) {
                  rebuildSmartCss();
                  resetViewportFallbacks();
                }
              }, 110);
            }
          } else if (attr === "src") {
            if (target.tagName === "IMG") {
              const s = target.getAttribute("src") || "";
              if (!s.startsWith("data:")) {
                target.removeAttribute("data-zld-orig-src");
                target.removeAttribute("data-zld-icoinv");
                target.removeAttribute("data-zld-icoinv-key");
                pendingInlineNodes.add(target);
              }
            }
          } else if (attr === "style") {
            const st = target.getAttribute("style") || "";
            if (st.includes("--")) {
              needsSheetRebuild = true;
            }
            if (INLINE_COLOR_HINT_RE.test(st) || target.hasAttribute("data-zld-inl")) {
              pendingInlineNodes.add(target);
            }
          }
        }
      }

      if (!needsSheetRebuild && sawAddedElement && hasCssInJsRuleChanges()) {
        needsSheetRebuild = true;
      }
      if (needsSheetRebuild) {
        scheduleSmartRebuild(40);
      }
      if (pendingInlineNodes.size > 0 && !inlineScanTimer) {
        inlineScanTimer = setTimeout(flushInlineBatch, 75);
      }
    });

    // Zero `characterData` & zero `"class"` attribute churn; catches async `<link>` swaps (`rel`, `media`, `disabled`, `href`) and lazy `<img src>`!
    docObserver.observe(document.documentElement, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["style", "rel", "media", "disabled", "href", "src"]
    });
  }

  function stopSmartEngine() {
    smartEngineActive = false;
    if (rebuildTimer) {
      clearTimeout(rebuildTimer);
      rebuildTimer = null;
    }
    if (inlineScanTimer) {
      clearTimeout(inlineScanTimer);
      inlineScanTimer = null;
    }
    if (docObserver) {
      docObserver.disconnect();
      docObserver = null;
    }
    if (viewportObserver) {
      viewportObserver.disconnect();
      viewportObserver = null;
    }
    for (const id of [SMART_STYLE_ID, ICON_STYLE_ID, GUARD_STYLE_ID]) {
      const el = document.getElementById(id);
      if (el) el.remove();
    }
    clearAllInlineAndSvgMarks();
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
    root.style.removeProperty("--zld-surface-well");
    root.style.removeProperty("--zld-surface-elevated");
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
    root.style.setProperty("--zld-surface-well", tokens.surfaceWell);
    root.style.setProperty("--zld-surface-elevated", tokens.surfaceElevated);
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

    if (!IS_TOP_FRAME && window.innerWidth <= 10 && window.innerHeight <= 10) {
      return true;
    }

    const prevMode = root.getAttribute("data-zld");
    const styleEls = [CORE_STYLE_ID, SMART_STYLE_ID, ICON_STYLE_ID, GUARD_STYLE_ID]
      .map((id) => document.getElementById(id))
      .filter(Boolean);

    if (prevMode) root.removeAttribute("data-zld");
    for (const s of styleEls) s.disabled = true;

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

    for (const s of styleEls) s.disabled = false;
    if (prevMode) root.setAttribute("data-zld", prevMode);
    return isDark;
  }

  function migrateConfig(cfg) {
    if (!cfg || (cfg.schemaVersion || 1) >= SCHEMA_VERSION) return cfg;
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
      // Ignore orphaned context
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

  applyFastCacheSync();
  loadAndApply();

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => {
      runPostLoadTasks();
      setTimeout(() => { if (smartEngineActive) rebuildSmartCss(); }, 350);
    }, { once: true });
    window.addEventListener("load", () => {
      if (smartEngineActive) rebuildSmartCss();
    }, { once: true });
  } else {
    runPostLoadTasks();
  }

  // Event-driven passive interaction hook (tabs, accordions, dropdowns, filter pills) — 0% idle/scroll CPU!
  function handleUserInteraction(ev) {
    if (!smartEngineActive || !document.body) return;
    if (interactionTimer) clearTimeout(interactionTimer);
    const rawTarget = (ev.composedPath && ev.composedPath()[0]) || ev.target;
    const target = rawTarget && rawTarget.nodeType === 1 ? rawTarget : null;
    interactionTimer = setTimeout(() => {
      interactionTimer = null;
      if (!smartEngineActive || !document.body) return;
      if (hasCssInJsRuleChanges()) {
        rebuildSmartCss();
      }
      const tokens = computePaletteTokens(currentEffective);
      const vh = window.innerHeight || 900;
      const directSet = new Set();

      if (target && target.isConnected) {
        let cur = target;
        for (let h = 0; h < 4 && cur && cur.nodeType === 1 && cur !== document.documentElement; h++) {
          directSet.add(cur);
          const par = cur.parentElement;
          if (par && par !== document.documentElement && par.childElementCount <= 24) {
            const kids = par.children;
            for (let k = 0; k < kids.length; k++) directSet.add(kids[k]);
          }
          if (cur === document.body) break;
          cur = par;
        }
      }

      for (const node of directSet) {
        if (!node.isConnected || (node instanceof SVGElement) || NON_VISUAL_TAGS.has(node.tagName)) continue;
        if (node.hasAttribute("data-zld-fb")) node.removeAttribute("data-zld-fb");
        if (node.hasAttribute("data-zld-fbb")) node.removeAttribute("data-zld-fbb");
        if (node.hasAttribute("data-zld-fba")) node.removeAttribute("data-zld-fba");
        const r = node.getBoundingClientRect();
        if (r.bottom >= -180 && r.top <= vh + 180) {
          verifyRenderedElement(node, r, tokens);
        }
      }

      const scope = (target && target.parentElement && target.parentElement.parentElement && target.parentElement.parentElement !== document.documentElement)
        ? target.parentElement.parentElement
        : (target && target.parentElement) || document.body;
      if (scope && scope.isConnected) {
        observeViewportCandidates(scope);
      }
    }, 45);
  }

  document.addEventListener("click", handleUserInteraction, { passive: true, capture: true });
  document.addEventListener("keyup", (ev) => {
    if (ev.key === "Enter" || ev.key === " " || ev.key === "Escape" || ev.key === "Tab") {
      handleUserInteraction(ev);
    }
  }, { passive: true, capture: true });

  if ("navigation" in window && window.navigation && typeof window.navigation.addEventListener === "function") {
    window.navigation.addEventListener("navigatesuccess", () => {
      if (smartEngineActive) scheduleSmartRebuild(100);
    });
  }

  chrome.storage.onChanged.addListener((_changes, area) => {
    if (area === "local") loadAndApply();
  });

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
