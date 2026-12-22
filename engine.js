// engine.js — Vespera v4.4 Pure-JS OKLCH Perceptual Color & O(N) CSS Diff Engine
// Shared by background.js (Service Worker via importScripts) and content.js (no DOM deps)
((root) => {
  "use strict";

  // v8: photo softening became opt-in (per-image filter layers cost real scroll FPS).
  // v7 profiles migrate their other settings intact but dimImages flips off once;
  // the popup checkbox turns it back on and v8+ profiles keep that explicit choice.
  const SCHEMA_VERSION = 8;

  const DEFAULTS = Object.freeze({
    schemaVersion: SCHEMA_VERSION,
    globalEnabled: true,
    listMode: "all",
    autoSkipDark: true,
    defaults: Object.freeze({
      mode: "smart",     // "smart" | "oled" | "palette" | "filter"
      bgTone: 0,         // -15 .. +15
      fgTone: 82,        // 70 .. 94 (%)
      warmth: 6,         // 0 .. 35 (%)
      dimImages: false,
      crispFonts: false,
      protectMedia: true,
      protectCanvas: false
    }),
    sites: Object.freeze({})
  });

  // Compact lookup for all 148 standard CSS named colors (0 <canvas> readbacks ever!)
  const NAMED_COLORS = {
    aliceblue:0xf0f8ff,antiquewhite:0xfaebd7,aqua:0x00ffff,aquamarine:0x7fffd4,azure:0xf0ffff,
    beige:0xf5f5dc,bisque:0xffe4c4,black:0x000000,blanchedalmond:0xffebcd,blue:0x0000ff,
    blueviolet:0x8a2be2,brown:0xa52a2a,burlywood:0xdeb887,cadetblue:0x5f9ea0,chartreuse:0x7fff00,
    chocolate:0xd2691e,coral:0xff7f50,cornflowerblue:0x6495ed,cornsilk:0xfff8dc,crimson:0xdc143c,
    cyan:0x00ffff,darkblue:0x00008b,darkcyan:0x008b8b,darkgoldenrod:0xb8860b,darkgray:0xa9a9a9,
    darkgreen:0x006400,darkgrey:0xa9a9a9,darkkhaki:0xbdb76b,darkmagenta:0x8b008b,darkolivegreen:0x556b2f,
    darkorange:0xff8c00,darkorchid:0x9932cc,darkred:0x8b0000,darksalmon:0xe9967a,darkseagreen:0x8fbc8f,
    darkslateblue:0x483d8b,darkslategray:0x2f4f4f,darkslategrey:0x2f4f4f,darkturquoise:0x00ced1,darkviolet:0x9400d3,
    deeppink:0xff1493,deepskyblue:0x00bfff,dimgray:0x696969,dimgrey:0x696969,dodgerblue:0x1e90ff,
    firebrick:0xb22222,floralwhite:0xfffaf0,forestgreen:0x228b22,fuchsia:0xff00ff,gainsboro:0xdcdcdc,
    ghostwhite:0xf8f8ff,gold:0xffd700,goldenrod:0xdaa520,gray:0x808080,green:0x008000,
    greenyellow:0xadff2f,grey:0x808080,honeydew:0xf0fff0,hotpink:0xff69b4,indianred:0xcd5c5c,
    indigo:0x4b0082,ivory:0xfffff0,khaki:0xf0e68c,lavender:0xe6e6fa,lavenderblush:0xfff0f5,
    lawngreen:0x7cfc00,lemonchiffon:0xfffacd,lightblue:0xadd8e6,lightcoral:0xf08080,lightcyan:0xe0ffff,
    lightgoldenrodyellow:0xfafad2,lightgray:0xd3d3d3,lightgreen:0x90ee90,lightgrey:0xd3d3d3,lightpink:0xffb6c1,
    lightsalmon:0xffa07a,lightseagreen:0x20b2aa,lightskyblue:0x87cefa,lightslategray:0x778899,lightslategrey:0x778899,
    lightsteelblue:0xb0c4de,lightyellow:0xffffe0,lime:0x00ff00,limegreen:0x32cd32,linen:0xfaf0e6,
    magenta:0xff00ff,maroon:0x800000,mediumaquamarine:0x66cdaa,mediumblue:0x0000cd,mediumorchid:0xba55d3,
    mediumpurple:0x9370db,mediumseagreen:0x3cb371,mediumslateblue:0x7b68ee,mediumspringgreen:0x00fa9a,mediumturquoise:0x48d1cc,
    mediumvioletred:0xc71585,midnightblue:0x191970,mintcream:0xf5fffa,mistyrose:0xffe4e1,moccasin:0xffe4b5,
    navajowhite:0xffdead,navy:0x000080,oldlace:0xfdf5e6,olive:0x808000,olivedrab:0x6b8e23,
    orange:0xffa500,orangered:0xff4500,orchid:0xda70d6,palegoldenrod:0xeee8aa,palegreen:0x98fb98,
    paleturquoise:0xafeeee,palevioletred:0xdb7093,papayawhip:0xffefd5,peachpuff:0xffdab9,peru:0xcd853f,
    pink:0xffc0cb,plum:0xdda0dd,powderblue:0xb0e0e6,purple:0x800080,rebeccapurple:0x663399,
    red:0xff0000,rosybrown:0xbc8f8f,royalblue:0x4169e1,saddlebrown:0x8b4513,salmon:0xfa8072,
    sandybrown:0xf4a460,seagreen:0x2e8b57,seashell:0xfff5ee,sienna:0xa0522d,silver:0xc0c0c0,
    skyblue:0x87ceeb,slateblue:0x6a5acd,slategray:0x708090,slategrey:0x708090,snow:0xfffafa,
    springgreen:0x00ff7f,steelblue:0x4682b4,tan:0xd2b48c,teal:0x008080,thistle:0xd8bfd8,
    tomato:0xff6347,turquoise:0x40e0d0,violet:0xee82ee,wheat:0xf5deb3,white:0xffffff,
    whitesmoke:0xf5f5f5,yellow:0xffff00,yellowgreen:0x9acd32,
    // System color keywords mapped cleanly for light-mode fallback
    canvas:0xffffff,window:0xffffff,field:0xffffff,buttonface:0xf0f0f0,
    canvastext:0x111111,windowtext:0x111111,fieldtext:0x111111,buttontext:0x111111,
    // CSS Color 4 system colors (LinkText etc.): resolve to their default web palette so
    // they get themed instead of silently passing through unparsed (dark-on-dark).
    linktext:0x0000ee,visitedtext:0x551a8b,activetext:0xff0000,marktext:0x000000,mark:0xffff00,
    buttonborder:0x767676
  };

  // Precomputed sRGB (0..255) -> linear LUT for ultra-fast Oklab conversion (zero Math.pow in hot loops!)
  const SRGB_TO_LIN = new Float64Array(256);
  for (let i = 0; i < 256; i++) {
    const v = i / 255;
    SRGB_TO_LIN[i] = v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  }

  function clamp(v, lo, hi) {
    return v < lo ? lo : v > hi ? hi : v;
  }

  function linToSrgb8(v) {
    if (v <= 0) return 0;
    if (v >= 1) return 255;
    const s = v <= 0.0031308 ? 12.92 * v : 1.055 * Math.pow(v, 1 / 2.4) - 0.055;
    return (s * 255 + 0.5) | 0;
  }

  // Direct-mapped rgb->Oklab memo: colours repeat across roles/shadows/pixel audits,
  // and each entry is a read-only triple, so sharing the array is safe.
  const OKLAB_SLOTS = 2048;
  const oklabSlotKeys = new Int32Array(OKLAB_SLOTS).fill(-1);
  const oklabSlotVals = new Array(OKLAB_SLOTS);

  function rgbToOklab(r, g, b) {
    const key = ((r & 255) << 16) | ((g & 255) << 8) | (b & 255);
    const slot = (Math.imul(key + 1, 2654435761) >>> 0) & (OKLAB_SLOTS - 1);
    if (oklabSlotKeys[slot] === key) return oklabSlotVals[slot];
    const lr = SRGB_TO_LIN[r & 255];
    const lg = SRGB_TO_LIN[g & 255];
    const lb = SRGB_TO_LIN[b & 255];
    const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
    const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
    const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
    const res = [
      0.2104542553 * l + 0.7936177850 * m - 0.0040720468 * s,
      1.9779984951 * l - 2.4285922050 * m + 0.4505937099 * s,
      0.0259040371 * l + 0.7827717662 * m - 0.8086757660 * s
    ];
    oklabSlotKeys[slot] = key;
    oklabSlotVals[slot] = res;
    return res;
  }

  function oklabToLinInto(L, a, b, out) {
    const l_ = L + 0.3963377774 * a + 0.2158037573 * b;
    const m_ = L - 0.1055613458 * a - 0.0638541728 * b;
    const s_ = L - 0.0894841775 * a - 1.2914855480 * b;
    const l = l_ * l_ * l_;
    const m = m_ * m_ * m_;
    const s = s_ * s_ * s_;
    out[0] = 4.0767416621 * l - 3.3077115913 * m + 0.2309699292 * s;
    out[1] = -1.2684380046 * l + 2.6097574011 * m - 0.3413193965 * s;
    out[2] = -0.0041960863 * l - 0.7034186147 * m + 1.7076147010 * s;
  }

  function oklabToLinRgb(L, a, b) {
    const out = new Array(3);
    oklabToLinInto(L, a, b, out);
    return out;
  }

  // Gamut-preserving OKLCH -> sRGB (scales chroma down without shifting lightness L or hue h)
  const linScratch = new Float64Array(3);
  function oklchToRgb(L, C, hRad) {
    L = clamp(L, 0, 1);
    if (L <= 0.0001) return [0, 0, 0];
    if (L >= 0.9999) return [255, 255, 255];
    if (C <= 0.0001) {
      oklabToLinInto(L, 0, 0, linScratch);
      return [linToSrgb8(linScratch[0]), linToSrgb8(linScratch[1]), linToSrgb8(linScratch[2])];
    }
    const cosH = Math.cos(hRad);
    const sinH = Math.sin(hRad);
    oklabToLinInto(L, C * cosH, C * sinH, linScratch);
    let lr = linScratch[0], lg = linScratch[1], lb = linScratch[2];
    if (lr >= -0.001 && lr <= 1.001 && lg >= -0.001 && lg <= 1.001 && lb >= -0.001 && lb <= 1.001) {
      return [linToSrgb8(lr), linToSrgb8(lg), linToSrgb8(lb)];
    }
    let lo = 0;
    let hi = C;
    for (let k = 0; k < 7; k++) {
      const mid = (lo + hi) * 0.5;
      oklabToLinInto(L, mid * cosH, mid * sinH, linScratch);
      const r = linScratch[0], g = linScratch[1], b = linScratch[2];
      if (r >= 0 && r <= 1 && g >= 0 && g <= 1 && b >= 0 && b <= 1) {
        lo = mid;
        lr = r; lg = g; lb = b;
      } else {
        hi = mid;
      }
    }
    return [linToSrgb8(lr), linToSrgb8(lg), linToSrgb8(lb)];
  }

  function oklabToRgb(L, a, b) {
    const C = Math.hypot(a, b);
    return oklchToRgb(L, C, C > 1e-6 ? Math.atan2(b, a) : 0);
  }

  function rgbToLum(r, g, b) {
    return 0.2126 * SRGB_TO_LIN[r & 255] + 0.7152 * SRGB_TO_LIN[g & 255] + 0.0722 * SRGB_TO_LIN[b & 255];
  }

  function rgbToHsl(r, g, b) {
    r /= 255; g /= 255; b /= 255;
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    const l = (max + min) * 0.5;
    if (max === min) return [0, 0, l];
    const d = max - min;
    const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    let h;
    if (max === r) h = (g - b) / d + (g < b ? 6 : 0);
    else if (max === g) h = (b - r) / d + 2;
    else h = (r - g) / d + 4;
    return [h / 6, s, l];
  }

  function hslToRgb(hDeg, sPct, lPct) {
    const h = (((hDeg % 360) + 360) % 360) / 60;
    const s = clamp(sPct, 0, 1);
    const l = clamp(lPct, 0, 1);
    const c = (1 - Math.abs(2 * l - 1)) * s;
    const x = c * (1 - Math.abs((h % 2) - 1));
    const m = l - c * 0.5;
    let r = 0, g = 0, b = 0;
    if (h < 1) { r = c; g = x; }
    else if (h < 2) { r = x; g = c; }
    else if (h < 3) { g = c; b = x; }
    else if (h < 4) { g = x; b = c; }
    else if (h < 5) { r = x; b = c; }
    else { r = c; b = x; }
    return [((r + m) * 255 + 0.5) | 0, ((g + m) * 255 + 0.5) | 0, ((b + m) * 255 + 0.5) | 0];
  }

  function rgbToHex(r, g, b) {
    return "#" + ((1 << 24) | ((r & 255) << 16) | ((g & 255) << 8) | (b & 255)).toString(16).slice(1);
  }

  function fnv1a(str, seed = 0x811c9dc5) {
    let h = seed >>> 0;
    for (let i = 0; i < str.length; i++) {
      h ^= str.charCodeAt(i);
      h = Math.imul(h, 0x01000193) >>> 0;
    }
    return h >>> 0;
  }

  // ---------- Perceptually Calibrated OKLCH Palette Tokens ----------

  function computeTokens(settings) {
    const s = settings || DEFAULTS.defaults;
    // Settings arrive from storage/IPC: a non-finite or unknown value must fall back
    // to the default instead of propagating NaN into every derived colour (#000000).
    const numOr = (v, dflt) => {
      const n = (typeof v === "number" || (typeof v === "string" && v.trim() !== "")) ? Number(v) : NaN;
      return Number.isFinite(n) ? n : dflt;
    };
    const mode = ["smart", "oled", "palette", "filter"].includes(s.mode) ? s.mode : "smart";
    const isOled = mode === "oled";
    const bgTone = clamp(numOr(s.bgTone, 0), -15, 15);
    const bgShift = bgTone * 0.0042;
    const fgTone = clamp(numOr(s.fgTone, 82), 70, 94);
    const warmthPct = clamp(numOr(s.warmth, 6), 0, 35);
    const warmth = warmthPct / 100;

    // Neutral slate (258 deg) gently rotating to warm paper-charcoal (76 deg) when warmth rises
    const wMix = warmth > 0.08 ? clamp((warmth - 0.08) / 0.27, 0, 1) : 0;
    const bgRad = (wMix > 0 ? 76 : 258) * (Math.PI / 180);
    const bgC = wMix > 0
      ? (isOled ? 0.005 : 0.008) + wMix * 0.011
      : (isOled ? 0.005 : 0.009) * (1 - clamp(warmth / 0.09, 0, 0.72));

    const fgRad = (warmth > 0.07 ? 80 : 254) * (Math.PI / 180);
    const fgC = warmth > 0.07 ? clamp((warmth - 0.05) * 0.055, 0.004, 0.019) : 0.005;

    // Monotonic perceptual elevation in Oklab L: base < well < elev < control < border
    // Cards sit barely above the canvas (native dark UIs separate with a 1px ring, not a lift);
    // borders stay a fixed perceptual step above the card tier so rings never vanish.
    const baseL = isOled
      ? clamp(0.162 + bgShift * 0.8, 0.0, 0.24)
      : clamp(0.226 + bgShift, 0.145, 0.31);
    const wellL = clamp(baseL + (isOled ? 0.014 : 0.012), 0.12, 0.34);
    const elevL = clamp(baseL + 0.020, 0.16, 0.37);
    const ctrlL = clamp(elevL + 0.030, 0.22, 0.42);
    const borderL = clamp(elevL + (isOled ? 0.145 : 0.105), 0.30, 0.46);

    // Text lightness follows fgTone but starts high: 82% default -> Oklab L=0.94 (~16:1 on #0d0e0e)
    const fgTopL = clamp(0.89 + ((fgTone - 70) / 24) * 0.12, 0.86, 0.965);
    // Floor muted ink by WCAG bound against the brightest tier it renders on (elevL):
    // at fgTone 70 + bgTone +15 the flat 0.58 floor fell to 3.34:1. elevL+0.40 keeps
    // >=4.5:1 there while staying visibly below fgTopL. Default fgTone 82 is unaffected
    // (fgTopL 0.95 - 0.29 = 0.66 > elevL+0.40 = 0.646).
    const fgMutedL = clamp(Math.max(fgTopL - 0.29, elevL + 0.40), elevL + 0.12, Math.min(0.72, fgTopL - 0.12));

    const [baseR, baseG, baseB] = oklchToRgb(baseL, bgC, bgRad);
    const [wellR, wellG, wellB] = oklchToRgb(wellL, bgC, bgRad);
    const [elevR, elevG, elevB] = oklchToRgb(elevL, bgC, bgRad);
    const [bdR, bdG, bdB] = oklchToRgb(borderL, bgC * 1.15, bgRad);
    const [fgR, fgG, fgB] = oklchToRgb(fgTopL, fgC, fgRad);
    const [mutR, mutG, mutB] = oklchToRgb(fgMutedL, fgC * 0.85, fgRad);

    return {
      mode,
      isOled,
      baseL, wellL, elevL, ctrlL, borderL,
      fgTopL, fgMutedL,
      bgRad, bgC, fgRad, fgC,
      baseR, baseG, baseB,
      wellR, wellG, wellB,
      elevR, elevG, elevB,
      fgR, fgG, fgB,
      baseHex: rgbToHex(baseR, baseG, baseB),
      wellHex: rgbToHex(wellR, wellG, wellB),
      elevHex: rgbToHex(elevR, elevG, elevB),
      borderHex: rgbToHex(bdR, bdG, bdB),
      fgHex: rgbToHex(fgR, fgG, fgB),
      fgMutedHex: rgbToHex(mutR, mutG, mutB),
      surfaceBase: `rgb(${baseR},${baseG},${baseB})`,
      surfaceWell: `rgb(${wellR},${wellG},${wellB})`,
      surfaceElevated: `rgb(${elevR},${elevG},${elevB})`,
      border: `rgb(${bdR},${bdG},${bdB})`,
      fgPrimary: `rgb(${fgR},${fgG},${fgB})`,
      fgMuted: `rgb(${mutR},${mutG},${mutB})`,
      cacheKey: `${mode}|${bgTone}|${fgTone}|${warmthPct}`
    };
  }

  // ---------- Pure-JS CSS Color 3/4/5 Parser (Zero <canvas>!) ----------

  const parseCache = new Map();

  const HEXVAL = new Uint8Array(128).fill(255);
  for (let i = 0; i < 10; i++) HEXVAL[48 + i] = i;
  for (let i = 0; i < 6; i++) { HEXVAL[97 + i] = 10 + i; HEXVAL[65 + i] = 10 + i; }
  function hexByte(str, i) {
    const a = str.charCodeAt(i), b = str.charCodeAt(i + 1);
    if (a > 127 || b > 127) return -1;
    const va = HEXVAL[a], vb = HEXVAL[b];
    return va === 255 || vb === 255 ? -1 : (va << 4) | vb;
  }

  // Case-insensitive fn-name match without slice+toLowerCase (ASCII names only).
  function fnEq(str, len, name) {
    if (len !== name.length) return false;
    for (let i = 0; i < len; i++) {
      if ((str.charCodeAt(i) | 32) !== name.charCodeAt(i)) return false;
    }
    return true;
  }

  function isTransparentKw(str) {
    if (!str) return false;
    const low = str.trim().toLowerCase();
    return low === "transparent" || low === "rgba(0, 0, 0, 0)" || low === "rgba(0,0,0,0)" || low === "rgb(0 0 0 / 0)" || low === "#0000" || low === "#00000000";
  }

  function splitTopCommas(str) {
    const out = [];
    let depth = 0;
    let start = 0;
    for (let i = 0; i < str.length; i++) {
      const c = str.charCodeAt(i);
      if (c === 40) depth++;
      else if (c === 41) { if (depth > 0) depth--; }
      else if (c === 44 && depth === 0) {
        out.push(str.slice(start, i).trim());
        start = i + 1;
      }
    }
    out.push(str.slice(start).trim());
    return out;
  }

  function splitTopSpaces(str) {
    const out = [];
    let depth = 0;
    let start = -1;
    for (let i = 0; i < str.length; i++) {
      const c = str.charCodeAt(i);
      if (c === 40) { if (start === -1) start = i; depth++; }
      else if (c === 41) { if (depth > 0) depth--; }
      else if (depth === 0 && (c <= 32 || c === 44)) {
        if (start !== -1) { out.push(str.slice(start, i)); start = -1; }
      } else if (start === -1) {
        start = i;
      }
    }
    if (start !== -1) out.push(str.slice(start));
    return out;
  }

  function findTopSlash(str) {
    let depth = 0;
    for (let i = 0; i < str.length; i++) {
      const c = str.charCodeAt(i);
      if (c === 40) depth++;
      else if (c === 41) { if (depth > 0) depth--; }
      else if (c === 47 && depth === 0) return i;
    }
    return -1;
  }

  function parseAngleDeg(tok) {
    if (!tok) return NaN;
    const s = tok.trim().toLowerCase();
    if (s === "none") return 0;
    const n = parseFloat(s);
    if (Number.isNaN(n)) return NaN;
    if (s.endsWith("rad")) return n * (180 / Math.PI);
    if (s.endsWith("turn")) return n * 360;
    if (s.endsWith("grad")) return n * 0.9;
    return n;
  }

  function parseAlpha(tok) {
    if (!tok) return { a: 1, expr: null };
    const s = tok.trim();
    if (!s || s === "none") return { a: 1, expr: null };
    if (s.includes("var(") || s.includes("calc(")) return { a: 1, expr: s };
    if (s.endsWith("%")) {
      const n = parseFloat(s);
      return { a: Number.isNaN(n) ? 1 : clamp(n / 100, 0, 1), expr: null };
    }
    const n = parseFloat(s);
    return { a: Number.isNaN(n) ? 1 : clamp(n, 0, 1), expr: null };
  }

  function parseNum(tok, pctScale) {
    if (!tok) return NaN;
    // Bounds instead of trim(): parseFloat skips leading space itself, and the
    // trailing bound only decides the "%" test — identical results, no allocation.
    // (A non-ASCII edge could be a Unicode space trim() would eat: keep the old path.)
    if (tok.charCodeAt(0) > 127 || tok.charCodeAt(tok.length - 1) > 127) {
      const s2 = tok.trim();
      if (s2 === "none") return 0;
      const n2 = parseFloat(s2);
      return Number.isNaN(n2) ? NaN : (s2.endsWith("%") ? (n2 / 100) * pctScale : n2);
    }
    let s = 0, e = tok.length;
    while (s < e && tok.charCodeAt(s) <= 32) s++;
    while (e > s && tok.charCodeAt(e - 1) <= 32) e--;
    if (e - s === 4 && tok.charCodeAt(s) === 110 && tok.charCodeAt(s + 1) === 111 && tok.charCodeAt(s + 2) === 110 && tok.charCodeAt(s + 3) === 101) return 0;
    const n = parseFloat(tok);
    if (Number.isNaN(n)) return NaN;
    return e > s && tok.charCodeAt(e - 1) === 37 ? (n / 100) * pctScale : n;
  }

  // CIE Lab (D50) -> linear sRGB (D65 via Bradford adaptation) for CSS Color 4 lab()/lch()
  function cieLabToRgb(L, a, b) {
    const fy = (L + 16) / 116;
    const fx = a / 500 + fy;
    const fz = fy - b / 200;
    const e = 216 / 24389;
    const k = 24389 / 27;
    const xr = fx * fx * fx > e ? fx * fx * fx : (116 * fx - 16) / k;
    const yr = L > k * e ? fy * fy * fy : L / k;
    const zr = fz * fz * fz > e ? fz * fz * fz : (116 * fz - 16) / k;
    // D50 white
    const X = xr * 0.9642956764;
    const Y = yr * 1.0;
    const Z = zr * 0.8251046025;
    // D50 -> D65 -> linear sRGB combined matrix
    const lr =  3.1338561 * X - 1.6168667 * Y - 0.4906146 * Z;
    const lg = -0.9787684 * X + 1.9161415 * Y + 0.0334540 * Z;
    const lb =  0.0719453 * X - 0.2289914 * Y + 1.4052427 * Z;
    return [linToSrgb8(lr), linToSrgb8(lg), linToSrgb8(lb)];
  }

  function parseColor(raw) {
    if (!raw) return null;
    const str = raw.trim();
    if (!str || str.length > 160) return null;

    const hit = parseCache.get(str);
    if (hit !== undefined) return hit;

    let res = null;
    const c0 = str.charCodeAt(0);

    if (c0 === 35) { // '#'
      const len = str.length;
      if (len === 4 || len === 5) {
        const c1 = str.charCodeAt(1), c2 = str.charCodeAt(2), c3 = str.charCodeAt(3);
        const c4 = len === 5 ? str.charCodeAt(4) : 48;
        if (c1 < 128 && c2 < 128 && c3 < 128 && c4 < 128) {
          const v1 = HEXVAL[c1], v2 = HEXVAL[c2], v3 = HEXVAL[c3], v4 = HEXVAL[c4];
          if (v1 !== 255 && v2 !== 255 && v3 !== 255 && v4 !== 255) {
            res = {
              r: (v1 << 4) | v1, g: (v2 << 4) | v2, b: (v3 << 4) | v3,
              a: len === 5 ? ((v4 << 4) | v4) / 255 : 1, alphaExpr: null
            };
          }
        }
      } else if (len === 7 || len === 9) {
        const r = hexByte(str, 1), g = hexByte(str, 3), b = hexByte(str, 5);
        const a = len === 9 ? hexByte(str, 7) : 255;
        if (r >= 0 && g >= 0 && b >= 0 && a >= 0) {
          res = { r, g, b, a: len === 9 ? a / 255 : 1, alphaExpr: null };
        }
      }
    } else if (str.charCodeAt(str.length - 1) === 41) { // ends with ')'
      const paren = str.indexOf("(");
      if (paren > 1) {
        const fnIsRgb = fnEq(str, paren, "rgb") || fnEq(str, paren, "rgba");
        const fnIsLab = fnEq(str, paren, "lab");
        const inner = str.slice(paren + 1, -1).trim();

        if (fnIsRgb) {
          const sl = findTopSlash(inner);
          let parts, alphaTok = "";
          if (sl !== -1) {
            parts = splitTopSpaces(inner.slice(0, sl));
            alphaTok = inner.slice(sl + 1);
          } else {
            parts = inner.includes(",") ? splitTopCommas(inner) : splitTopSpaces(inner);
            if (parts.length === 4) { alphaTok = parts[3]; parts = parts.slice(0, 3); }
          }
          if (parts.length === 3 && !parts[0].includes("var(") && !parts[1].includes("var(") && !parts[2].includes("var(")) {
            const r = parseNum(parts[0], 255);
            const g = parseNum(parts[1], 255);
            const b = parseNum(parts[2], 255);
            if (!Number.isNaN(r) && !Number.isNaN(g) && !Number.isNaN(b)) {
              const al = parseAlpha(alphaTok);
              res = { r: clamp(Math.round(r), 0, 255), g: clamp(Math.round(g), 0, 255), b: clamp(Math.round(b), 0, 255), a: al.a, alphaExpr: al.expr };
            }
          }
        } else if (fnEq(str, paren, "hsl") || fnEq(str, paren, "hsla")) {
          const sl = findTopSlash(inner);
          let parts, alphaTok = "";
          if (sl !== -1) {
            parts = splitTopSpaces(inner.slice(0, sl));
            alphaTok = inner.slice(sl + 1);
          } else {
            parts = inner.includes(",") ? splitTopCommas(inner) : splitTopSpaces(inner);
            if (parts.length === 4) { alphaTok = parts[3]; parts = parts.slice(0, 3); }
          }
          if (parts.length === 3 && !parts[0].includes("var(")) {
            const h = parseAngleDeg(parts[0]);
            const s = parseNum(parts[1], 1);
            const l = parseNum(parts[2], 1);
            if (!Number.isNaN(h) && !Number.isNaN(s) && !Number.isNaN(l)) {
              const [r, g, b] = hslToRgb(h, parts[1].includes("%") ? s : s / 100, parts[2].includes("%") ? l : l / 100);
              const al = parseAlpha(alphaTok);
              res = { r, g, b, a: al.a, alphaExpr: al.expr };
            }
          }
        } else if (fnEq(str, paren, "hwb")) {
          const sl = findTopSlash(inner);
          const parts = splitTopSpaces(sl !== -1 ? inner.slice(0, sl) : inner);
          if (parts.length === 3) {
            const h = parseAngleDeg(parts[0]);
            let w = parseNum(parts[1], 1);
            let bl = parseNum(parts[2], 1);
            if (!parts[1].includes("%")) w /= 100;
            if (!parts[2].includes("%")) bl /= 100;
            if (!Number.isNaN(h) && !Number.isNaN(w) && !Number.isNaN(bl)) {
              let r, g, b;
              if (w + bl >= 1) {
                const gray = Math.round((w / (w + bl)) * 255);
                r = g = b = gray;
              } else {
                const [pr, pg, pb] = hslToRgb(h, 1, 0.5);
                const k = 1 - w - bl;
                r = Math.round(pr * k + w * 255);
                g = Math.round(pg * k + w * 255);
                b = Math.round(pb * k + w * 255);
              }
              const al = parseAlpha(sl !== -1 ? inner.slice(sl + 1) : "");
              res = { r, g, b, a: al.a, alphaExpr: al.expr };
            }
          }
        } else if (fnEq(str, paren, "oklch")) {
          const sl = findTopSlash(inner);
          const parts = splitTopSpaces(sl !== -1 ? inner.slice(0, sl) : inner);
          if (parts.length === 3 && !parts[0].includes("var(")) {
            const L = parseNum(parts[0], 1);
            const C = parseNum(parts[1], 0.4);
            const h = parseAngleDeg(parts[2]);
            if (!Number.isNaN(L) && !Number.isNaN(C) && !Number.isNaN(h)) {
              const [r, g, b] = oklchToRgb(L, Math.max(0, C), h * (Math.PI / 180));
              const al = parseAlpha(sl !== -1 ? inner.slice(sl + 1) : "");
              res = { r, g, b, a: al.a, alphaExpr: al.expr };
            }
          }
        } else if (fnEq(str, paren, "oklab")) {
          const sl = findTopSlash(inner);
          const parts = splitTopSpaces(sl !== -1 ? inner.slice(0, sl) : inner);
          if (parts.length === 3 && !parts[0].includes("var(")) {
            const L = parseNum(parts[0], 1);
            const a = parseNum(parts[1], 0.4);
            const b = parseNum(parts[2], 0.4);
            if (!Number.isNaN(L) && !Number.isNaN(a) && !Number.isNaN(b)) {
              const [r, g, b8] = oklabToRgb(L, a, b);
              const al = parseAlpha(sl !== -1 ? inner.slice(sl + 1) : "");
              res = { r, g, b: b8, a: al.a, alphaExpr: al.expr };
            }
          }
        } else if (fnIsLab || fnEq(str, paren, "lch")) {
          const sl = findTopSlash(inner);
          const parts = splitTopSpaces(sl !== -1 ? inner.slice(0, sl) : inner);
          if (parts.length === 3 && !parts[0].includes("var(")) {
            const L = parseNum(parts[0], 100);
            let a, b;
            if (fnIsLab) {
              a = parseNum(parts[1], 125);
              b = parseNum(parts[2], 125);
            } else {
              const C = parseNum(parts[1], 150);
              const h = parseAngleDeg(parts[2]) * (Math.PI / 180);
              a = C * Math.cos(h);
              b = C * Math.sin(h);
            }
            if (!Number.isNaN(L) && !Number.isNaN(a) && !Number.isNaN(b)) {
              const [r, g, b8] = cieLabToRgb(L, a, b);
              const al = parseAlpha(sl !== -1 ? inner.slice(sl + 1) : "");
              res = { r, g, b: b8, a: al.a, alphaExpr: al.expr };
            }
          }
        } else if (fnEq(str, paren, "color")) {
          const sl = findTopSlash(inner);
          const parts = splitTopSpaces(sl !== -1 ? inner.slice(0, sl) : inner);
          if (parts.length === 4) {
            const space = parts[0].toLowerCase();
            const v1 = parseNum(parts[1], 1);
            const v2 = parseNum(parts[2], 1);
            const v3 = parseNum(parts[3], 1);
            if (!Number.isNaN(v1) && !Number.isNaN(v2) && !Number.isNaN(v3)) {
              let r, g, b;
              if (space === "srgb") {
                r = clamp(Math.round(v1 * 255), 0, 255);
                g = clamp(Math.round(v2 * 255), 0, 255);
                b = clamp(Math.round(v3 * 255), 0, 255);
              } else if (space === "srgb-linear") {
                r = linToSrgb8(v1); g = linToSrgb8(v2); b = linToSrgb8(v3);
              } else if (space === "display-p3") {
                const toLin = (x) => x <= 0.04045 ? x / 12.92 : Math.pow((x + 0.055) / 1.055, 2.4);
                const pr = toLin(v1), pg = toLin(v2), pb = toLin(v3);
                r = linToSrgb8(1.2249401 * pr - 0.2246987 * pg - 0.0002414 * pb);
                g = linToSrgb8(-0.0420569 * pr + 1.0419904 * pg + 0.0000665 * pb);
                b = linToSrgb8(-0.0196376 * pr - 0.0786361 * pg + 1.0982737 * pb);
              }
              if (r !== undefined) {
                const al = parseAlpha(sl !== -1 ? inner.slice(sl + 1) : "");
                res = { r, g, b, a: al.a, alphaExpr: al.expr };
              }
            }
          }
        } else if (fnEq(str, paren, "light-dark")) {
          const segs = splitTopCommas(inner);
          if (segs.length === 2 && !segs[1].includes("var(")) {
            res = isTransparentKw(segs[1])
              ? { r: 0, g: 0, b: 0, a: 0, alphaExpr: null }
              : parseColor(segs[1]);
          }
        } else if (fnEq(str, paren, "color-mix")) {
          const segs = splitTopCommas(inner);
          if (segs.length === 3 && !inner.includes("var(") && !/currentcolor/i.test(inner)) {
            const parseStopColor = (tk) => isTransparentKw(tk) ? { r: 0, g: 0, b: 0, a: 0, alphaExpr: null } : parseColor(tk);
            const parseStop = (seg) => {
              const tks = splitTopSpaces(seg);
              if (tks.length === 1) return { c: parseStopColor(tks[0]), p: null };
              if (tks.length === 2) {
                if (tks[1].endsWith("%")) return { c: parseStopColor(tks[0]), p: parseFloat(tks[1]) / 100 };
                if (tks[0].endsWith("%")) return { c: parseStopColor(tks[1]), p: parseFloat(tks[0]) / 100 };
              }
              return null;
            };
            const s1 = parseStop(segs[1]);
            const s2 = parseStop(segs[2]);
            if (s1 && s2 && s1.c && s2.c) {
              let p1 = s1.p, p2 = s2.p;
              if (p1 == null && p2 == null) { p1 = 0.5; p2 = 0.5; }
              else if (p1 == null) p1 = clamp(1 - p2, 0, 1);
              else if (p2 == null) p2 = clamp(1 - p1, 0, 1);
              const sum = p1 + p2;
              if (sum > 0) {
                const alphaMul = sum < 1 ? sum : 1;
                const w1 = p1 / sum, w2 = p2 / sum;
                const a1 = s1.c.a, a2 = s2.c.a;
                const outA = (w1 * a1 + w2 * a2) * alphaMul;
                if (outA < 0.001) {
                  res = { r: 0, g: 0, b: 0, a: 0, alphaExpr: null };
                } else {
                  const [L1, oa1, ob1] = rgbToOklab(s1.c.r, s1.c.g, s1.c.b);
                  const [L2, oa2, ob2] = rgbToOklab(s2.c.r, s2.c.g, s2.c.b);
                  const pm = w1 * a1 + w2 * a2;
                  const L = (L1 * w1 * a1 + L2 * w2 * a2) / pm;
                  const oa = (oa1 * w1 * a1 + oa2 * w2 * a2) / pm;
                  const ob = (ob1 * w1 * a1 + ob2 * w2 * a2) / pm;
                  const [r, g, b] = oklabToRgb(L, oa, ob);
                  res = { r, g, b, a: clamp(outA, 0, 1), alphaExpr: null };
                }
              }
            }
          }
        }
      }
    } else {
      const low = str.toLowerCase();
      const hex = NAMED_COLORS[low];
      if (hex !== undefined) {
        res = { r: (hex >> 16) & 255, g: (hex >> 8) & 255, b: hex & 255, a: 1, alphaExpr: null };
      }
    }

    if (parseCache.size > 1200) {
      // Evict the oldest quarter instead of clearing all: a clear-all at the cap
      // thrashes every repeating colour once the working set passes ~1200 entries.
      let drop = 300;
      for (const k of parseCache.keys()) { parseCache.delete(k); if (--drop <= 0) break; }
    }
    parseCache.set(str, res);
    return res;
  }

  function formatRgb(r, g, b, a, alphaExpr) {
    if (alphaExpr) return `rgb(${r} ${g} ${b}/${alphaExpr})`;
    if (a < 0.996) return `rgba(${r},${g},${b},${Number(a.toFixed(3))})`;
    return rgbToHex(r, g, b);
  }

  // ---------- OKLCH Perceptual Color Transformer (Memoized per palette -> 15x faster emit!) ----------

  let xformCacheKey = "";
  // One Map per (role x preserveCascade x inGradient) combo for the four known roles:
  // the cache key is then the raw colour alone (no template-string key per call).
  // Unknown roles keep the legacy composite key in a fallback Map. Entries are a pure
  // memo of transformColorUncached, so splitting/evicting them cannot change output.
  const XF_EVICT_AT = 1024, XF_EVICT_N = 256;
  const xfMaps = [];
  for (let i = 0; i < 16; i++) xfMaps.push(new Map());
  const xfFallback = new Map();
  function xfEvict(map) {
    if (map.size <= XF_EVICT_AT) return;
    let drop = XF_EVICT_N;
    for (const k of map.keys()) { map.delete(k); if (--drop <= 0) break; }
  }

  function transformColor(raw, role, tokens, preserveCascade = false, inGradient = false) {
    if (!raw) return null;
    if (xformCacheKey !== tokens.cacheKey) {
      for (let i = 0; i < xfMaps.length; i++) xfMaps[i].clear();
      xfFallback.clear();
      xformCacheKey = tokens.cacheKey;
    }
    const flagBits = (preserveCascade ? 2 : 0) + (inGradient ? 1 : 0);
    let cache;
    if (role === "bg") cache = xfMaps[flagBits];
    else if (role === "bg-canvas") cache = xfMaps[4 + flagBits];
    else if (role === "fg") cache = xfMaps[8 + flagBits];
    else if (role === "border") cache = xfMaps[12 + flagBits];
    else cache = xfFallback;
    const key = cache === xfFallback ? `${role[0]}${role.length}${preserveCascade ? 1 : 0}${inGradient ? 1 : 0}:${raw}` : raw;
    const hit = cache.get(key);
    if (hit !== undefined) return hit;

    const out = transformColorUncached(raw, role, tokens, preserveCascade, inGradient);
    if (cache.size > XF_EVICT_AT) xfEvict(cache);
    cache.set(key, out);
    return out;
  }

  function transformColorUncached(raw, role, tokens, preserveCascade, inGradient) {
    // isTransparentKw only matches strings <=16 chars after trim; skip the trim+lower
    // for longer unpadded input (padded input still takes the full check).
    if ((raw.length <= 16 || raw.charCodeAt(0) <= 32 || raw.charCodeAt(0) > 127 || raw.charCodeAt(raw.length - 1) <= 32 || raw.charCodeAt(raw.length - 1) > 127) && isTransparentKw(raw)) {
      if (inGradient) return `rgba(${tokens.elevR},${tokens.elevG},${tokens.elevB},0)`;
      return preserveCascade ? "transparent" : null;
    }

    const c = parseColor(raw);
    if (!c) return null;

    if (c.a < 0.015 && !c.alphaExpr) {
      // Zero-alpha white fade stops (rgba(255,255,255,0)) -> match dark card so carousel fades have NO milky halo!
      if (inGradient && (c.r > 180 || c.g > 180 || c.b > 180)) {
        return `rgba(${tokens.elevR},${tokens.elevG},${tokens.elevB},0)`;
      }
      return preserveCascade ? "transparent" : null;
    }

    const [L, oa, ob] = rgbToOklab(c.r, c.g, c.b);
    const C = Math.hypot(oa, ob);
    const hRad = C > 1e-6 ? Math.atan2(ob, oa) : 0;

    if (role === "bg" || role === "bg-canvas") {
      // Preserve subtle white glass/hover highlights (`rgba(255,255,255,0.04..0.16)`) instead of crushing them invisible
      if (!inGradient && !c.alphaExpr && c.a <= 0.16 && L >= 0.85 && C < 0.03) {
        return `rgba(255,255,255,${Number(clamp(c.a * 0.65, 0.03, 0.11).toFixed(3))})`;
      }
      // Translucent dark overlays (hovers/divider scrims `rgba(0,0,0,0.04..0.12)`) composite
      // INVISIBLY on an already-dark surface (ratio ~1.0): flip to a white highlight at the
      // same perceptual weight so hover/focus states stay visible. Stronger scrims (>=0.3)
      // stay dark — they already read as dimming on dark.
      if (!inGradient && !c.alphaExpr && c.a >= 0.02 && c.a <= 0.16 && L <= 0.10 && C < 0.03) {
        return `rgba(255,255,255,${Number(clamp(c.a * 0.85, 0.04, 0.12).toFixed(3))})`;
      }
      // Gradient scrims/veils over an unknown backdrop (QA: black scrim .45 over a light
      // photo measured 3.35:1, translucent white veil over a brand bar 1.25:1): black
      // scrim stops keep their hue but their alpha is strengthened so even a white
      // backdrop composites dark enough for light ink (alpha 0 fade ends are left alone).
      // Translucent near-white veil stops keep their original light veil instead of being
      // crushed to a dark tint at the same alpha: a veil's contrast relationship is with
      // the ink the backdrop pairing chooses (the content audit restores dark ink over
      // bright brand backdrops), and crushing it made that pairing measure 1.25:1.
      if (inGradient && !c.alphaExpr && c.a >= 0.015 && c.a < 0.98 && L >= 0.85 && C < 0.03) {
        return formatRgb(c.r, c.g, c.b, c.a, c.alphaExpr);
      }
      if (inGradient && !c.alphaExpr && c.a >= 0.25 && c.a < 0.98 && L <= 0.10 && C < 0.03) {
        return `rgba(0,0,0,${Number(clamp(1 - (1 - c.a) * 0.45, 0.68, 0.94).toFixed(3))})`;
      }
      // Translucent tint fills (data bars, chips, 5-20% washes) keep their alpha but lose
      // most of their authored weight once the backdrop flips from white to a dark surface:
      // an 18%-alpha green score bar composites to rgb(26,50,35) on a rgb(32,33,34) card —
      // a 0.045 Oklab L step at 1.17:1 — while on white it was a 0.090 step (measured from
      // the kimovil comparison F12 dump). Per-colour conversion never sees the composite, so
      // the veil thins out exactly as much as the backdrop darkens. Re-derive the stop's
      // lightness so the composite over the dark surface carries the SAME Oklab L delta it
      // carried over white. Hue and alpha stay authored, so stacking, translucency and
      // gradient ramps keep working; only the density of the veil is rebuilt.
      if (!c.alphaExpr && c.a >= 0.015 && c.a < 0.35 && L > tokens.elevL + 0.02) {
        const dL = 1 - rgbToOklab(
          c.a * c.r + (1 - c.a) * 255,
          c.a * c.g + (1 - c.a) * 255,
          c.a * c.b + (1 - c.a) * 255
        )[0];
        if (dL >= 0.03) {
          const targetL = clamp(tokens.elevL + dL, 0, 0.60);
          const curL = rgbToOklab(
            c.a * c.r + (1 - c.a) * tokens.elevR,
            c.a * c.g + (1 - c.a) * tokens.elevG,
            c.a * c.b + (1 - c.a) * tokens.elevB
          )[0];
          // Idempotent: the compile pass and the guard pass both run over the same
          // declaration, so a fill that already carries the weight must stay put.
          if (curL >= targetL - 0.012) return null;
          const veilC = Math.min(C, 0.16);
          let lo = 0, hi = 0.97;
          for (let i = 0; i < 10; i++) {
            const mid = (lo + hi) * 0.5;
            const [mr, mg, mb] = oklchToRgb(mid, veilC, hRad);
            const cl = rgbToOklab(
              c.a * mr + (1 - c.a) * tokens.elevR,
              c.a * mg + (1 - c.a) * tokens.elevG,
              c.a * mb + (1 - c.a) * tokens.elevB
            )[0];
            if (cl < targetL) lo = mid; else hi = mid;
          }
          const [r, g, b] = oklchToRgb(hi, veilC, hRad);
          return formatRgb(r, g, b, c.a, null);
        }
      }
      // Preserve genuinely dark surfaces & rich brand buttons (#5d3ebc purple, #1d4ed8 blue, #1e293b dark).
      // L 0.64 is the cut: below it the colour is a button/chip and reads fine as-is, above it a
      // saturated fill is a page-wide slab (orange hero band, yellow ribbon) that must go dark.
      if (L < 0.50 || (L < 0.64 && C >= 0.115)) {
        // Gradient stops get no brand protection: a saturated stop too bright for light
        // text (white ratio < ~4.5, i.e. luminance > 0.183) is darkened in-hue instead of
        // passing through verbatim. Solid fills keep the preservation below (T20/buttons).
        if (inGradient && L >= 0.50 && C >= 0.115 && rgbToLum(c.r, c.g, c.b) > 0.183) {
          const [r, g, b] = oklchToRgb(clamp(L * 0.66, 0.36, 0.52), Math.min(C, 0.20), hRad);
          return formatRgb(r, g, b, c.a, c.alphaExpr);
        }
        // Calm overly glaring neon brand badges (e.g. bright #00e676 / #facc15) while keeping Trendyol #ff6000 vibrant
        if (L >= 0.68 && C >= 0.165) {
          const [r, g, b] = oklchToRgb(Math.min(L - 0.035, 0.65), Math.min(C, 0.175), hRad);
          return formatRgb(r, g, b, c.a, c.alphaExpr);
        }
        return preserveCascade ? formatRgb(c.r, c.g, c.b, c.a, c.alphaExpr) : null;
      }

      // Bright saturated fills (orange gradient band #f07d00, #facc15 yellow ribbon, #86efac lime pill).
      // Primary brand fills (#ff6000 Trendyol orange, #00e676 neon green) are NOT page slabs:
      // keep vivid brand colors at their own lightness. Non-brand saturated fills used to be
      // crushed to a near-neutral dark tint (C*0.075 at elevL+0.04): that erased data-viz
      // fills entirely (a #22c55e score bar measured rgb(37,44,39) on a rgb(32,33,34) card,
      // ~1.1:1 — silik/koyu leke). Same legibility bound as the gradient-brand branch below:
      // when light ink cannot read the fill (lum > 0.183) darken IN-HUE into the legible band,
      // otherwise pass the colour through verbatim. Hue survives, so bars/badges stay readable
      // as data; white text on the darkened fill still clears ~4.5:1 (lum <= ~0.20 by construction).
      // inGradient stops need an explicit emit (no preserve flag reaches this branch).
      if (C >= 0.105 && L >= 0.64) {
        const isBrandVivid = c.r >= 200 && c.r > c.g + 60 && c.g < 160 && c.b < 96;
        if (!isBrandVivid && (C <= 0.205 || L >= 0.80)) {
          if (rgbToLum(c.r, c.g, c.b) <= 0.183) return formatRgb(c.r, c.g, c.b, c.a, c.alphaExpr);
          const [r, g, b] = oklchToRgb(clamp(L * 0.66, 0.36, 0.52), Math.min(C, 0.20), hRad);
          return formatRgb(r, g, b, c.a, c.alphaExpr);
        }
        // Vivid brand gradient stops (#ff6000/#ff8a00 measured 2.36:1 under white text):
        // keep the hue, drop lightness into the legible-for-light-text band. Solid brand
        // fills (buttons, T20) still pass through verbatim just below.
        if (isBrandVivid && inGradient) {
          const [r, g, b] = oklchToRgb(clamp(L * 0.66, 0.36, 0.52), Math.min(C, 0.20), hRad);
          return formatRgb(r, g, b, c.a, c.alphaExpr);
        }
        // Solid vivid fills emitted WITHOUT cascade preservation (content-guard path,
        // preserveCascade=false) carry no author fg pairing: the fg transform lifts
        // dark ink to the bright band, and bright-on-vivid measures ~2.5-3:1 (HN
        // #ff6600 bar). Same legibility bound as gradient stops above: when light
        // ink cannot read the fill (lum > 0.183) darken in-hue instead of verbatim.
        // Cascade-preserved fills (T20 #ff6000 buttons) keep strict verbatim.
        if (isBrandVivid && !preserveCascade && rgbToLum(c.r, c.g, c.b) > 0.183) {
          const [r, g, b] = oklchToRgb(clamp(L * 0.66, 0.36, 0.52), Math.min(C, 0.20), hRad);
          return formatRgb(r, g, b, c.a, c.alphaExpr);
        }
        return formatRgb(c.r, c.g, c.b, c.a, c.alphaExpr);
      }

      let outL, outC, outH;
      // Oklab chroma C < 0.022 catches ALL off-white / warm / cool grays (#f5f4f0 C=0.007, #eff1f6 C=0.009)
      // while preserving real pastel rose (#fee2e2 C=0.031) & mint (#dcfce7 C=0.046) tints!
      if (C < 0.022) {
        outH = tokens.bgRad;
        outC = tokens.bgC;
        if (role === "bg-canvas") {
          outL = tokens.baseL;
        } else if (L >= 0.992) {
          // Pure white (#ffffff) cards, headers, modals -> clean elevated tier
          outL = tokens.elevL;
        } else if (L >= 0.915) {
          // Off-white recessed wrappers (#f0f2f5..#fafafa) -> strictly darker than #ffffff cards!
          const t = (L - 0.915) / 0.077;
          outL = tokens.wellL + t * (tokens.elevL - tokens.wellL - 0.008);
        } else {
          // Mid-light controls, inactive switch tracks, chips (#9ca3af..#e5e7eb)
          const t = clamp((0.915 - L) / 0.415, 0, 1);
          outL = tokens.ctrlL + t * 0.045;
        }
      } else {
        // Real pastel surfaces (mint #dcfce7, rose #ffe4e6, sky #e0f2fe, amber #fef3c7) -> tasteful calm dark tint
        outH = hRad;
        outC = clamp(C * 0.46, 0.024, 0.052);
        outL = clamp(tokens.elevL + 0.012, 0.20, 0.35);
      }

      const [r, g, b] = oklchToRgb(outL, outC, outH);
      return formatRgb(r, g, b, c.a, c.alphaExpr);
    }

    if (role === "fg") {
      // Already bright readable foreground
      if (L >= 0.71) {
        // Gently desaturate vibrating neon accents on dark surfaces
        if (C > 0.165) {
          const [r, g, b] = oklchToRgb(clamp(L, 0.72, 0.84), 0.145, hRad);
          return formatRgb(r, g, b, c.a, c.alphaExpr);
        }
        return preserveCascade ? formatRgb(c.r, c.g, c.b, c.a, c.alphaExpr) : null;
      }

      // True neutral ink (C < 0.048 covers #000, #333, #666, AND Tailwind slate-600..950 #0f172a!)
      let outL, outC, outH;
      if (C < 0.048) {
        outH = tokens.fgRad;
        outC = tokens.fgC;
        // Pure black -> fgTopL; #6f6f78-class muted gray (L~0.545) -> fgMutedL.
        // S-curve: near-black theme ink lands on native-bright ink, mid grays on the muted tone,
        // without dragging one toward the other (the old linear ramp left body text gray).
        const t = clamp(L / 0.68, 0, 1);
        const ts = clamp((t - 0.35) / 0.45, 0, 1);
        const w = ts * ts * (3 - 2 * ts);
        outL = tokens.fgTopL - w * (tokens.fgTopL - tokens.fgMutedL);
      } else {
        // Colored dark text (links, prices, badges): lift lightness cleanly, clamp chroma for zero eye vibration
        outH = hRad;
        outC = clamp(C * 0.88, 0.06, 0.145);
        outL = clamp(0.755 + (0.65 - Math.min(L, 0.65)) * 0.08, 0.72, 0.83);
      }
      const [r, g, b] = oklchToRgb(outL, outC, outH);
      const outA = (!c.alphaExpr && c.a >= 0.12 && c.a < 0.50) ? clamp(c.a + 0.22, 0.45, 0.62) : c.a;
      return formatRgb(r, g, b, outA, c.alphaExpr);
    }

    if (role === "border") {
      // Translucent light/dark hairlines (`rgba(0,0,0,0.08..0.28)` & `rgba(255,255,255,0.08..0.28)`) -> crisp dark hairlines!
      if (!c.alphaExpr && c.a <= 0.30 && C < 0.04) {
        if (L <= 0.35 || L >= 0.80) {
          return `rgba(255,255,255,${Number(clamp(c.a * 0.90, 0.07, 0.17).toFixed(3))})`;
        }
      }
      // Map ALL neutral mid-gray & light borders (L >= 0.42: catches #737373, #6b7280, #71717a, #808080, #d4d4d4, #e5e7eb, #fff!)
      // Colored semantic borders (#dc2626/#4c8bf5/#f59e0b rings) keep their hue AND visibility:
      // lifting them to the fg-text band (L 0.72-0.83) preserves the accent, unlike the
      // neutral hairline mapping that crushes color to ~1.5:1 against elev.
      if (C >= 0.10 && L >= 0.45) {
        const outL = clamp(Math.max(L - 0.02, tokens.borderL + 0.30), 0.55, 0.78);
        const [r, g, b] = oklchToRgb(outL, clamp(C * 0.85, 0.08, 0.16), hRad);
        return formatRgb(r, g, b, c.a, c.alphaExpr);
      }
      if (L >= 0.62 || (C < 0.045 && L >= 0.42)) {
        const outH = C < 0.045 ? tokens.bgRad : hRad;
        const outC = C < 0.045 ? tokens.bgC * 1.15 : clamp(C * 0.45, 0.02, 0.06);
        const outL = L >= 0.62
          ? tokens.borderL + (1 - L) * 0.07
          : tokens.borderL + clamp((0.62 - L) * 0.12, 0, 0.045);
        const [r, g, b] = oklchToRgb(clamp(outL, 0.23, 0.41), outC, outH);
        return formatRgb(r, g, b, c.a, c.alphaExpr);
      }
      if (L < 0.20) {
        const [r, g, b] = oklchToRgb(clamp(tokens.borderL + 0.015, 0.24, 0.40), tokens.bgC * 1.15, tokens.bgRad);
        return formatRgb(r, g, b, c.a, c.alphaExpr);
      }
      // Tone down hyper-saturated orange/magenta wireframe borders slightly so card grids stay calm
      if (C > 0.155 && L > 0.45) {
        const outL = clamp(Math.max(L - 0.02, tokens.borderL + 0.30), 0.55, 0.78);
        const [r, g, b] = oklchToRgb(outL, clamp(C * 0.85, 0.08, 0.16), hRad);
        return formatRgb(r, g, b, c.a, c.alphaExpr);
      }
      return preserveCascade ? formatRgb(c.r, c.g, c.b, c.a, c.alphaExpr) : null;
    }

    return null;
  }

  // ---------- Safe URL Resolution ----------

  function resolveUrl(rawUrl, baseHref) {
    if (!rawUrl) return rawUrl;
    const s = rawUrl.trim();
    if (!s || s.startsWith("data:") || s.startsWith("blob:") || s.startsWith("#") || /^https?:\/\//i.test(s)) {
      return s;
    }
    try {
      return baseHref ? new URL(s, baseHref).href : s;
    } catch {
      return s;
    }
  }

  // URL values may legally contain apostrophes inside data: URIs (`xmlns='...'`) and even parens
  // inside quoted strings, so a char class can never delimit them. Match by the closing quote.
  const CSS_URL_GLOBAL_RE = /url\(\s*(?:(["'])([^]*?)\1|([^)\s]+))\s*\)/gi;

  function cssUrlOfMatch(m) {
    if (!m) return "";
    if (m[2] != null) return m[2];
    const bare = m[3] || "";
    return bare.startsWith('"') || bare.startsWith("'") ? "" : bare;
  }

  function resolveCssUrls(val, baseHref) {
    if (!baseHref || !val || !val.includes("url(")) return val;
    return val.replace(CSS_URL_GLOBAL_RE, (full, q, quoted, bare) => {
      const u = cssUrlOfMatch([full, q, quoted, bare]);
      const t = u.trim();
      if (!t || t.startsWith("data:") || t.startsWith("blob:") || t.startsWith("#") || /^https?:\/\//i.test(t)) {
        return full;
      }
      const abs = resolveUrl(t, baseHref);
      return `url("${abs}")`;
    });
  }

  // ---------- OKLCH Brand-Safe SVG XML Rewriter ----------

  const SVG_ATTR_RE = /\b(fill|stroke|stop-color)\s*=\s*(['"])([^'"]+)\2/gi;
  const SVG_CSS_RE = /\b(fill|stroke|stop-color)\s*:\s*([^;}"']+)/gi;

  function mapSvgColor(rawVal, prop, isSmallCtrl, tokens, asBg = false) {
    if (!rawVal) return null;
    const v = rawVal.trim();
    if (!v || v === "none" || v === "currentColor" || v.startsWith("url(") || v.startsWith("var(")) return null;
    const c = parseColor(v);
    if (!c || c.a < 0.25) return null;
    const [L, oa, ob] = rgbToOklab(c.r, c.g, c.b);
    const C = Math.hypot(oa, ob);

    // CSS-background SVGs: pure white plates become the dark surface. Pale neutral strokes
    // (chart rules, rug hairlines, separators) are left alone: on a dark surface they are
    // already the readable ink, and forcing them to borderHex erased line art entirely.
    if (asBg && C < 0.03 && L > 0.90) {
      return tokens.wellHex;
    }
    // Dark & mid-dark neutral monochrome strokes/fills (#000 .. #757575, incl. #0a0a0a, #0f172a, #484848, #666)
    if (C < 0.048 && L < 0.56) {
      return L < 0.40 ? tokens.fgHex : tokens.fgMutedHex;
    }
    // Small square unchecked checkbox/radio SVG (<= 28x28)
    if (isSmallCtrl && C < 0.036) {
      if (prop === "fill" && L > 0.90) return tokens.wellHex;
      if (prop === "stroke" && L >= 0.62) return tokens.borderHex;
    }
    return null;
  }

  function isSmallControlSvg(svgXml) {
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
      const vb = tag.match(/\bviewBox\s*=\s*['"][-\d.]+\s+[-\d.]+\s+(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)['"]/i);
      if (vb) { w = parseFloat(vb[1]); h = parseFloat(vb[2]); }
    }
    return w >= 10 && w <= 28 && h >= 10 && h <= 28 && Math.abs(w - h) <= 4 && /<(?:rect|circle)\b/i.test(svgXml);
  }

  function rewriteSvgXml(rawSvg, tokens, asBg = false, protectLight = false) {
    if (!rawSvg || rawSvg.length > 140_000) return null;
    const start = rawSvg.search(/<svg[\s>]/i);
    if (start === -1) return null;
    if (/<image[\s>]/i.test(rawSvg)) return null;

    let xml = rawSvg.slice(start);
    const smallCtrl = isSmallControlSvg(xml);

    // Pure light-ink artwork (a white wordmark / white icon) is already correct on a dark page.
    // Toning it down would erase it, so leave those untouched.
    if (protectLight) {
      let lightNeutral = 0, darkNeutral = 0;
      const countInk = (val) => {
        const c = parseColor(val);
        if (!c || c.a < 0.25) return;
        const [L, oa, ob] = rgbToOklab(c.r, c.g, c.b);
        if (Math.hypot(oa, ob) >= 0.045) return;
        if (L > 0.90) lightNeutral++;
        else if (L < 0.56) darkNeutral++;
      };
      xml.replace(SVG_ATTR_RE, (full, attr, q, val) => { countInk(val); return full; });
      xml.replace(SVG_CSS_RE, (full, prop, val) => { countInk(val); return full; });
      if (lightNeutral > 0 && darkNeutral === 0) return null;
    }

    // Keep multi-layer payment/flag badges that carry a full 100% white plate (except tiny checkbox SVGs)
    if (!asBg && !smallCtrl && /<rect[^>]+width\s*=\s*['"]100%['"][^>]+fill\s*=\s*['"](?:#fff(?:fff)?|white)['"]/i.test(xml)) {
      return null;
    }

    let changed = false;
    xml = xml.replace(SVG_ATTR_RE, (full, attr, q, val) => {
      const next = mapSvgColor(val, attr.toLowerCase(), smallCtrl, tokens, asBg);
      if (!next) return full;
      changed = true;
      return `${attr}=${q}${next}${q}`;
    });
    xml = xml.replace(SVG_CSS_RE, (full, prop, val) => {
      const bang = /\s*!important\s*$/i.test(val) ? " !important" : "";
      const clean = bang ? val.replace(/\s*!important\s*$/i, "") : val;
      const next = mapSvgColor(clean, prop.toLowerCase(), smallCtrl, tokens, asBg);
      if (!next) return full;
      changed = true;
      return `${prop}:${next}${bang}`;
    });

    const open = xml.match(/^<svg\b[^>]*>/i);
    if (open && !/\bfill\s*=/i.test(open[0]) && /<(?:path|polygon|circle|rect|g|use)\b/i.test(xml)) {
      xml = xml.replace(/^<svg\b/i, `<svg fill="${asBg ? tokens.wellHex : tokens.fgHex}"`);
      changed = true;
    }

    return changed ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(xml)}` : null;
  }

  function rewriteInlineSvgDataUri(cssVal, tokens, asBg = false, protectLight = false) {
    if (!cssVal || !/data:image\/svg\+xml/i.test(cssVal)) return null;
    let changed = false;
    // Quoted urls may contain inner XML apostrophes / parens -> match by the closing quote,
    // never by a char class. Unquoted urls stop at the first whitespace or ')'.
    const URL_RE = /url\(\s*(?:(["'])([^]*?)\1|([^)\s]+))\s*\)/gi;
    const out = cssVal.replace(URL_RE, (full, q, quoted, bare) => {
      const uri = quoted != null ? quoted : bare;
      if (!uri || !/^data:image\/svg\+xml/i.test(uri)) return full;
      const comma = uri.indexOf(",");
      if (comma === -1) return full;
      const meta = uri.slice(0, comma).toLowerCase();
      const body = uri.slice(comma + 1);
      let xml = "";
      try {
        xml = meta.includes(";base64") ? atob(body) : decodeURIComponent(body);
      } catch {
        return full;
      }
      const next = rewriteSvgXml(xml, tokens, asBg, protectLight);
      if (!next) return full;
      changed = true;
      return `url(${q || '"'}${next}${q || '"'})`;
    });
    return changed ? out : null;
  }

  // ---------- Pixel-Selective Transparent-Cutout Raster Wordmark & Icon Rewriter ----------
  // Shared by background.js (OffscreenCanvas off-thread!) & content.js (same-origin fallback)

  function rewriteCutoutRgbaPixels(data, width, height, tokens) {
    const total = width * height;
    if (total < 64) return false;
    let transparentPx = 0;
    let opaquePx = 0;
    let darkMonoPx = 0;
    let lightMonoPx = 0;

    for (let p = 0; p < data.length; p += 4) {
      const a = data[p + 3];
      if (a < 40) {
        transparentPx++;
      } else {
        opaquePx++;
        const [L, oa, ob] = rgbToOklab(data[p], data[p + 1], data[p + 2]);
        const C = Math.hypot(oa, ob);
        if (a >= 75 && C < 0.048 && L < 0.50) darkMonoPx++;
        else if (a >= 140 && C < 0.042 && L > 0.78) lightMonoPx++;
      }
    }

    // Must be transparent cutout (>=16% transparent), contain dark neutral ink, and NOT be App Store/QR badge with white text
    if (transparentPx / total < 0.16 || opaquePx < 8 || darkMonoPx < 8 || lightMonoPx / opaquePx >= 0.12) {
      return false;
    }

    const fgR = tokens.fgR, fgG = tokens.fgG, fgB = tokens.fgB;
    for (let p = 0; p < data.length; p += 4) {
      if (data[p + 3] < 10) continue;
      const [L, oa, ob] = rgbToOklab(data[p], data[p + 1], data[p + 2]);
      if (Math.hypot(oa, ob) >= 0.048) continue; // Keep brand colors (orange "plus", purple n11, etc.) bit-for-bit untouched!
      if (L < 0.54) {
        const t = L / 0.54;
        const scale = 1 - t * 0.20;
        data[p]     = (fgR * scale + 0.5) | 0;
        data[p + 1] = (fgG * scale + 0.5) | 0;
        data[p + 2] = (fgB * scale + 0.5) | 0;
      }
    }
    return true;
  }

  // Dark monochrome cutout ICON (Gmail `img.ajz` "show details" caret: src=cleardot.gif +
  // background:url(black.png), star ::before, toolbar glyphs). Stricter than the wordmark
  // cutout rule: the canvas must be mostly transparent and the solid ink almost entirely
  // dark neutral, so color favicons, brand marks and dark photo/avatar cutouts are rejected.
  function rewriteDarkIconRgbaPixels(data, width, height, tokens) {
    const total = width * height;
    if (total < 64 || width > 128 || height > 128) return false;
    let transparentPx = 0, solidPx = 0, darkPx = 0, colorPx = 0, lightPx = 0;
    for (let p = 0; p < data.length; p += 4) {
      const a = data[p + 3];
      if (a < 40) { transparentPx++; continue; }
      if (a < 128) continue; // AA fringe: neither ink nor background
      solidPx++;
      const [L, oa, ob] = rgbToOklab(data[p], data[p + 1], data[p + 2]);
      const C = Math.hypot(oa, ob);
      if (C >= 0.05) colorPx++;
      else if (L > 0.70) lightPx++;
      else if (L < 0.55) darkPx++;
    }
    if (solidPx < 8 || darkPx < 8) return false;
    if (transparentPx / total < 0.35) return false; // cutout icon, never a photo tile
    if (darkPx / solidPx < 0.80) return false;      // dark neutral ink only
    if (colorPx / solidPx > 0.10 || lightPx / solidPx > 0.12) return false;
    return rewriteCutoutRgbaPixels(data, width, height, tokens);
  }

  // Opaque "white plate" logo detection: white background + dark neutral wordmark,
  // almost no chromatic pixels (product photos / colorful badges are rejected).
  function isOpaqueWhitePlate(data, width, height) {
    const total = width * height;
    if (total < 256) return false;
    let opaque = 0, white = 0, dark = 0, colored = 0;
    for (let p = 0; p < data.length; p += 4) {
      const a = data[p + 3];
      if (a < 40) continue;
      opaque++;
      const [L, oa, ob] = rgbToOklab(data[p], data[p + 1], data[p + 2]);
      const C = Math.hypot(oa, ob);
      if (C < 0.045 && L > 0.84) white++;
      else if (C < 0.06 && L < 0.42) dark++;
      else if (C > 0.06) colored++;
    }
    if (opaque / total < 0.72) return false;
    if (white / opaque < 0.50) return false;
    if (colored / opaque > 0.20) return false;
    if (dark / opaque < 0.015) return false;
    return true;
  }

  // ---------- CSS Custom Properties & Shorthand Helpers ----------

  const COLOR_PROPS = new Set([
    "background", "background-color", "background-image",
    "color", "text-decoration-color", "caret-color", "-webkit-text-fill-color", "accent-color",
    "border", "border-color",
    "border-top", "border-right", "border-bottom", "border-left",
    "border-top-color", "border-right-color", "border-bottom-color", "border-left-color",
    "border-inline", "border-inline-color", "border-inline-start", "border-inline-end",
    "border-inline-start-color", "border-inline-end-color",
    "border-block", "border-block-color", "border-block-start", "border-block-end",
    "border-block-start-color", "border-block-end-color",
    "outline", "outline-color", "column-rule", "column-rule-color",
    "box-shadow", "-webkit-box-shadow", "fill", "stroke", "stop-color", "scrollbar-color"
  ]);

  const BORDER_LONGHANDS = new Set([
    "border-color", "border-top-color", "border-right-color", "border-bottom-color", "border-left-color",
    "border-inline-color", "border-inline-start-color", "border-inline-end-color",
    "border-block-color", "border-block-start-color", "border-block-end-color",
    "outline-color", "column-rule-color"
  ]);

  const BORDER_SHORTHAND_MAP = {
    "border": "border-color",
    "border-top": "border-top-color",
    "border-right": "border-right-color",
    "border-bottom": "border-bottom-color",
    "border-left": "border-left-color",
    "border-inline": "border-inline-color",
    "border-inline-start": "border-inline-start-color",
    "border-inline-end": "border-inline-end-color",
    "border-block": "border-block-color",
    "border-block-start": "border-block-start-color",
    "border-block-end": "border-block-end-color",
    "outline": "outline-color",
    "column-rule": "column-rule-color"
  };

  const SKIP_AT_BLOCKS = new Set([
    "keyframes", "-webkit-keyframes", "-moz-keyframes",
    "font-face", "page", "property", "font-feature-values",
    "counter-style", "view-transition", "position-try", "font-palette-values"
  ]);

  // Named-color alternation derived from NAMED_COLORS so a table entry can never again
  // be unreachable inside gradients/shadows (previously ~116 names mapped in parseColor
  // but silently leaked through transformGradient/transformShadow).
  const COLOR_TOKEN_RE = new RegExp(
    "#[0-9a-fA-F]{3,8}\\b" +
    "|(?:rgba?|hsla?|hwb|oklch|oklab|lab|lch|color-mix|light-dark|color)\\([^()]*(?:\\([^()]*\\)[^()]*)*\\)" +
    "|\\b(?:" + Object.keys(NAMED_COLORS).join("|") + ")\\b",
    "gi"
  );

  const NON_COLOR_KW_RE = /^(?:none|hidden|dotted|dashed|solid|double|groove|ridge|inset|outset|thin|medium|thick|repeat|repeat-x|repeat-y|no-repeat|space|round|scroll|fixed|local|border-box|padding-box|content-box|text|auto|contain|cover|left|right|top|bottom|center|px|em|rem|vh|vw|svh|dvh|vmin|vmax|ch|ex|cm|mm|in|pt|pc|deg|rad|turn|grad|s|ms|currentcolor|inherit|initial|unset|revert|revert-layer)$/i;

  const DARK_SEL_RE = /(?:\.dark|\.theme-dark(?:__forced)?|\.dark-theme|\.night-mode)(?![-\w])|\[data-(?:[a-z0-9]+-)?(?:theme|color-scheme|color-mode|mode)=["']?dark["']?\]/i;
  const LIGHT_OVERRIDE_RE = /(?:\.light|\.theme-light(?:__forced)?|\.light-theme)(?![-\w])|\[data-(?:[a-z0-9]+-)?(?:theme|color-scheme|color-mode|mode)=["']?light["']?\]/i;
  const HIGH_CONTRAST_RE = /high[-_]?contrast/i;
  const CSS_RESET_KW_RE = /^(?:unset|initial|inherit|revert|revert-layer)$/i;
  const ROOT_SEL_RE = /(?:^|,\s*)(?::root|html|body|:host|\*|#app|#__next|#__nuxt|#root|\[data-(?:[a-z0-9]+-)?(?:theme|color-scheme|color-mode)=["']?light["']?\]|\.(?:light|theme-light|light-theme)(?![-\w]))(?=$|[\s>+~,:.[])/i;
  const ROOT_BRANCH_RE = /^\s*(?::root|html|body|:host|\*|#app|#__next|#__nuxt|#root|\[data-(?:[a-z0-9]+-)?(?:theme|color-scheme|color-mode)=["']?light["']?\]|\.(?:light|theme-light|light-theme)(?![-\w]))(?:[.#[:][^\s>+~]*)*\s*$/i;
  const CANVAS_SEL_RE = /^\s*(?::root|html|body)(?:\.[a-z0-9_-]+|\[[^\]]+\])*\s*(?:,\s*(?::root|html|body)(?:\.[a-z0-9_-]+|\[[^\]]+\])*\s*)*$/i;
  const SWITCH_KNOB_SEL_RE = /(?:switch|toggle|slider)[-\w]*(?:::?before|::?after|\s+\.[-\w]*(?:knob|thumb|dot|circle|handle))|\.[-\w]*(?:switch|toggle)[-\w]*(?:knob|thumb|handle)(?![-\w])/i;
  const ICON_SEL_RE = /(?:::?before|::?after|(?:^|[\s>+~])i(?:\.[a-z0-9_-]+)?|\.(?:i|ico|icon)[-_][a-z0-9_-]+|\.[a-z0-9_-]*[-_](?:ico|icon|sprite)|\[class\*=["']?(?:ico|sprite)[^"']*["']?\])\s*$/i;
  const VAR_REF_RE = /var\(\s*(--[a-zA-Z0-9_-]+)/g;
  const BARE_HSL_RE = /^(\d+(?:\.\d+)?)\s+(\d+(?:\.\d+)?)%\s+(\d+(?:\.\d+)?)%$/;
  const BARE_RGB_COMMA_RE = /^(\d{1,3})\s*,\s*(\d{1,3})\s*,\s*(\d{1,3})$/;
  const BARE_RGB_SPACE_RE = /^(\d{1,3})\s+(\d{1,3})\s+(\d{1,3})$/;

  function isSingleDarkBranch(branch) {
    const clean = branch.replace(/:not\([^()]*\)/gi, "");
    const dm = DARK_SEL_RE.exec(clean);
    if (!dm) return false;
    // Forced-light subtrees nested inside dark mode (e.g. `.theme-dark .theme-light__forced`, `.dark [data-theme="light"]`) are light!
    return !LIGHT_OVERRIDE_RE.test(clean.slice(dm.index + dm[0].length));
  }

  function isDarkScopedSelector(sel) {
    if (!sel || !DARK_SEL_RE.test(sel)) return false;
    const parts = splitTopCommas(sel);
    for (let i = 0; i < parts.length; i++) {
      if (!isSingleDarkBranch(parts[i])) return false;
    }
    return true;
  }

  function isRootVarSelector(sel) {
    if (!sel || !ROOT_SEL_RE.test(sel)) return false;
    const parts = splitTopCommas(sel);
    for (let i = 0; i < parts.length; i++) {
      const clean = parts[i].replace(/:not\([^()]*\)/gi, "");
      if (HIGH_CONTRAST_RE.test(clean)) continue;
      if (ROOT_BRANCH_RE.test(clean)) return true;
    }
    return false;
  }

  function recordVarRole(roleMap, varName, role) {
    if (!varName || /^--tw-(?:bg|text|border|ring|shadow|divide|gradient)-opacity$/i.test(varName)) return;
    const prev = roleMap[varName];
    if (!prev) {
      roleMap[varName] = role;
    } else if (prev !== role && prev !== "conflict") {
      if ((prev === "bg" || prev === "bg-canvas") && (role === "bg" || role === "bg-canvas")) {
        roleMap[varName] = "bg";
      } else {
        roleMap[varName] = "conflict";
      }
    }
  }

  function extractAliasVarDeps(val) {
    if (!val || val.charCodeAt(0) !== 118 || !val.startsWith("var(") || val.charCodeAt(val.length - 1) !== 41) return null;
    let d = 0, comma = -1;
    for (let i = 0; i < val.length; i++) {
      const ch = val.charCodeAt(i);
      if (ch === 40) d++;
      else if (ch === 41) {
        d--;
        if (d === 0 && i !== val.length - 1) return null;
      } else if (ch === 44 && d === 1 && comma === -1) comma = i;
    }
    if (d !== 0) return null;
    const name = val.slice(4, comma !== -1 ? comma : val.length - 1).trim();
    if (!name.startsWith("--")) return null;
    const deps = [name];
    if (comma !== -1) {
      const fb = val.slice(comma + 1, val.length - 1).trim();
      const sub = extractAliasVarDeps(fb);
      if (sub) for (let k = 0; k < sub.length; k++) deps.push(sub[k]);
    }
    return deps;
  }

  function propagateVarRoles(roleMap, edges) {
    if (!edges || !edges.length) return;
    for (let pass = 0; pass < 6; pass++) {
      let changed = false;
      for (let i = 0; i < edges.length; i++) {
        const from = edges[i][0], to = edges[i][1];
        const r = roleMap[from];
        if (!r) continue;
        const prev = roleMap[to];
        if (r === "conflict") {
          if (prev !== "conflict") { roleMap[to] = "conflict"; changed = true; }
        } else {
          recordVarRole(roleMap, to, r);
          if (roleMap[to] !== prev) changed = true;
        }
      }
      if (!changed) break;
    }
  }

  function classifySemanticVarName(prop) {
    const low = prop.toLowerCase();
    if (/(?:opacity|alpha|shadow|blur|radius|width|height|size|gap|space|spacing|padding|margin|inset|offset|z-index|duration|delay|scale|rotate|translate|skew|weight|family|line-height|letter|order|flex|grid|aspect|ring-offset|scroll|mouse|progress)/i.test(low)) {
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
    if (/(?:^|[-_])(?:background|bg|bgcolor|surface|paper|card|popover|panel|modal|drawer|dialog|sheet|dropdown|tooltip|sidebar|navbar|topbar|header-bg|footer-bg|nav-bg|table-bg|container-bg|box-bg|item-bg|row-bg|input-bg|field-bg|control-bg|fill-color-blank|fill-blank|elevated)(?:$|[-_])/i.test(low)) {
      if (/(?:foreground|fg|text|ink|icon|border|stroke|outline)/i.test(low)) return null;
      return "bg";
    }
    return null;
  }

  // Split one var(...) starting at `start`; returns {name, fallback, end} or null.
  function scanVarCall(s, start) {
    let d = 1, comma = -1, j = start + 4;
    while (j < s.length && d > 0) {
      const ch = s.charCodeAt(j);
      if (ch === 40) d++;
      else if (ch === 41) d--;
      else if (ch === 44 && d === 1 && comma === -1) comma = j;
      j++;
    }
    if (d !== 0) return null;
    return {
      name: s.slice(start + 4, comma !== -1 ? comma : j - 1).trim(),
      fallback: comma !== -1 ? s.slice(comma + 1, j - 1).trim() : "",
      end: j
    };
  }

  function resolveVars(raw, varMap, localVars, depth = 0) {
    if (!raw || depth > 7 || !raw.includes("var(")) return raw;
    // LightningCSS/csstools light-dark toggle: two ADJACENT var()s of one stem
    // (var(--x-light, L)var(--x-dark, D)) where the page blanks one side per scheme
    // (empty value, or `initial` = guaranteed-invalid). Neither side is ever in varMap
    // (empty/reset definitions are not collected), so the generic loop below substituted
    // BOTH fallbacks and produced "#fff#292929" - unparseable, and the declaration was
    // dropped from the rewritten sheet, leaving the page's white original in charge.
    // Vespera themes dark: take the -dark side (or the only side actually defined).
    {
      const t = raw.trim();
      if (t.startsWith("var(")) {
        const c1 = scanVarCall(t, 0);
        if (c1 && t.startsWith("var(", c1.end)) {
          const c2 = scanVarCall(t, c1.end);
          if (c2 && c2.end === t.length) {
            const stem = (n) => n.replace(/-{1,2}(?:light|dark)$/i, "").toLowerCase();
            const s1 = /(?:light|dark)$/i.test(c1.name) ? stem(c1.name) : null;
            const s2 = /(?:light|dark)$/i.test(c2.name) ? stem(c2.name) : null;
            if (s1 !== null && s1 === s2 && /light$/i.test(c1.name) !== /light$/i.test(c2.name)) {
              const lookup = (n) => (localVars && localVars[n] !== undefined) ? localVars[n] : (varMap && varMap[n] !== undefined ? varMap[n] : undefined);
              const v1 = lookup(c1.name), v2 = lookup(c2.name);
              const d1 = v1 !== undefined && v1 !== "", d2 = v2 !== undefined && v2 !== "";
              if (!d1 && !d2) {
                const fb = /dark$/i.test(c1.name) ? c1.fallback : c2.fallback;
                return resolveVars(fb, varMap, localVars, depth + 1);
              }
              if (d1 && !d2) return resolveVars(v1, varMap, localVars, depth + 1);
              if (d2 && !d1) return resolveVars(v2, varMap, localVars, depth + 1);
            }
          }
        }
      }
    }
    let out = "";
    let i = 0;
    while (i < raw.length) {
      const idx = raw.indexOf("var(", i);
      if (idx === -1) { out += raw.slice(i); break; }
      out += raw.slice(i, idx);
      let d = 1;
      let j = idx + 4;
      let comma = -1;
      while (j < raw.length && d > 0) {
        const ch = raw.charCodeAt(j);
        if (ch === 40) d++;
        else if (ch === 41) d--;
        else if (ch === 44 && d === 1 && comma === -1) comma = j;
        j++;
      }
      if (d !== 0) { out += raw.slice(idx); break; }
      const name = raw.slice(idx + 4, comma !== -1 ? comma : j - 1).trim();
      const fallback = comma !== -1 ? raw.slice(comma + 1, j - 1).trim() : "";
      // Opacity/alpha vars are per-element utilities (`.link-opacity-10`, `--tw-bg-opacity`)
      // and must NEVER be resolved from the page-wide var map: that fades every link at once.
      if (!(localVars && localVars[name] !== undefined) && /(?:^|[-_])(?:opacity|alpha|a)$/i.test(name)) {
        if (fallback) out += resolveVars(fallback, varMap, localVars, depth + 1);
        else out += raw.slice(idx, j);
        i = j;
        continue;
      }
      // Preserve opacity variables untouched inside rgb(... / var(--tw-bg-opacity, 1))
      if (/^--tw-(?:bg|text|border|ring|shadow|divide)-opacity$/i.test(name)) {
        out += raw.slice(idx, j);
        i = j;
        continue;
      }
      const found = (localVars && localVars[name] !== undefined)
        ? localVars[name]
        : (varMap && varMap[name] !== undefined ? varMap[name] : undefined);
      if (found !== undefined && found !== "") {
        out += resolveVars(found, varMap, localVars, depth + 1);
      } else if (fallback) {
        out += resolveVars(fallback, varMap, localVars, depth + 1);
      } else {
        out += raw.slice(idx, j);
      }
      i = j;
    }
    return out;
  }

  function transformVarDefValue(rawVal, role, tokens) {
    const t = rawVal.trim();
    const mh = t.match(BARE_HSL_RE);
    if (mh) {
      const next = transformColor(`hsl(${mh[1]} ${mh[2]}% ${mh[3]}%)`, role, tokens, false);
      const p = next ? parseColor(next) : null;
      if (!p) return null;
      const [h, s, l] = rgbToHsl(p.r, p.g, p.b);
      return `${Math.round(h * 360)} ${Math.round(s * 100)}% ${Math.round(l * 100)}%`;
    }
    const mc = t.match(BARE_RGB_COMMA_RE);
    if (mc) {
      const next = transformColor(`rgb(${mc[1]},${mc[2]},${mc[3]})`, role, tokens, false);
      const p = next ? parseColor(next) : null;
      return p ? `${p.r},${p.g},${p.b}` : null;
    }
    const ms = t.match(BARE_RGB_SPACE_RE);
    if (ms) {
      const next = transformColor(`rgb(${ms[1]} ${ms[2]} ${ms[3]})`, role, tokens, false);
      const p = next ? parseColor(next) : null;
      return p ? `${p.r} ${p.g} ${p.b}` : null;
    }
    return transformColor(t, role, tokens, false);
  }

  function extractShorthandColor(val) {
    if (!val) return null;
    const stripped = val.replace(CSS_URL_GLOBAL_RE, " ").trim();
    if (!stripped) return null;
    // Hyphenated keywords (no-repeat, border-box, ...) must stay one token, otherwise
    // the trailing fragment ("no", "box") is mistaken for a colour and wins the scan.
    const parts = stripped.match(/(?:rgba?|hsla?|hwb|oklch|oklab|lab|lch|color-mix|light-dark|color|var)\([^()]*(?:\([^()]*\)[^()]*)*\)|#[0-9a-fA-F]{3,8}\b|[a-zA-Z]+(?:-[a-zA-Z]+)*/gi);
    if (!parts) return null;
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      if (!NON_COLOR_KW_RE.test(p)) return p;
    }
    return null;
  }

  function transformGradient(raw, role, varMap, localVars, tokens, baseHref) {
    const resolved = resolveVars(raw, varMap, localVars);
    let changed = false;
    const replaced = resolved.replace(COLOR_TOKEN_RE, (tok) => {
      const next = transformColor(tok, role, tokens, false, true);
      if (next) {
        if (next.toLowerCase() !== tok.toLowerCase()) changed = true;
        return next;
      }
      return tok;
    });
    return changed ? resolveCssUrls(replaced, baseHref) : null;
  }

  function transformShadow(raw, varMap, localVars, tokens) {
    if (!raw || raw === "none") return null;
    const resolved = resolveVars(raw, varMap, localVars);
    const isInsetFill = /\binset\b/i.test(resolved);
    const isRing = /0(?:px)?\s+0(?:px)?\s+0(?:px)?\s+(?:calc\(|\d)/i.test(resolved);
    let changed = false;
    const replaced = resolved.replace(COLOR_TOKEN_RE, (tok) => {
      if (tok.toLowerCase() === "transparent") return tok;
      const c = parseColor(tok);
      if (!c) return tok;
      const [L, oa, ob] = rgbToOklab(c.r, c.g, c.b);
      const C = Math.hypot(oa, ob);
      if (isRing && c.a >= 0.08 && (L >= 0.44 || (C < 0.04 && c.a <= 0.30))) {
        // A ring painted with the page/canvas colour (native dark UIs: box-shadow 0 0 0 2px var(--bg))
        // must stay that colour; mapping it to borderHex drew a visible outline around the bar.
        const ringRole = L < 0.34 || L >= 0.98 ? "bg" : "border";
        const next = transformColor(tok, ringRole, tokens, false);
        if (next) { changed = true; return next; }
      } else if (isInsetFill && c.a >= 0.35 && L >= 0.62) {
        const next = transformColor(tok, "bg", tokens, false);
        if (next) { changed = true; return next; }
      } else if (!isRing && !isInsetFill && L >= 0.80 && c.a >= 0.08) {
        changed = true;
        return `rgba(0,0,0,${Number(Math.min(c.a * 1.25, 0.28).toFixed(2))})`;
      }
      return tok;
    });
    return changed ? replaced : null;
  }

  // ---------- Rewrite a Single Rule's Color Declarations ----------

  function keepLiveVarExpr(raw, expectedRole, varMap, definedVarSet, varRoles, tokens, depth = 0) {
    if (depth > 4 || !definedVarSet || !raw || raw.charCodeAt(0) !== 118 || !raw.startsWith("var(") || raw.charCodeAt(raw.length - 1) !== 41) {
      return null;
    }
    let d = 0, comma = -1;
    for (let i = 0; i < raw.length; i++) {
      const ch = raw.charCodeAt(i);
      if (ch === 40) d++;
      else if (ch === 41) {
        d--;
        if (d === 0 && i !== raw.length - 1) return null;
      } else if (ch === 44 && d === 1 && comma === -1) comma = i;
    }
    if (d !== 0) return null;
    const name = raw.slice(4, comma !== -1 ? comma : raw.length - 1).trim();
    if (!name.startsWith("--") || !definedVarSet[name]) return null;
    const role = varRoles[name];
    if (!role || role === "conflict") return null;
    const compatible = role === expectedRole || ((role === "bg" || role === "bg-canvas") && (expectedRole === "bg" || expectedRole === "bg-canvas"));
    if (!compatible) return null;
    const baseVal = varMap[name];
    const resolvedBase = baseVal ? resolveVars(baseVal, varMap, null).trim() : "";
    if (!resolvedBase || /url\(/i.test(resolvedBase)) return null;
    const isColorDef = isTransparentKw(resolvedBase)
      || /^currentcolor$/i.test(resolvedBase)
      || Boolean(parseColor(resolvedBase))
      || ((role === "bg" || role === "bg-canvas") && /gradient\(/i.test(resolvedBase));
    if (!isColorDef) return null;
    if (comma === -1) return raw;

    const fb = raw.slice(comma + 1, raw.length - 1).trim();
    if (!fb || /^(?:transparent|none|currentcolor|inherit|initial|unset)$/i.test(fb)) return raw;
    const fbLive = keepLiveVarExpr(fb, expectedRole, varMap, definedVarSet, varRoles, tokens, depth + 1);
    if (fbLive) return `var(${name},${fbLive})`;
    const resFb = resolveVars(fb, varMap, null);
    const tFb = transformColor(resFb, expectedRole, tokens, false);
    if (tFb) return `var(${name},${tFb})`;
    if (parseColor(resFb)) return raw;
    return null;
  }

  function rewriteDecls(decls, selector, hasMask, isSwitchKnob, varMap, varRoles, tokens, baseHref, svgUrlsOut, definedVarSet) {
    const isRoot = ROOT_SEL_RE.test(selector);
    const isHtmlOrRoot = /^\s*(?::root|html)\s*$/i.test(selector);
    const bgRole = hasMask ? "fg" : (CANVAS_SEL_RE.test(selector) ? "bg-canvas" : "bg");

    let localVars = null;
    let declBgColorRaw = "";
    let declW = NaN, declH = NaN;
    // Ink-bearing rule? opacity/blend neutralization exists to rescue TEXT composited at
    // group opacity over the darkened backdrop. A rule that paints only a fill (background
    // data bar, badge dot, scrim) carries no ink: forcing its opacity to 1 turned a
    // translucent #22c55e bar (0.75) into a solid dark blotch and flattened scrims over
    // photos. Mask rules paint their background as ink, so they count as ink-bearing.
    let hasInkDecl = hasMask;

    for (let i = 0; i < decls.length; i++) {
      const d = decls[i];
      if (d.p.charCodeAt(0) === 45 && d.p.charCodeAt(1) === 45) {
        if (!localVars) localVars = Object.create(null);
        localVars[d.p] = d.v;
      } else if (d.p === "background-color") {
        declBgColorRaw = d.v;
      } else if (d.p === "width") {
        declW = parseFloat(d.v);
      } else if (d.p === "height") {
        declH = parseFloat(d.v);
      } else if (d.p === "color" || d.p === "fill" || d.p === "stroke" || d.p === "stop-color" ||
        d.p === "-webkit-text-fill-color" || d.p === "caret-color" ||
        d.p === "text-decoration-color" || d.p === "accent-color") {
        hasInkDecl = true;
      }
    }

    const out = [];
    for (let i = 0; i < decls.length; i++) {
      const d = decls[i];
      const prop = d.p;
      const raw = d.v;
      if (!raw) continue;
      const imp = d.imp ? "!important" : "";

      // Blend/opacity neutralization for pseudo-decls captured in parseCompactCss (see there).
      // Ink-free rules (pure data fills/scrims) keep their authored opacity/blend: no text
      // rides them, and neutralizing only destroys the paint (measured bar 0.75 -> solid).
      if (prop === "mix-blend-mode") { if (hasInkDecl) out.push("mix-blend-mode:normal!important"); continue; }
      if (prop === "opacity") { if (hasInkDecl) out.push("opacity:1!important"); continue; }

      // Custom property definition (`--foo: #fff` or scoped alias `--_bu-bg: var(--_bu-bg-selected)`)
      if (prop.charCodeAt(0) === 45 && prop.charCodeAt(1) === 45) {
        if (prop.startsWith("--vsp-")) continue;
        const inferred = varRoles[prop];
        if (inferred === "conflict") continue; // Shared across bg & fg -> leave raw, rewrite at use sites!
        const role = inferred || classifySemanticVarName(prop);
        if (!role) continue;
        const liveAlias = keepLiveVarExpr(raw, role, varMap, definedVarSet, varRoles, tokens);
        if (liveAlias) {
          out.push(`${prop}:${liveAlias}${imp}`);
          continue;
        }
        const res = resolveVars(raw, varMap, localVars);
        const next = ((role === "bg" || role === "bg-canvas") && /gradient\(/i.test(res))
          ? transformGradient(res, role, varMap, localVars, tokens, baseHref)
          : transformVarDefValue(res, role, tokens);
        if (next) out.push(`${prop}:${next}${imp}`);
        continue;
      }

      if (prop === "background-color") {
        if (isSwitchKnob) {
          out.push(`background-color:${tokens.fgHex}${imp}`);
          continue;
        }
        const liveBg = !hasMask ? keepLiveVarExpr(raw, bgRole, varMap, definedVarSet, varRoles, tokens) : null;
        if (liveBg) {
          out.push(`background-color:${liveBg}${imp}`);
          continue;
        }
        const res = resolveVars(raw, varMap, localVars);
        const next = transformColor(res, bgRole, tokens, !isHtmlOrRoot);
        if (next) out.push(`background-color:${next}${imp}`);
      } else if (prop === "background-image") {
        const res = raw.includes("var(") ? resolveVars(raw, varMap, localVars) : raw;
        if (/gradient\(/i.test(res)) {
          const next = transformGradient(res, bgRole, varMap, localVars, tokens, baseHref);
          if (next) out.push(`background-image:${next}${imp}`);
        } else if (/data:image\/svg\+xml/i.test(res)) {
          const next = rewriteInlineSvgDataUri(res, tokens, !(declW <= 64 && declH <= 64));
          if (next) out.push(`background-image:${next}${imp}`);
        } else if (/url\(/i.test(res)) {
          handleBgUrl(res, selector, declBgColorRaw, declW, declH, imp, baseHref, out, svgUrlsOut);
        }
      } else if (prop === "background") {
        if (isSwitchKnob) {
          out.push(`background-color:${tokens.fgHex}${imp}`);
          continue;
        }
        const liveBg = !hasMask ? keepLiveVarExpr(raw, bgRole, varMap, definedVarSet, varRoles, tokens) : null;
        if (liveBg) {
          out.push(`background:${liveBg}${imp}`);
          continue;
        }
        const res = resolveVars(raw, varMap, localVars).trim();
        if (/gradient\(/i.test(res)) {
          const next = transformGradient(res, bgRole, varMap, localVars, tokens, baseHref);
          if (next) out.push(`background:${next}${imp}`);
        } else if (/data:image\/svg\+xml/i.test(res)) {
          const nextSvg = rewriteInlineSvgDataUri(res, tokens, !(declW <= 64 && declH <= 64));
          const colTok = extractShorthandColor(res);
          const nextCol = colTok ? transformColor(colTok, bgRole, tokens, !isHtmlOrRoot) : null;
          if (nextSvg) out.push(`background-image:${nextSvg}${imp}`);
          if (nextCol) out.push(`background-color:${nextCol}${imp}`);
        } else if (/url\(/i.test(res)) {
          handleBgUrl(res, selector, declBgColorRaw, declW, declH, imp, baseHref, out, svgUrlsOut);
          const colTok = extractShorthandColor(res);
          if (colTok) {
            const nextCol = transformColor(colTok, bgRole, tokens, !isHtmlOrRoot);
            if (nextCol) out.push(`background-color:${nextCol}${imp}`);
          }
        } else {
          const direct = transformColor(res, bgRole, tokens, !isHtmlOrRoot);
          if (direct) {
            out.push(`background:${direct}${imp}`);
          } else {
            const colTok = extractShorthandColor(res);
            if (colTok) {
              const nextCol = transformColor(colTok, bgRole, tokens, !isHtmlOrRoot);
              if (nextCol) out.push(`background-color:${nextCol}${imp}`);
            }
          }
        }
      } else if (prop === "color" || prop === "text-decoration-color" || prop === "caret-color" || prop === "-webkit-text-fill-color") {
        const liveFg = keepLiveVarExpr(raw, "fg", varMap, definedVarSet, varRoles, tokens);
        if (liveFg) {
          out.push(`${prop}:${liveFg}${imp}`);
          continue;
        }
        const res = resolveVars(raw, varMap, localVars);
        const next = transformColor(res, "fg", tokens, prop === "color");
        if (next) out.push(`${prop}:${next}${imp}`);
      } else if (prop === "accent-color") {
        // accent-color was in COLOR_PROPS but never rewritten, so a page's dark accent
        // (#333) painted near-black checkboxes/radios on the dark surface.
        const next = transformColor(resolveVars(raw, varMap, localVars), "fg", tokens, false);
        if (next) out.push(`${prop}:${next}${imp}`);
      } else if (BORDER_LONGHANDS.has(prop)) {
        const liveBd = keepLiveVarExpr(raw, "border", varMap, definedVarSet, varRoles, tokens);
        if (liveBd) {
          out.push(`${prop}:${liveBd}${imp}`);
          continue;
        }
        const res = resolveVars(raw, varMap, localVars);
        const allowKeep = prop !== "outline-color" && !isRoot;
        const next = transformColor(res, "border", tokens, allowKeep);
        if (next) {
          out.push(`${prop}:${next}${imp}`);
        } else if (prop === "border-color" || prop === "border-inline-color" || prop === "border-block-color") {
          const toks = splitTopSpaces(res);
          if (toks.length >= 2 && toks.length <= 4) {
            let anyCh = false;
            const mapped = new Array(toks.length);
            for (let ti = 0; ti < toks.length; ti++) {
              const mt = transformColor(toks[ti], "border", tokens, false);
              if (mt) { mapped[ti] = mt; anyCh = true; }
              else mapped[ti] = toks[ti];
            }
            if (anyCh) out.push(`${prop}:${mapped.join(" ")}${imp}`);
          }
        }
      } else if (BORDER_SHORTHAND_MAP[prop]) {
        if (raw.includes("var(")) {
          const rawTok = extractShorthandColor(raw);
          const liveBd = rawTok ? keepLiveVarExpr(rawTok, "border", varMap, definedVarSet, varRoles, tokens) : null;
          if (liveBd) {
            out.push(`${BORDER_SHORTHAND_MAP[prop]}:${liveBd}${imp}`);
            continue;
          }
        }
        const res = resolveVars(raw, varMap, localVars);
        const colTok = extractShorthandColor(res);
        if (colTok) {
          const next = transformColor(colTok, "border", tokens, prop !== "outline" && !isRoot);
          if (next) out.push(`${BORDER_SHORTHAND_MAP[prop]}:${next}${imp}`);
        }
      } else if (prop === "box-shadow" || prop === "-webkit-box-shadow") {
        const next = transformShadow(raw, varMap, localVars, tokens);
        if (next) out.push(`${prop}:${next}${imp}`);
      } else if (prop === "fill" || prop === "stroke" || prop === "stop-color") {
        if (!raw.startsWith("url(")) {
          const liveFg = keepLiveVarExpr(raw, "fg", varMap, definedVarSet, varRoles, tokens);
          if (liveFg) {
            out.push(`${prop}:${liveFg}${imp}`);
            continue;
          }
          const res = resolveVars(raw, varMap, localVars);
          const next = transformColor(res, "fg", tokens, false);
          if (next) out.push(`${prop}:${next}${imp}`);
        }
      } else if (prop === "scrollbar-color") {
        const parts = splitTopSpaces(resolveVars(raw, varMap, localVars));
        if (parts.length === 2) {
          const thumb = transformColor(parts[0], "border", tokens, true) || tokens.borderHex;
          const track = transformColor(parts[1], "bg-canvas", tokens, true) || tokens.baseHex;
          out.push(`scrollbar-color:${thumb} ${track}${imp}`);
        }
      }
    }
    return out;
  }

  function handleBgUrl(res, selector, bgColRaw, w, h, imp, baseHref, out, svgUrlsOut) {
    if (!selector) return;
    const m = /url\(\s*(?:(["'])([^]*?)\1|([^)\s]+))\s*\)/i.exec(res);
    if (!m) return;
    const rawU = cssUrlOfMatch(m).trim();
    if (!rawU || rawU.startsWith("data:") || rawU.startsWith("blob:")) return;
    const abs = resolveUrl(rawU, baseHref);
    if (/\.svg(?:$|[?#])/i.test(abs) && /^https?:\/\//i.test(abs)) {
      if (bgColRaw) {
        const bp = parseColor(bgColRaw);
        if (bp && bp.a >= 0.5 && rgbToOklab(bp.r, bp.g, bp.b)[0] < 0.52) return;
      }
      if (svgUrlsOut && svgUrlsOut.length < 120) {
        svgUrlsOut.push({ sel: selector, url: abs, imp });
      }
      return;
    }
    if (/\.(?:png|webp|gif)(?:$|[?#])/i.test(abs) && ICON_SEL_RE.test(selector)) {
      const sizeOk = (Number.isNaN(w) && Number.isNaN(h)) || (w >= 10 && w <= 42 && h >= 10 && h <= 42);
      if (sizeOk && (!bgColRaw || isTransparentKw(bgColRaw))) {
        out.push(`filter:invert(.83) hue-rotate(180deg)${imp}`);
      }
    }
  }

  // ---------- Fast Single-Pass O(N) CSS Lexer & Diff Compiler ----------

  function skipBalancedBlock(src, openIdx) {
    const len = src.length;
    let i = openIdx + 1;
    let depth = 1;
    while (i < len && depth > 0) {
      const c = src.charCodeAt(i);
      if (c === 47 && src.charCodeAt(i + 1) === 42) { // /*
        const end = src.indexOf("*/", i + 2);
        if (end === -1) return len;
        i = end + 2;
        continue;
      }
      if (c === 34 || c === 39) { // " or '
        const q = c;
        i++;
        while (i < len) {
          const qc = src.charCodeAt(i);
          if (qc === 92) { i += 2; continue; }
          if (qc === q) { i++; break; }
          i++;
        }
        continue;
      }
      if (c === 123) depth++;
      else if (c === 125) depth--;
      i++;
    }
    return i;
  }

  function stripComments(str) {
    if (!str.includes("/*")) return str.trim();
    return str.replace(/\/\*[\s\S]*?\*\//g, "").trim();
  }

  function extractImportInfo(stmt, baseHref) {
    const m = /^@import\s+(?:url\(\s*(['"]?)([^'")]+)\1\s*\)|(['"])([^'"]+)\3)\s*([^;]*)$/i.exec(stmt);
    if (!m) return null;
    const media = (m[5] || "").trim();
    if (media && /\bprint\b/i.test(media) && !/\bscreen\b/i.test(media)) return null;
    const u = resolveUrl((m[2] || m[4] || "").trim(), baseHref);
    return u && /^https?:\/\//i.test(u) ? { url: u, media } : null;
  }

  // Parses CSS text in ONE true single pass with zero string allocations for 90%+ non-color declarations!
  function parseCompactCss(src, baseHref) {
    const len = src.length;
    const rootVars = Object.create(null);
    const scopedVars = Object.create(null);
    const varRoles = Object.create(null);
    const varEdges = [];
    const edgeSet = new Set();
    const usedVars = new Set();
    const imports = [];

    function scanVarRefs(val, role) {
      if (!val.includes("var(--")) return;
      VAR_REF_RE.lastIndex = 0;
      let m;
      while ((m = VAR_REF_RE.exec(val)) !== null) {
        const vn = m[1];
        usedVars.add(vn);
        if (role) recordVarRole(varRoles, vn, role);
      }
    }

    function skipWsComments(pos, end) {
      while (pos < end) {
        const ch = src.charCodeAt(pos);
        if (ch <= 32) { pos++; continue; }
        if (ch === 47 && pos + 1 < end && src.charCodeAt(pos + 1) === 42) {
          const ce = src.indexOf("*/", pos + 2);
          if (ce === -1 || ce >= end) return end;
          pos = ce + 2;
          continue;
        }
        break;
      }
      return pos;
    }

    function parseBlock(start, insideStyleRule, hdrStart, hdrEnd) {
      let nodes = null;
      let decls = null;
      let hasMask = false;
      let hasBgUrl = false;
      let wVal = NaN, hVal = NaN, wStr = "", hStr = "", radStr = "";
      let i = start;
      let tokStart = start;
      let pDepth = 0;

      const flushDecl = (s, e) => {
        if (!insideStyleRule) return;
        s = skipWsComments(s, e);
        if (s >= e) return;

        // 1-2 char zero-allocation property prefix filter (skips display, padding, margin, flex, font, grid, align, justify, transition, transform, top, left, gap, line-height, position, z-index...)
        const c0 = src.charCodeAt(s);
        const lc0 = c0 | 32;
        if (c0 !== 45) { // not '-'
          if (lc0 === 97) { if ((src.charCodeAt(s + 1) | 32) !== 99) return; }        // only accent-color
          else if (lc0 === 102) { if ((src.charCodeAt(s + 1) | 32) !== 105) return; }  // only fill
          else if (lc0 === 109) { // only mask* or mix-blend-mode
            if ((src.charCodeAt(s + 1) | 32) !== 97) {
              const bp = "mix-blend-mode";
              let isBlend = true;
              for (let bi = 1; bi < bp.length; bi++) { if ((src.charCodeAt(s + bi) | 32) !== bp.charCodeAt(bi)) { isBlend = false; break; } }
              if (!isBlend) return;
            }
          }
          else if (lc0 === 116) { if ((src.charCodeAt(s + 1) | 32) !== 101 || (src.charCodeAt(s + 5) | 32) !== 100) return; } // only text-decoration-color
          else if (lc0 === 98 && (src.charCodeAt(s + 1) | 32) === 111 && (src.charCodeAt(s + 4) | 32) === 115 && (src.charCodeAt(s + 5) | 32) === 105) return; // box-sizing
          else if (lc0 !== 98 && lc0 !== 99 && lc0 !== 111 && lc0 !== 115 && lc0 !== 119 && lc0 !== 104) {
            return;
          }
        }

        const colon = src.indexOf(":", s);
        if (colon <= s || colon >= e) return;

        // Trim property end without slicing comments when absent
        let pe = colon;
        while (pe > s && src.charCodeAt(pe - 1) <= 32) pe--;
        const rawProp = src.slice(s, pe);
        const propClean = rawProp.includes("/*") ? stripComments(rawProp) : rawProp;
        if (!propClean) return;

        const isVar = propClean.charCodeAt(0) === 45 && propClean.charCodeAt(1) === 45;
        const prop = isVar ? propClean : propClean.toLowerCase();

        if (!isVar) {
          if (prop === "mask-image" || prop === "-webkit-mask-image" || prop === "mask" || prop === "-webkit-mask") {
            const mv = stripComments(src.slice(colon + 1, e)).replace(/\s*!important\s*$/i, "").trim().toLowerCase();
            if (mv && mv !== "none") hasMask = true;
            return;
          }
          if (prop === "width") {
            const vs = src.slice(colon + 1, e).trim();
            const n = parseFloat(vs);
            if (n > 0 && n <= 44) { wVal = n; wStr = vs; }
            return;
          }
          if (prop === "height") {
            const vs = src.slice(colon + 1, e).trim();
            const n = parseFloat(vs);
            if (n > 0 && n <= 44) { hVal = n; hStr = vs; }
            return;
          }
          if (prop === "border-radius" || prop === "border-top-left-radius") {
            radStr = src.slice(colon + 1, e).trim();
            return;
          }
          // Non-normal blend modes and mid-strength opacity on text-bearing rules break
          // the transformed palette (multiply/difference over a darkened backdrop measured
          // 1.02-2.66:1; opacity .35 text 2.93:1 and no fg colour can compensate a group
          // opacity that low). Capture them as pseudo-decls; rewriteDecls neutralizes them.
          // Opacity outside [0.30, 0.85) (hidden/disabled/subtle) and var()/calc() pass through.
          if (prop === "mix-blend-mode" || prop === "opacity") {
            const mv = stripComments(src.slice(colon + 1, e)).replace(/\s*!important\s*$/i, "").trim();
            const low = mv.toLowerCase();
            if (prop === "mix-blend-mode") {
              if (low && low !== "normal" && !low.includes("var(") && !low.includes("calc(")) {
                if (!decls) decls = [];
                decls.push({ p: prop, v: low, imp: false });
              }
            } else if (/^\d*\.?\d+%?$/.test(low)) {
              const on = low.endsWith("%") ? parseFloat(low) / 100 : parseFloat(low);
              if (on >= 0.30 && on < 0.85) {
                if (!decls) decls = [];
                decls.push({ p: prop, v: String(on), imp: false });
              }
            }
            return;
          }
          if (!COLOR_PROPS.has(prop)) return;
        }

        let vs = colon + 1;
        while (vs < e && src.charCodeAt(vs) <= 32) vs++;
        let ve = e;
        while (ve > vs && src.charCodeAt(ve - 1) <= 32) ve--;
        if (vs >= ve) return;

        let val = src.slice(vs, ve);
        if (val.includes("/*")) val = stripComments(val);
        if (!val) return;

        let imp = false;
        if (val.length >= 10 && val.indexOf("!") !== -1 && /!\s*important$/i.test(val)) {
          imp = true;
          val = val.replace(/\s*!\s*important$/i, "").trim();
          if (!val) return;
        }

        if (isVar && prop.startsWith("--vsp-")) return;
        if ((prop === "background" || prop === "background-image") && val.includes("url(")) hasBgUrl = true;
        if (!decls) decls = [];
        decls.push({ p: prop, v: val, imp });
      };

      while (i < len) {
        const c = src.charCodeAt(i);
        if (c === 47 && src.charCodeAt(i + 1) === 42) { // /*
          const ce = src.indexOf("*/", i + 2);
          if (ce === -1) { i = len; break; }
          i = ce + 2;
          continue;
        }
        if (c === 34 || c === 39) { // string
          const q = c;
          i++;
          while (i < len) {
            const qc = src.charCodeAt(i);
            if (qc === 92) { i += 2; continue; }
            if (qc === q) { i++; break; }
            i++;
          }
          continue;
        }
        if (c === 40) { pDepth++; i++; continue; }
        if (c === 41) { if (pDepth > 0) pDepth--; i++; continue; }

        if (pDepth === 0 && c === 125) { // '}' ends this block!
          if (insideStyleRule && tokStart < i) flushDecl(tokStart, i);
          i++;
          tokStart = i; // consumed: the EOF flush below must not re-flush this token (adds a stray '}')
          break;
        }

        if (pDepth === 0 && c === 59) { // ';'
          if (insideStyleRule) {
            flushDecl(tokStart, i);
          } else {
            const ts = skipWsComments(tokStart, i);
            if (ts < i && src.charCodeAt(ts) === 64 && (src.charCodeAt(ts + 1) | 32) === 105) { // '@i' -> @import
              const info = extractImportInfo(stripComments(src.slice(ts, i)), baseHref);
              if (info) imports.push(info);
            }
          }
          i++;
          tokStart = i;
          continue;
        }

        if (pDepth === 0 && c === 123) { // '{'
          const hs = skipWsComments(tokStart, i);
          if (hs < i && src.charCodeAt(hs) === 64) { // '@' at-rule block
            const header = stripComments(src.slice(hs, i));
            const atMatch = /^@([a-zA-Z0-9_-]+)\s*([\s\S]*)$/.exec(header);
            if (!atMatch || SKIP_AT_BLOCKS.has(atMatch[1].toLowerCase())) {
              i = skipBalancedBlock(src, i);
              tokStart = i;
              continue;
            }
            const atName = atMatch[1].toLowerCase();
            const cond = atMatch[2].trim();
            if (atName === "media") {
              if (/\bprint\b/i.test(cond) && !/\bscreen\b/i.test(cond)) {
                i = skipBalancedBlock(src, i);
              } else if (/^\(\s*prefers-color-scheme\s*:\s*dark\s*\)$/i.test(cond)) {
                const closeAfter = skipBalancedBlock(src, i);
                const bodyEnd = closeAfter > i + 1 && src.charCodeAt(closeAfter - 1) === 125 ? closeAfter - 1 : closeAfter;
                if (!nodes) nodes = [];
                nodes.push({ t: 3, raw: src.slice(i + 1, bodyEnd) });
                i = closeAfter;
              } else if (/prefers-color-scheme\s*:\s*dark/i.test(cond)) {
                i = skipBalancedBlock(src, i);
              } else {
                const sub = parseBlock(i + 1, insideStyleRule, hdrStart, hdrEnd);
                if (sub.nodes || sub.decls) {
                  if (!nodes) nodes = [];
                  nodes.push({ t: 2, head: header, sub });
                }
                i = sub.nextIdx;
              }
            } else if (atName === "supports" || atName === "container" || atName === "layer" || atName === "scope" || atName === "starting-style") {
              const sub = parseBlock(i + 1, insideStyleRule, hdrStart, hdrEnd);
              if (sub.nodes || sub.decls) {
                if (!nodes) nodes = [];
                nodes.push({ t: 2, head: header, sub });
              }
              i = sub.nextIdx;
            } else {
              i = skipBalancedBlock(src, i);
            }
          } else {
            // Style rule: parse body ONCE first; ONLY slice selector & check regexes if rule actually has colors!
            const sub = parseBlock(i + 1, true, hs, i);
            if (sub.decls || sub.nodes) {
              const sel = sub.sel !== null ? sub.sel : stripComments(src.slice(hs, i));
              if (sel && !isDarkScopedSelector(sel)) {
                if (!nodes) nodes = [];
                nodes.push({
                  t: 1,
                  sel,
                  decls: sub.decls,
                  nodes: sub.nodes,
                  hasMask: sub.hasMask,
                  isKnob: sub.isKnob
                });
              }
            }
            i = sub.nextIdx;
          }
          tokStart = i;
          continue;
        }

        i++;
      }

      if (insideStyleRule && i === len && tokStart < len) {
        flushDecl(tokStart, len);
      }

      let sel = null;
      let isKnob = false;
      if (decls && decls.length > 0) {
        sel = hdrEnd > hdrStart ? stripComments(src.slice(hdrStart, hdrEnd)) : "";
        if (sel && !isDarkScopedSelector(sel)) {
          const isRoot = isRootVarSelector(sel);
          const bgRole = hasMask ? "fg" : (CANVAS_SEL_RE.test(sel) ? "bg-canvas" : "bg");
          for (let k = 0; k < decls.length; k++) {
            const d = decls[k];
            const p = d.p;
            if (p.charCodeAt(0) === 45 && p.charCodeAt(1) === 45) {
              if (!CSS_RESET_KW_RE.test(d.v)) {
                const target = isRoot ? rootVars : scopedVars;
                if (isRoot || target[p] === undefined) target[p] = d.v;
              }
              usedVars.add(p);
              scanVarRefs(d.v, null);
              if (d.v.includes("url(")) {
                varRoles[p] = "conflict";
              } else {
                const deps = extractAliasVarDeps(d.v);
                if (deps) {
                  for (let di = 0; di < deps.length; di++) {
                    const ek = p + "\x1f" + deps[di];
                    if (!edgeSet.has(ek)) { edgeSet.add(ek); varEdges.push([p, deps[di]]); }
                  }
                }
              }
            } else if (p === "background" || p === "background-color" || p === "background-image") {
              scanVarRefs(d.v, bgRole);
            } else if (p === "color" || p === "fill" || p === "stroke" || p === "stop-color" || p === "caret-color" || p === "text-decoration-color" || p === "-webkit-text-fill-color") {
              scanVarRefs(d.v, "fg");
            } else if (BORDER_LONGHANDS.has(p)) {
              scanVarRefs(d.v, "border");
            } else if (BORDER_SHORTHAND_MAP[p]) {
              scanVarRefs(d.v, null);
              const bt = extractShorthandColor(d.v);
              if (bt) scanVarRefs(bt, "border");
            }
          }
          if (hasBgUrl) {
            if (wStr) decls.push({ p: "width", v: wStr, imp: false });
            if (hStr) decls.push({ p: "height", v: hStr, imp: false });
          }
          if (wVal > 0 && wVal <= 28 && hVal > 0 && hVal <= 28 && (radStr.includes("50%") || parseFloat(radStr) >= wVal * 0.36)) {
            isKnob = SWITCH_KNOB_SEL_RE.test(sel);
          }
        } else if (sel) {
          decls = null; // Dark-scoped selector -> drop decls cleanly
        }
      }

      return { nodes, decls, hasMask, isKnob, sel, nextIdx: i };
    }

    const parsed = parseBlock(0, false, 0, 0);
    return {
      nodes: parsed.nodes || [],
      rootVars,
      scopedVars,
      varRoles,
      varEdges,
      usedVars: Array.from(usedVars),
      imports
    };
  }

  function emitCompactCss(nodes, varMap, varRoles, tokens, osPrefersDark, baseHref, svgUrlsOut, definedVarSet) {
    const out = [];
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      if (n.t === 1) {
        const rewritten = n.decls && n.decls.length
          ? rewriteDecls(n.decls, n.sel, n.hasMask, n.isKnob, varMap, varRoles, tokens, baseHref, svgUrlsOut, definedVarSet)
          : [];
        const nested = n.nodes && n.nodes.length
          ? emitCompactCss(n.nodes, varMap, varRoles, tokens, osPrefersDark, baseHref, svgUrlsOut, definedVarSet)
          : "";
        if (rewritten.length || nested) {
          out.push(`${n.sel}{${rewritten.length ? rewritten.join(";") + ";" : ""}${nested}}`);
        }
      } else if (n.t === 2) {
        const innerDecls = n.sub.decls && n.sub.decls.length
          ? rewriteDecls(n.sub.decls, "", n.sub.hasMask, false, varMap, varRoles, tokens, baseHref, svgUrlsOut, definedVarSet)
          : [];
        const innerNodes = n.sub.nodes && n.sub.nodes.length
          ? emitCompactCss(n.sub.nodes, varMap, varRoles, tokens, osPrefersDark, baseHref, svgUrlsOut, definedVarSet)
          : "";
        if (innerDecls.length || innerNodes) {
          out.push(`${n.head}{${innerDecls.length ? innerDecls.join(";") + ";" : ""}${innerNodes}}`);
        }
      } else if (n.t === 3 && !osPrefersDark && n.raw) {
        out.push(resolveCssUrls(n.raw, baseHref));
      }
    }
    return out.join("\n");
  }

  function compileCssText(rawCss, baseHref, settings, osPrefersDark, extVars, extRoles) {
    const tokens = computeTokens(settings);
    const parsed = parseCompactCss(rawCss, baseHref);

    const varMap = Object.create(null);
    const definedVarSet = Object.create(null);
    if (extVars) {
      for (const k in extVars) { varMap[k] = extVars[k]; definedVarSet[k] = 1; }
    }
    for (const k in parsed.scopedVars) {
      if (varMap[k] === undefined) varMap[k] = parsed.scopedVars[k];
      definedVarSet[k] = 1;
    }
    for (const k in parsed.rootVars) {
      varMap[k] = parsed.rootVars[k];
      definedVarSet[k] = 1;
    }

    const varRoles = Object.create(null);
    if (extRoles) {
      for (const k in extRoles) recordVarRole(varRoles, k, extRoles[k]);
    }
    for (const k in parsed.varRoles) recordVarRole(varRoles, k, parsed.varRoles[k]);
    propagateVarRoles(varRoles, parsed.varEdges);

    const svgUrls = [];
    const css = emitCompactCss(parsed.nodes, varMap, varRoles, tokens, osPrefersDark, baseHref, svgUrls, definedVarSet);

    return {
      css,
      rootVars: parsed.rootVars,
      scopedVars: parsed.scopedVars,
      varRoles: parsed.varRoles,
      varEdges: parsed.varEdges,
      usedVars: parsed.usedVars,
      imports: parsed.imports,
      svgUrls
    };
  }

  function migrateConfig(raw) {
    const cfg = raw && typeof raw === "object" ? raw : {};
    const prev = cfg.schemaVersion || 0;
    // Storage is an untrusted boundary: wrong-typed values (mode:123, fgTone:"x",
    // globalEnabled:"false", sites:[...]) must degrade to defaults, not propagate.
    const isPlain = (v) => Boolean(v && typeof v === "object" && !Array.isArray(v));
    const NUM_KEYS = new Set(["bgTone", "fgTone", "warmth"]);
    const BOOL_KEYS = new Set(["dimImages", "crispFonts", "protectMedia", "protectCanvas", "enabled"]);
    const MODES = ["smart", "oled", "palette", "filter"];
    function cleanSettings(src, base) {
      const out = { ...base };
      if (!isPlain(src)) return out;
      for (const k in src) {
        if (k === "mode") { if (MODES.includes(src[k])) out[k] = src[k]; }
        else if (NUM_KEYS.has(k)) {
          const rawN = src[k];
          const n = (typeof rawN === "number" || (typeof rawN === "string" && rawN.trim() !== "")) ? Number(rawN) : NaN;
          if (Number.isFinite(n)) out[k] = n;
        }
        else if (BOOL_KEYS.has(k)) { if (typeof src[k] === "boolean") out[k] = src[k]; }
        else out[k] = src[k];
      }
      return out;
    }
    const top = {
      uiLang: (cfg.uiLang === "en" || cfg.uiLang === "tr") ? cfg.uiLang : undefined,
      globalEnabled: typeof cfg.globalEnabled === "boolean" ? cfg.globalEnabled : true,
      listMode: cfg.listMode === "whitelist" ? "whitelist" : "all",
      autoSkipDark: typeof cfg.autoSkipDark === "boolean" ? cfg.autoSkipDark : true
    };
    if (prev >= SCHEMA_VERSION) {
      const sites = {};
      if (isPlain(cfg.sites)) {
        for (const host in cfg.sites) {
          if (isPlain(cfg.sites[host])) sites[host] = cleanSettings(cfg.sites[host], {});
        }
      }
      return {
        schemaVersion: SCHEMA_VERSION,
        ...top,
        defaults: cleanSettings(cfg.defaults, DEFAULTS.defaults),
        sites
      };
    }
    const cleanedSites = {};
    for (const [host, s] of Object.entries(cfg.sites || {})) {
      if (s && typeof s === "object" && typeof s.enabled === "boolean") {
        cleanedSites[host] = { enabled: s.enabled };
      }
    }
    // v7 -> v8 keeps every tuned slider (bgTone/fgTone/warmth/mode...) and site rule,
    // but drops the old implicit photo-softening default once.
    const keepDefaults = prev === 7 && isPlain(cfg.defaults) ? cfg.defaults : {};
    const defaults = cleanSettings(keepDefaults, DEFAULTS.defaults);
    if (prev === 7) defaults.dimImages = false;
    return {
      schemaVersion: SCHEMA_VERSION,
      ...top,
      defaults,
      sites: cleanedSites,
      __migrated: true
    };
  }

  root.__VesperaEngine = {
    SCHEMA_VERSION,
    DEFAULTS,
    COLOR_PROPS,
    BORDER_LONGHANDS,
    BORDER_SHORTHAND_MAP,
    clamp,
    fnv1a,
    rgbToOklab,
    rgbToLum,
    oklchToRgb,
    rgbToHex,
    computeTokens,
    isTransparentKw,
    parseColor,
    transformColor,
    transformGradient,
    transformShadow,
    transformVarDefValue,
    extractShorthandColor,
    resolveVars,
    resolveUrl,
    resolveCssUrls,
    isDarkScopedSelector,
    isRootVarSelector,
    CSS_RESET_KW_RE,
    recordVarRole,
    extractAliasVarDeps,
    propagateVarRoles,
    classifySemanticVarName,
    mapSvgColor,
    rewriteSvgXml,
    rewriteInlineSvgDataUri,
    rewriteCutoutRgbaPixels,
    rewriteDarkIconRgbaPixels,
    isOpaqueWhitePlate,
    rewriteDecls,
    parseCompactCss,
    emitCompactCss,
    compileCssText,
    migrateConfig
  };
})(typeof globalThis !== "undefined" ? globalThis : self);
