// content.js — Vespera Dark Mode Engine
(() => {
  "use strict";

  const CORE_STYLE_ID = "zld-style-core";
  const SMART_STYLE_ID = "zld-style-smart";
  const CACHE_KEY = "zld_fast_cache_v3";
  const SCHEMA_VERSION = 3;
  const HOST = location.hostname || "";

  const DEFAULTS = {
    schemaVersion: SCHEMA_VERSION,
    globalEnabled: true,
    listMode: "all", // "all" | "whitelist"
    autoSkipDark: true,
    defaults: {
      mode: "smart",     // "smart" | "oled" | "palette" | "filter"
      bgTone: 0,         // -15 (daha koyu) .. +15 (daha acik antrasit) — 0 CSS filter!
      fgTone: 90,        // 76 .. 98 (yazi parlakligi %) — 0 CSS filter!
      warmth: 0,         // 0 .. 35 (sicaklik / goz koruma) — 0 CSS filter!
      crispFonts: false, // yuksek DPI ekranlar icin istege bagli ince harf yumusatma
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

  const colorParseCache = new Map();
  const sheetRewriteCache = new WeakMap();
  const remoteSheetCache = new Map();
  const remoteCssTextCache = new Map();
  const remoteCssPending = new Set();
  let probeCtx = null;

  // Base CSS — Zero `filter:` on <html> in smart / oled / palette modes -> 100% ClearType!
  const CORE_CSS = `
html[data-zld="smart"],
html[data-zld="oled"] {
  color-scheme: dark;
}
:where(html[data-zld="smart"]),
:where(html[data-zld="smart"] body),
:where(html[data-zld="oled"]),
:where(html[data-zld="oled"] body) {
  background-color: var(--zld-surface-base, #13161c);
  color: var(--zld-fg-primary, #e4e8f0);
}
html[data-zld-crisp="1"] body {
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
}
html[data-zld="smart"] ::selection,
html[data-zld="oled"] ::selection,
html[data-zld="palette"] ::selection {
  background-color: rgba(56, 139, 253, 0.36);
  color: #ffffff;
}
html[data-zld="smart"] ::placeholder,
html[data-zld="oled"] ::placeholder,
html[data-zld="palette"] ::placeholder {
  color: var(--zld-fg-muted, #8c95a8) !important;
  opacity: 0.85;
}

/* Inline light surface overrides (tooltips, sticky cells, floating popovers) */
html[data-zld="smart"] :is(
  [style*="background-color: rgb(255, 255, 255)"],
  [style*="background-color:rgb(255,255,255)"],
  [style*="background-color:#fff"],
  [style*="background-color: #fff"],
  [style*="background-color: white"],
  [style*="background: rgb(255, 255, 255)"],
  [style*="background:#fff"],
  [style*="background: #fff"],
  [style*="background: white"],
  [style*="background-color: rgb(249, 250, 251)"],
  [style*="background-color: rgb(248, 250, 252)"],
  [style*="background-color: rgb(243, 244, 246)"],
  [style*="background-color: rgb(241, 245, 249)"]
),
html[data-zld="oled"] :is(
  [style*="background-color: rgb(255, 255, 255)"],
  [style*="background-color:rgb(255,255,255)"],
  [style*="background-color:#fff"],
  [style*="background-color: #fff"],
  [style*="background-color: white"],
  [style*="background: rgb(255, 255, 255)"],
  [style*="background:#fff"],
  [style*="background: #fff"],
  [style*="background: white"],
  [style*="background-color: rgb(249, 250, 251)"],
  [style*="background-color: rgb(248, 250, 252)"],
  [style*="background-color: rgb(243, 244, 246)"],
  [style*="background-color: rgb(241, 245, 249)"]
) {
  background-color: var(--zld-surface-elevated, #1b1f28) !important;
  color: var(--zld-fg-primary, #e4e8f0) !important;
  border-color: var(--zld-border, #2b3140) !important;
}

/* Inline dark text overrides */
html[data-zld="smart"] :is(
  [style*="color: rgb(0, 0, 0)"],
  [style*="color:#000"],
  [style*="color: #000"],
  [style*="color: black"],
  [style*="color: rgb(17, 24, 39)"],
  [style*="color: rgb(15, 23, 42)"],
  [style*="color: rgb(31, 41, 55)"],
  [style*="color: rgb(51, 65, 85)"],
  [style*="color: rgb(55, 65, 81)"]
),
html[data-zld="oled"] :is(
  [style*="color: rgb(0, 0, 0)"],
  [style*="color:#000"],
  [style*="color: #000"],
  [style*="color: black"],
  [style*="color: rgb(17, 24, 39)"],
  [style*="color: rgb(15, 23, 42)"],
  [style*="color: rgb(31, 41, 55)"],
  [style*="color: rgb(51, 65, 85)"],
  [style*="color: rgb(55, 65, 81)"]
) {
  color: var(--zld-fg-primary, #e4e8f0) !important;
}

html[data-zld="smart"] :is(
  [style*="color: rgb(75, 85, 99)"],
  [style*="color: rgb(100, 116, 139)"],
  [style*="color: rgb(102, 102, 102)"],
  [style*="color: rgb(107, 114, 128)"],
  [style*="color:#666"],
  [style*="color: #666"],
  [style*="color:#333"],
  [style*="color: #333"]
),
html[data-zld="oled"] :is(
  [style*="color: rgb(75, 85, 99)"],
  [style*="color: rgb(100, 116, 139)"],
  [style*="color: rgb(102, 102, 102)"],
  [style*="color: rgb(107, 114, 128)"],
  [style*="color:#666"],
  [style*="color: #666"],
  [style*="color:#333"],
  [style*="color: #333"]
) {
  color: var(--zld-fg-muted, #9aa3b5) !important;
}

/* Vector graphics: SVG text labels, backgrounds & gridlines */
html[data-zld="smart"] svg :is(text, tspan):is(
  :not([fill]),
  [fill="#000"], [fill="#000000"], [fill="black"],
  [fill="#111"], [fill="#111827"], [fill="#1f2937"], [fill="#0f172a"],
  [fill="#222"], [fill="#333"], [fill="#333333"], [fill="#374151"], [fill="#334155"],
  [fill^="rgb(0,"], [fill^="rgb(15,"], [fill^="rgb(17,"], [fill^="rgb(31,"], [fill^="rgb(51,"], [fill^="rgb(55,"]
),
html[data-zld="oled"] svg :is(text, tspan):is(
  :not([fill]),
  [fill="#000"], [fill="#000000"], [fill="black"],
  [fill="#111"], [fill="#111827"], [fill="#1f2937"], [fill="#0f172a"],
  [fill="#222"], [fill="#333"], [fill="#333333"], [fill="#374151"], [fill="#334155"],
  [fill^="rgb(0,"], [fill^="rgb(15,"], [fill^="rgb(17,"], [fill^="rgb(31,"], [fill^="rgb(51,"], [fill^="rgb(55,"]
) {
  fill: var(--zld-fg-primary, #e4e8f0) !important;
}

html[data-zld="smart"] svg :is(text, tspan):is(
  [fill="#4b5563"], [fill="#475569"], [fill="#666"], [fill="#666666"],
  [fill="#6b7280"], [fill="#64748b"], [fill="#71717a"], [fill="#808080"], [fill="#888"],
  [fill^="rgb(75,"], [fill^="rgb(100,"], [fill^="rgb(102,"], [fill^="rgb(107,"], [fill^="rgb(113,"]
),
html[data-zld="oled"] svg :is(text, tspan):is(
  [fill="#4b5563"], [fill="#475569"], [fill="#666"], [fill="#666666"],
  [fill="#6b7280"], [fill="#64748b"], [fill="#71717a"], [fill="#808080"], [fill="#888"],
  [fill^="rgb(75,"], [fill^="rgb(100,"], [fill^="rgb(102,"], [fill^="rgb(107,"], [fill^="rgb(113,"]
) {
  fill: var(--zld-fg-muted, #9aa3b5) !important;
}

html[data-zld="smart"] svg rect:is([fill="#fff"], [fill="#ffffff"], [fill="white"], [fill="rgb(255, 255, 255)"], [fill="rgb(255,255,255)"]),
html[data-zld="oled"] svg rect:is([fill="#fff"], [fill="#ffffff"], [fill="white"], [fill="rgb(255, 255, 255)"], [fill="rgb(255,255,255)"]) {
  fill: var(--zld-surface-base, #13161c) !important;
}

html[data-zld="smart"] svg :is(line, path):is([stroke="#ccc"], [stroke="#cccccc"], [stroke="#ddd"], [stroke="#e5e7eb"], [stroke="#e2e8f0"], [stroke="#f3f4f6"], [stroke="#f1f5f9"], [stroke="#ebebeb"]),
html[data-zld="oled"] svg :is(line, path):is([stroke="#ccc"], [stroke="#cccccc"], [stroke="#ddd"], [stroke="#e5e7eb"], [stroke="#e2e8f0"], [stroke="#f3f4f6"], [stroke="#f1f5f9"], [stroke="#ebebeb"]) {
  stroke: var(--zld-border, #2b3140) !important;
}

/* Mode 3: Sade Palet (Static CSS, Zero filter, 100% ClearType) */
html[data-zld="palette"] {
  color-scheme: dark !important;
  background-color: var(--zld-surface-base, #13161c) !important;
  min-height: 100vh !important;
}
html[data-zld="palette"] body {
  background-color: var(--zld-surface-base, #13161c) !important;
  color: var(--zld-fg-primary, #e4e8f0) !important;
}
html[data-zld="palette"] :where(section, main, article, aside, header, footer, nav, dialog, table, thead, tbody, tfoot, tr, th, td, blockquote, pre, code) {
  background-color: var(--zld-surface-elevated, #181c24) !important;
  color: var(--zld-fg-primary, #e4e8f0) !important;
  border-color: var(--zld-border, #2b3140) !important;
}
html[data-zld="palette"] :where(p, h1, h2, h3, h4, h5, h6, li, dt, dd, label, caption, legend) {
  color: var(--zld-fg-primary, #e4e8f0) !important;
}
html[data-zld="palette"] a {
  color: #7ab7ff !important;
}
html[data-zld="palette"] a:visited {
  color: #b79eff !important;
}
html[data-zld="palette"] :where(input, textarea, select, button) {
  background-color: #202530 !important;
  color: var(--zld-fg-primary, #f0f2f7) !important;
  border-color: var(--zld-border, #384052) !important;
}
html[data-zld="palette"] th {
  background-color: #1e232e !important;
}

/* Mode 4: GPU Filter fallback (only for WebGL / Canvas-heavy legacy sites) */
html[data-zld="filter"] {
  background-color: #ffffff !important;
  min-height: 100vh !important;
  color-scheme: light !important;
  filter: invert(0.93) hue-rotate(180deg) !important;
}
html[data-zld="filter"]:has(:fullscreen) {
  filter: none !important;
  background-color: #000000 !important;
}
html[data-zld="filter"][data-zld-media="1"] img,
html[data-zld="filter"][data-zld-media="1"] video,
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

  // ---------- Color Math & Zero-Filter Palette Calibration ----------

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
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

  function computePaletteTokens(settings) {
    const isOled = settings.mode === "oled";
    const bgShift = clamp(Number(settings.bgTone ?? 0), -15, 15) / 250; // -0.06 .. +0.06
    const fgTop = clamp(Number(settings.fgTone ?? 90), 76, 98) / 100;   // 0.76 .. 0.98
    const warmth = clamp(Number(settings.warmth ?? 0), 0, 35) / 100;    // 0 .. 0.35

    // Neutral hue: cool slate (222deg) blending smoothly toward warm amber/sepia (38deg) as warmth increases
    const neutralHue = warmth > 0.02 ? ((222 * (1 - warmth * 1.8) + 38 * (warmth * 1.8) + 360) % 360) / 360 : 222 / 360;
    const neutralSat = warmth > 0.02 ? clamp(0.08 + warmth * 0.22, 0.08, 0.20) : (isOled ? 0.10 : 0.14);

    const baseFloor = isOled ? clamp(0.035 + bgShift * 0.7, 0.0, 0.10) : clamp(0.088 + bgShift, 0.035, 0.16);
    const elevL = clamp(baseFloor + (isOled ? 0.042 : 0.034), 0.04, 0.22);
    const borderL = clamp(baseFloor + 0.115, 0.14, 0.32);

    const fgHue = warmth > 0.02 ? 40 / 360 : 220 / 360;
    const fgSat = warmth > 0.02 ? clamp(warmth * 0.38, 0.04, 0.18) : 0.14;
    const mutedL = clamp(fgTop - 0.24, 0.54, 0.74);

    const toCssRgb = (h, s, l) => {
      const [r, g, b] = hslToRgb(h, s, l);
      return `rgb(${r}, ${g}, ${b})`;
    };

    return {
      isOled,
      baseFloor,
      fgTop,
      warmth,
      neutralHue,
      neutralSat,
      fgHue,
      fgSat,
      surfaceBase: toCssRgb(neutralHue, neutralSat, baseFloor),
      surfaceElevated: toCssRgb(neutralHue, neutralSat, elevL),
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

  function parseColor(raw) {
    if (!raw) return null;
    const str = raw.trim();
    if (!str || str === "transparent" || str === "inherit" || str === "initial" || str === "unset" || str === "currentColor" || str === "currentcolor" || str === "none") {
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
        const rgbParts = inner.slice(0, slashIdx).trim().split(/\s+/);
        const alphaRaw = inner.slice(slashIdx + 1).trim();
        if (rgbParts.length === 3) {
          const r = parseFloat(rgbParts[0]);
          const g = parseFloat(rgbParts[1]);
          const b = parseFloat(rgbParts[2]);
          if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
            result = alphaRaw.includes("var(")
              ? { r, g, b, a: 1, alphaExpr: alphaRaw }
              : { r, g, b, a: parseAlphaNum(alphaRaw), alphaExpr: null };
          }
        }
      } else {
        const parts = inner.includes(",") ? inner.split(",") : inner.split(/\s+/);
        if (parts.length === 3 || parts.length === 4) {
          const r = parseFloat(parts[0]);
          const g = parseFloat(parts[1]);
          const b = parseFloat(parts[2]);
          if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
            const alphaRaw = parts[3] ? parts[3].trim() : "";
            result = alphaRaw.includes("var(")
              ? { r, g, b, a: 1, alphaExpr: alphaRaw }
              : { r, g, b, a: parts.length === 4 ? parseAlphaNum(alphaRaw) : 1, alphaExpr: null };
          }
        }
      }
    }

    if (!result && /^hsla?\(/i.test(str) && str.endsWith(")")) {
      const inner = str.slice(str.indexOf("(") + 1, -1).trim();
      const slashIdx = inner.indexOf("/");
      let hslParts, alphaRaw = "";
      if (slashIdx !== -1) {
        hslParts = inner.slice(0, slashIdx).trim().split(/\s+/);
        alphaRaw = inner.slice(slashIdx + 1).trim();
      } else {
        const all = inner.includes(",") ? inner.split(",") : inner.split(/\s+/);
        hslParts = all.slice(0, 3);
        alphaRaw = all[3] ? all[3].trim() : "";
      }
      if (hslParts.length === 3) {
        const h = ((parseFloat(hslParts[0]) % 360) + 360) % 360 / 360;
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
          if (ctx.fillStyle !== "#010203" || str.toLowerCase() === "#010203") {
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

    if (colorParseCache.size > 5000) colorParseCache.clear();
    colorParseCache.set(str, result);
    return result;
  }

  function formatRgb(r, g, b, a, alphaExpr) {
    if (alphaExpr) return `rgb(${r} ${g} ${b} / ${alphaExpr})`;
    if (a < 0.995) return `rgba(${r}, ${g}, ${b}, ${Number(a.toFixed(3))})`;
    return `rgb(${r}, ${g}, ${b})`;
  }

  function transformColor(raw, role, tokens) {
    const c = parseColor(raw);
    if (!c || (c.a < 0.02 && !c.alphaExpr)) return null;

    const [h, s, l] = rgbToHsl(c.r, c.g, c.b);

    if (role === "bg") {
      if (l <= 0.48) return null;
      let newH = h;
      let newS = s;
      let newL;
      const spread = tokens.isOled ? 0.24 : 0.28;
      if (s < 0.08) {
        newH = tokens.neutralHue;
        newS = tokens.neutralSat;
        newL = tokens.baseFloor + (1 - l) * spread;
      } else {
        newS = Math.min(s, 0.46);
        newL = Math.max(tokens.baseFloor + 0.05, 0.13) + (1 - l) * 0.22;
      }
      const [r, g, b] = hslToRgb(newH, newS, clamp(newL, 0.0, 0.30));
      return formatRgb(r, g, b, c.a, c.alphaExpr);
    }

    if (role === "fg") {
      if (l >= 0.58) return null;
      let newH = h;
      let newS = s;
      let newL;
      if (s < 0.12) {
        newH = tokens.fgHue;
        newS = Math.max(s * 0.5, tokens.fgSat * 0.7);
        newL = tokens.fgTop - (l / 0.58) * 0.26;
      } else {
        newS = clamp(s * 0.94, 0.44, 0.90);
        newL = clamp((tokens.fgTop - 0.14) - l * 0.12, 0.62, 0.84);
      }
      const [r, g, b] = hslToRgb(newH, newS, clamp(newL, 0.56, 0.98));
      return formatRgb(r, g, b, c.a, c.alphaExpr);
    }

    if (role === "border") {
      if (l > 0.45) {
        const newS = s < 0.1 ? tokens.neutralSat : Math.min(s, 0.40);
        const newH = s < 0.1 ? tokens.neutralHue : h;
        const newL = (tokens.baseFloor + 0.105) + (1 - l) * 0.20;
        const [r, g, b] = hslToRgb(newH, newS, clamp(newL, 0.13, 0.34));
        return formatRgb(r, g, b, c.a, c.alphaExpr);
      }
      if (l < 0.14) {
        const [r, g, b] = hslToRgb(h, Math.min(s, 0.2), clamp(tokens.baseFloor + 0.18, 0.18, 0.30));
        return formatRgb(r, g, b, c.a, c.alphaExpr);
      }
      return null;
    }

    return null;
  }

  // Transform bare space-separated HSL triplet variables (`0 0% 100%`)
  const BARE_HSL_RE = /^(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)%\s+(\d+(?:\.\d+)?)%$/;

  function transformSemanticVarValue(rawVal, role, tokens) {
    const m = rawVal.match(BARE_HSL_RE);
    if (m) {
      const asHsl = `hsl(${m[1]} ${m[2]}% ${m[3]}%)`;
      const transformed = transformColor(asHsl, role, tokens);
      if (!transformed) return null;
      const parsed = parseColor(transformed);
      if (!parsed) return null;
      const [nh, ns, nl] = rgbToHsl(parsed.r, parsed.g, parsed.b);
      return `${Math.round(nh * 360)} ${Math.round(ns * 100)}% ${Math.round(nl * 100)}%`;
    }
    return transformColor(rawVal, role, tokens);
  }

  function classifySemanticVar(prop) {
    // Never rewrite raw palette scale tokens (--white, --color-white, --gray-100, --slate-900)
    if (/^--(color-|tw-|palette-|white|black|gray|grey|slate|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)/i.test(prop)) {
      return null;
    }
    if (/foreground|fg\b|text-color|font-color|heading-color|ink/i.test(prop)) return "fg";
    if (/border|divider|outline-color/i.test(prop)) return "border";
    if (/^--(background|bg|card|popover|surface|canvas|panel|modal|drawer|sheet|dropdown|tooltip|sidebar|header-bg|nav-bg|table-bg|muted)(-[a-z0-9]+)?$/i.test(prop)) {
      if (/foreground|fg|text|border|icon|shadow|radius|width|height|size|padding|margin|z|opacity/i.test(prop)) {
        return null;
      }
      return "bg";
    }
    return null;
  }

  // ---------- Stylesheet Scanner & Rewriter ----------

  function isRootLikeSelector(sel) {
    if (!sel) return false;
    return /(^|,\s*)(:root|html|body|:host|\[data-theme=["']?light["']?\]|\.light)\b/i.test(sel);
  }

  function collectVarsFromRules(ruleList, varMap) {
    for (let i = 0; i < ruleList.length; i++) {
      const rule = ruleList[i];
      if (rule.type === 1) {
        if (isRootLikeSelector(rule.selectorText)) {
          const style = rule.style;
          for (let j = 0; j < style.length; j++) {
            const prop = style[j];
            if (prop.startsWith("--")) {
              const val = style.getPropertyValue(prop).trim();
              if (val) varMap.set(prop, val);
            }
          }
        }
        if (rule.cssRules && rule.cssRules.length > 0) {
          collectVarsFromRules(rule.cssRules, varMap);
        }
      } else if (rule.cssRules) {
        if (rule.type === 4 && /prefers-color-scheme\s*:\s*dark/i.test(rule.conditionText || "")) {
          continue;
        }
        collectVarsFromRules(rule.cssRules, varMap);
      }
    }
  }

  function resolveCssVars(value, varMap, depth = 0) {
    if (!value || !value.includes("var(") || depth > 4) return value;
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

      if (/^--tw-(bg|text|border|ring|shadow|divide)-opacity$/i.test(varName)) {
        out += value.slice(idx, j);
      } else if (varMap.has(varName)) {
        out += resolveCssVars(varMap.get(varName), varMap, depth + 1);
      } else if (fallback) {
        out += resolveCssVars(fallback, varMap, depth + 1);
      } else {
        out += value.slice(idx, j);
      }
      i = j;
    }
    return out;
  }

  const COLOR_TOKEN_RE = /#[0-9a-fA-F]{3,8}\b|(?:rgba?|hsla?|oklch|oklab|lab|lch)\([^()]*(?:\([^()]*\)[^()]*)*\)|\b(?:white|snow|ivory|ghostwhite|whitesmoke|aliceblue|azure|beige|cornsilk|floralwhite|honeydew|lavender|lavenderblush|lemonchiffon|linen|mintcream|mistyrose|oldlace|papayawhip|seashell|lightgray|lightgrey|gainsboro|silver)\b/gi;

  function transformGradientOrMulti(val, role, varMap, tokens) {
    const resolved = resolveCssVars(val, varMap);
    let changed = false;
    const replaced = resolved.replace(COLOR_TOKEN_RE, (tok) => {
      const next = transformColor(tok, role, tokens);
      if (next) {
        changed = true;
        return next;
      }
      return tok;
    });
    return changed ? replaced : null;
  }

  function extractBorderColor(val) {
    const trimmed = val.trim();
    const parts = trimmed.match(/(?:rgba?|hsla?|oklch|oklab|lab|lch|color-mix|var)\([^()]*(?:\([^()]*\)[^()]*)*\)|\S+/gi);
    if (!parts) return null;
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      if (/^(none|hidden|dotted|dashed|solid|double|groove|ridge|inset|outset|thin|medium|thick|0|\d+(\.\d+)?(px|em|rem|%|vh|vw))$/i.test(p)) {
        continue;
      }
      return p;
    }
    return null;
  }

  const BORDER_SHORTHAND_TO_COLOR = {
    "border": "border-color",
    "border-top": "border-top-color",
    "border-right": "border-right-color",
    "border-bottom": "border-bottom-color",
    "border-left": "border-left-color",
    "outline": "outline-color"
  };

  function rewriteStyleDeclaration(style, selectorText, varMap, tokens) {
    const outDecls = [];
    const isRoot = isRootLikeSelector(selectorText);

    for (let i = 0; i < style.length; i++) {
      const prop = style[i];
      const rawVal = style.getPropertyValue(prop).trim();
      if (!rawVal) continue;
      const imp = style.getPropertyPriority(prop) ? " !important" : "";

      if (prop.startsWith("--")) {
        if (isRoot) {
          const semRole = classifySemanticVar(prop);
          if (semRole) {
            const resolved = resolveCssVars(rawVal, varMap);
            const next = transformSemanticVarValue(resolved, semRole, tokens);
            if (next) outDecls.push(`${prop}: ${next}${imp}`);
          }
        }
        continue;
      }

      if (prop === "background-color") {
        const resolved = resolveCssVars(rawVal, varMap);
        const next = transformColor(resolved, "bg", tokens);
        if (next) outDecls.push(`background-color: ${next}${imp}`);
      } else if (prop === "color" || prop === "text-decoration-color" || prop === "caret-color") {
        const resolved = resolveCssVars(rawVal, varMap);
        const next = transformColor(resolved, "fg", tokens);
        if (next) outDecls.push(`${prop}: ${next}${imp}`);
      } else if (prop === "background" || prop === "background-image") {
        if (/gradient\(/i.test(rawVal)) {
          const next = transformGradientOrMulti(rawVal, "bg", varMap, tokens);
          if (next) outDecls.push(`${prop}: ${next}${imp}`);
        } else if (prop === "background" && !/url\(/i.test(rawVal)) {
          const resolved = resolveCssVars(rawVal, varMap);
          const next = transformColor(resolved, "bg", tokens);
          if (next) outDecls.push(`background-color: ${next}${imp}`);
        }
      } else if (prop === "border-color" || prop === "border-top-color" || prop === "border-right-color" || prop === "border-bottom-color" || prop === "border-left-color" || prop === "outline-color" || prop === "column-rule-color") {
        const resolved = resolveCssVars(rawVal, varMap);
        const next = transformColor(resolved, "border", tokens);
        if (next) outDecls.push(`${prop}: ${next}${imp}`);
      } else if (BORDER_SHORTHAND_TO_COLOR[prop]) {
        const tok = extractBorderColor(rawVal);
        if (tok) {
          const resolved = resolveCssVars(tok, varMap);
          const next = transformColor(resolved, "border", tokens);
          if (next) outDecls.push(`${BORDER_SHORTHAND_TO_COLOR[prop]}: ${next}${imp}`);
        }
      } else if (prop === "fill" || prop === "stroke") {
        if (!rawVal.startsWith("url(")) {
          const resolved = resolveCssVars(rawVal, varMap);
          const next = transformColor(resolved, "fg", tokens);
          if (next) outDecls.push(`${prop}: ${next}${imp}`);
        }
      }
    }
    return outDecls;
  }

  function rewriteRuleList(ruleList, varMap, tokens, osPrefersDark, out) {
    for (let i = 0; i < ruleList.length; i++) {
      const rule = ruleList[i];
      if (rule.type === 1) {
        // Skip explicit dark-theme scoped rules so we don't double-process them
        if (/(\.dark\b|\[data-theme=["']?dark["']?\])/i.test(rule.selectorText || "")) {
          continue;
        }
        const decls = rewriteStyleDeclaration(rule.style, rule.selectorText, varMap, tokens);
        const nested = [];
        if (rule.cssRules && rule.cssRules.length > 0) {
          rewriteRuleList(rule.cssRules, varMap, tokens, osPrefersDark, nested);
        }
        if (decls.length > 0 || nested.length > 0) {
          const parts = [];
          if (decls.length > 0) parts.push(`${decls.join("; ")};`);
          if (nested.length > 0) parts.push(nested.join("\n"));
          out.push(`${rule.selectorText} {\n${parts.join("\n")}\n}`);
        }
      } else if (rule.type === 4) { // CSSMediaRule
        const cond = rule.conditionText || rule.media?.mediaText || "";
        if (/\bprint\b/i.test(cond)) continue;

        // If site ships its own `@media (prefers-color-scheme: dark)` and OS is light, unlock it!
        if (/^\(\s*prefers-color-scheme\s*:\s*dark\s*\)$/i.test(cond.trim())) {
          if (!osPrefersDark) {
            for (let k = 0; k < rule.cssRules.length; k++) {
              out.push(rule.cssRules[k].cssText);
            }
          }
          continue;
        }
        if (/prefers-color-scheme\s*:\s*dark/i.test(cond)) continue;

        const inner = [];
        rewriteRuleList(rule.cssRules, varMap, tokens, osPrefersDark, inner);
        if (inner.length > 0) {
          out.push(`@media ${cond} {\n${inner.join("\n")}\n}`);
        }
      } else if (rule.type === 12) { // CSSSupportsRule
        const inner = [];
        rewriteRuleList(rule.cssRules, varMap, tokens, osPrefersDark, inner);
        if (inner.length > 0) {
          out.push(`@supports ${rule.conditionText} {\n${inner.join("\n")}\n}`);
        }
      } else if (rule.cssRules && typeof rule.name === "string") { // CSSLayerBlockRule
        const inner = [];
        rewriteRuleList(rule.cssRules, varMap, tokens, osPrefersDark, inner);
        if (inner.length > 0) {
          out.push(rule.name ? `@layer ${rule.name} {\n${inner.join("\n")}\n}` : inner.join("\n"));
        }
      } else if (rule.style && rule.style.length > 0) { // CSSNestedDeclarations
        const decls = rewriteStyleDeclaration(rule.style, "", varMap, tokens);
        if (decls.length > 0) {
          out.push(`${decls.join("; ")};`);
        }
      }
    }
  }

  function requestRemoteCss(href) {
    if (!href || remoteCssTextCache.has(href) || remoteCssPending.has(href)) return;
    remoteCssPending.add(href);
    chrome.runtime.sendMessage({ type: "FETCH_CSS", url: href }, (res) => {
      remoteCssPending.delete(href);
      if (chrome.runtime.lastError || !res || !res.ok || !res.css) return;
      remoteCssTextCache.set(href, res.css);
      try {
        const parsedSheet = new CSSStyleSheet();
        parsedSheet.replaceSync(res.css);
        remoteSheetCache.set(href, parsedSheet);
      } catch {
        // Ignore invalid remote CSS
      }
      if (smartEngineActive) scheduleSmartRebuild(25);
    });
  }

  function getCandidateSheets() {
    const result = [];
    const docSheets = document.styleSheets;
    for (let i = 0; i < docSheets.length; i++) {
      const sheet = docSheets[i];
      if (sheet.disabled) continue;
      const owner = sheet.ownerNode;
      if (owner && (owner.id === CORE_STYLE_ID || owner.id === SMART_STYLE_ID)) continue;
      try {
        if (sheet.cssRules) {
          result.push(sheet);
        }
      } catch {
        if (sheet.href) {
          if (remoteSheetCache.has(sheet.href)) {
            result.push(remoteSheetCache.get(sheet.href));
          } else {
            requestRemoteCss(sheet.href);
          }
        }
      }
    }

    if (document.adoptedStyleSheets && document.adoptedStyleSheets.length > 0) {
      for (const s of document.adoptedStyleSheets) {
        try {
          if (s && !s.disabled && s.cssRules) result.push(s);
        } catch {
          // Ignore inaccessible adopted sheet
        }
      }
    }
    return result;
  }

  function rebuildSmartCss() {
    if (!smartEngineActive || !document.head) return;

    const tokens = computePaletteTokens(currentEffective);
    const sheets = getCandidateSheets();
    const osPrefersDark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;

    const varMap = new Map();
    for (const s of sheets) {
      collectVarsFromRules(s.cssRules, varMap);
    }
    const varSig = `${tokens.cacheKey}|v:${varMap.size}`;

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
      rewriteRuleList(s.cssRules, varMap, tokens, osPrefersDark, out);
      const css = out.join("\n");
      sheetRewriteCache.set(s, { ruleLen, varSig, css });
      if (css) chunks.push(css);
    }

    let styleEl = document.getElementById(SMART_STYLE_ID);
    if (!styleEl) {
      styleEl = document.createElement("style");
      styleEl.id = SMART_STYLE_ID;
      document.head.appendChild(styleEl);
    } else if (document.head.lastElementChild !== styleEl) {
      document.head.appendChild(styleEl);
    }

    const nextText = chunks.join("\n");
    if (styleEl.textContent !== nextText) {
      styleEl.textContent = nextText;
    }
  }

  function scheduleSmartRebuild(delayMs = 80) {
    if (rebuildTimer) clearTimeout(rebuildTimer);
    rebuildTimer = setTimeout(() => {
      rebuildTimer = null;
      rebuildSmartCss();
    }, delayMs);
  }

  function startStyleWatcher() {
    if (docObserver || !document.head) return;
    docObserver = new MutationObserver((mutations) => {
      let relevant = false;
      for (const m of mutations) {
        for (const node of m.addedNodes) {
          if (node.nodeType !== 1) continue;
          if (node.id === CORE_STYLE_ID || node.id === SMART_STYLE_ID) continue;
          if (node.tagName === "STYLE") {
            relevant = true;
          } else if (node.tagName === "LINK" && node.rel === "stylesheet") {
            node.addEventListener("load", () => {
              if (smartEngineActive) scheduleSmartRebuild(30);
            }, { once: true });
            relevant = true;
          }
        }
      }
      if (relevant && smartEngineActive) {
        scheduleSmartRebuild(90);
      }
    });
    docObserver.observe(document.head, { childList: true });
  }

  function stopSmartEngine() {
    smartEngineActive = false;
    if (rebuildTimer) {
      clearTimeout(rebuildTimer);
      rebuildTimer = null;
    }
    if (docObserver) {
      docObserver.disconnect();
      docObserver = null;
    }
    const smartEl = document.getElementById(SMART_STYLE_ID);
    if (smartEl) smartEl.remove();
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
    root.removeAttribute("data-zld-media");
    root.removeAttribute("data-zld-canvas");
    root.removeAttribute("data-zld-crisp");
    root.style.removeProperty("--zld-surface-base");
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
    root.style.setProperty("--zld-surface-elevated", tokens.surfaceElevated);
    root.style.setProperty("--zld-border", tokens.border);
    root.style.setProperty("--zld-fg-primary", tokens.fgPrimary);
    root.style.setProperty("--zld-fg-muted", tokens.fgMuted);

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

  function checkNativeDark() {
    const root = document.documentElement;
    if (!root || !document.body) return false;

    const prevMode = root.getAttribute("data-zld");
    const smartEl = document.getElementById(SMART_STYLE_ID);
    if (prevMode) root.removeAttribute("data-zld");
    if (smartEl) smartEl.disabled = true;

    let isDark = false;
    try {
      const meta = document.querySelector('meta[name="color-scheme"]');
      const metaContent = meta ? (meta.getAttribute("content") || "").trim().toLowerCase() : "";
      const metaDarkOnly = metaContent === "dark" || metaContent.startsWith("dark ");

      const probes = [document.body, root, document.querySelector("main")];
      let measured = null;
      for (const el of probes) {
        if (!el) continue;
        const bgStr = getComputedStyle(el).backgroundColor;
        const c = parseColor(bgStr);
        if (c && c.a >= 0.5) {
          measured = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
          break;
        }
      }

      if (measured !== null) {
        isDark = measured < 85;
      } else if (metaDarkOnly) {
        isDark = true;
      }
    } catch {
      isDark = false;
    }

    if (smartEl) smartEl.disabled = false;
    if (prevMode) root.setAttribute("data-zld", prevMode);
    return isDark;
  }

  function sanitizeSiteEntry(s) {
    const out = {};
    if (typeof s.enabled === "boolean") out.enabled = s.enabled;
    if (s.mode === "smart" || s.mode === "oled" || s.mode === "palette" || s.mode === "filter") {
      out.mode = s.mode;
    }
    if (typeof s.bgTone === "number") out.bgTone = s.bgTone;
    if (typeof s.fgTone === "number") out.fgTone = s.fgTone;
    if (typeof s.warmth === "number") out.warmth = s.warmth;
    if (typeof s.crispFonts === "boolean") out.crispFonts = s.crispFonts;
    if (typeof s.protectMedia === "boolean") out.protectMedia = s.protectMedia;
    if (typeof s.protectCanvas === "boolean") out.protectCanvas = s.protectCanvas;
    return out;
  }

  function migrateConfig(cfg) {
    if (!cfg || (cfg.schemaVersion || 1) >= SCHEMA_VERSION) return cfg;
    const cleanedSites = {};
    for (const [host, s] of Object.entries(cfg.sites || {})) {
      if (!s || typeof s !== "object") continue;
      const next = sanitizeSiteEntry(s);
      if (next.mode === "filter") next.mode = "smart";
      cleanedSites[host] = next;
    }
    const migrated = {
      ...DEFAULTS,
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

  // 3. Post-load + hydration + SPA route change hooks (zero DOM polling!)
  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => {
      runPostLoadTasks();
      setTimeout(() => { if (smartEngineActive) rebuildSmartCss(); }, 350);
      setTimeout(() => { if (smartEngineActive) rebuildSmartCss(); }, 1200);
    }, { once: true });
    window.addEventListener("load", () => {
      if (smartEngineActive) rebuildSmartCss();
    }, { once: true });
  } else {
    runPostLoadTasks();
  }

  // Native Chromium Navigation API for SPA client-side route transitions
  if ("navigation" in window && window.navigation && typeof window.navigation.addEventListener === "function") {
    window.navigation.addEventListener("navigatesuccess", () => {
      if (smartEngineActive) scheduleSmartRebuild(120);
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
      sendResponse(lastAppliedState);
      return true;
    }
    if (msg.type === "APPLY_CONFIG" && msg.config) {
      applyFromConfig(msg.config);
      sendResponse(lastAppliedState);
      return true;
    }
    if (msg.type === "TOGGLE_SITE") {
      toggleCurrentSite();
      sendResponse({ ok: true });
      return true;
    }
  });
})();
