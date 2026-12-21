// content.js - Vespera v4.4 Zero-Lag Modular AdoptedStyleSheets & Batched Viewport Engine
(() => {
  "use strict";

  // Guard against a second programmatic injection (install/update re-theme path). The isolated
  // world is shared by every executeScript call from this extension, so this is per-frame.
  // Versioned: a real extension update must be allowed to boot over an orphaned old instance.
  const VSP_BOOT_VERSION = chrome.runtime.getManifest().version;
  if (globalThis.__vspBooted === VSP_BOOT_VERSION) return;
  globalThis.__vspBooted = VSP_BOOT_VERSION;

  const E = globalThis.__VesperaEngine;
  if (!E) { delete globalThis.__vspBooted; return; }

  const IS_TOP = (() => {
    try { return window.self === window.top; } catch { return false; }
  })();

  // Zero-allocation immediate bailout on known ad / telemetry / pixel subframes.
  // NOTE: a frame that starts `display:none` and is revealed later (notification modals,
  // chat widgets) must NOT be skipped here - it would stay light forever inside a dark page.
  if (!IS_TOP) {
    const h = location.hostname || "";
    if (/(?:^|\.)(?:doubleclick\.net|googlesyndication\.com|googletagmanager\.com|google-analytics\.com|googleadservices\.com|criteo\.(?:com|net)|taboola\.com|outbrain\.com|hotjar\.com|clarity\.ms|facebook\.net|connect\.facebook\.com|tiktokw\.us|adjust\.com|appsflyer\.com|scorecardresearch\.com|quantserve\.com)$/i.test(h)) {
      return;
    }
  }

  const FAST_KEY = "vespera_fast_v4";
  const HOST = (() => {
    if (IS_TOP && location.hostname) return location.hostname;
    try {
      const ao = location.ancestorOrigins;
      if (ao && ao.length > 0 && ao[ao.length - 1] !== "null") {
        const u = new URL(ao[ao.length - 1]).hostname;
        if (u) return u;
      }
    } catch { /* ignore */ }
    try {
      if (document.referrer) {
        const u = new URL(document.referrer).hostname;
        if (u) return u;
      }
    } catch { /* ignore */ }
    return location.hostname || "";
  })();

  const SUPPORTS_ADOPTED = (() => {
    try {
      return typeof CSSStyleSheet === "function" && Array.isArray(document.adoptedStyleSheets);
    } catch { return false; }
  })();

  const NON_VISUAL = new Set([
    "SCRIPT", "STYLE", "LINK", "META", "HEAD", "TITLE", "BASE", "NOSCRIPT", "TEMPLATE",
    "VIDEO", "AUDIO", "PICTURE", "SOURCE", "TRACK", "CANVAS", "IFRAME", "OBJECT",
    "EMBED", "MAP", "AREA", "BR", "WBR", "PARAM"
  ]);
  const FORM_TAGS = new Set(["INPUT", "TEXTAREA", "SELECT", "BUTTON", "TD", "TH"]);
  const INLINE_HINT_RE = /color|background|border|shadow|fill|stroke|opacity/i;


  // ---------- Core Base Stylesheet (Zero `filter:` on <html> in smart/oled -> 100% ClearType!) ----------

  const CORE_CSS = `
html[data-vsp="smart"],html[data-vsp="oled"]{
  color-scheme:dark;
  background-color:var(--vsp-base,#1a1d22);
}
:where(html[data-vsp="smart"],html[data-vsp="oled"]),
:where(html[data-vsp="smart"] body,html[data-vsp="oled"] body){
  background-color:var(--vsp-base,#1a1d22);
  color:var(--vsp-fg,#cbd0d8);
}
:where(html[data-vsp="smart"],html[data-vsp="oled"]) :where(
  input:not([type="checkbox"]):not([type="radio"]):not([type="range"]):not([type="color"]):not([type="file"]):not([type="image"]):not([type="button"]):not([type="submit"]):not([type="reset"]),
  textarea,select
){
  background-color:var(--vsp-well,#202329);
  color:var(--vsp-fg,#cbd0d8);
  border-color:var(--vsp-bd,#3c414b);
  color-scheme:dark;
}
/* Native <select> arrow + dropdown list: the UA caret is painted black unless the control
   itself declares a dark color-scheme, and an unthemed option list renders black-on-white. */
:where(html[data-vsp="smart"],html[data-vsp="oled"]) select{
  color-scheme:dark!important;
}
:where(html[data-vsp="smart"],html[data-vsp="oled"]) select option{
  background-color:var(--vsp-elev,#202329);
  color:var(--vsp-fg,#cbd0d8);
}
:where(html[data-vsp="smart"],html[data-vsp="oled"]) :where(input[type="checkbox"],input[type="radio"]){
  color-scheme:dark;
  accent-color:#4c8bf5;
}
html[data-vsp="smart"] :is(input,textarea,select):-webkit-autofill,
html[data-vsp="oled"] :is(input,textarea,select):-webkit-autofill{
  -webkit-box-shadow:0 0 0 1000px var(--vsp-well,#202329) inset!important;
  -webkit-text-fill-color:var(--vsp-fg,#cbd0d8)!important;
  caret-color:var(--vsp-fg,#cbd0d8)!important;
}
html[data-vsp-crisp="1"] body{
  -webkit-font-smoothing:antialiased;
  -moz-osx-font-smoothing:grayscale;
}
html[data-vsp="smart"] ::selection,html[data-vsp="oled"] ::selection,html[data-vsp="palette"] ::selection{
  background-color:rgba(88,154,230,.32);color:#eef1f6;
}
html[data-vsp="smart"] :is(input,textarea):not(#_vsp1#_vsp2#_vsp3)::placeholder,html[data-vsp="oled"] :is(input,textarea):not(#_vsp1#_vsp2#_vsp3)::placeholder,html[data-vsp="palette"] :is(input,textarea):not(#_vsp1#_vsp2#_vsp3)::placeholder{
  color:var(--vsp-muted,#9ca3b0)!important;opacity:1;
}
/* Gentle anti-glare photo softening (bitmap <img> only, 0 filter on text -> 100% ClearType!) */
html[data-vsp="smart"][data-vsp-dim="1"] img:not([src$=".svg" i]):not([src*=".svg?" i]):not([src^="data:image/svg" i]):not([data-v-img]),
html[data-vsp="oled"][data-vsp-dim="1"] img:not([src$=".svg" i]):not([src*=".svg?" i]):not([src^="data:image/svg" i]):not([data-v-img]){
  filter:brightness(.86) contrast(1.02);
  transition:filter .16s ease;
}
html[data-vsp="smart"][data-vsp-dim="1"] :is(img:hover,a:hover img):not([data-v-img]),
html[data-vsp="oled"][data-vsp-dim="1"] :is(img:hover,a:hover img):not([data-v-img]){
  filter:brightness(.97) contrast(1.01);
}
html[data-vsp="smart"] img[data-v-img="rewritten"],
html[data-vsp="oled"] img[data-v-img="rewritten"]{
  filter:none!important;
}
html[data-vsp="smart"] img[data-v-img="inv"],
html[data-vsp="oled"] img[data-v-img="inv"]{
  filter:invert(.83) hue-rotate(180deg)!important;
}
/* CSS-background raster wordmarks (white plate PNG/WebP painted via background-image) */
html[data-vsp="smart"] :is([data-v-fbl="1"]):not(#_vsp1#_vsp2#_vsp3),
html[data-vsp="oled"] :is([data-v-fbl="1"]):not(#_vsp1#_vsp2#_vsp3){
  filter:invert(var(--vsp-inv,.86)) hue-rotate(180deg)!important;
}
html[data-vsp="palette"] [data-v-fbl="1"]{
  filter:invert(var(--vsp-inv,.86)) hue-rotate(180deg)!important;
}
/* Zero-JS SVG default fill inheritance (covers <svg><use href="#sprite"> too) */
:where(html[data-vsp="smart"],html[data-vsp="oled"]) :where(svg:not([fill])){
  fill:currentColor;
}
/* Disabled controls must still LOOK disabled. A pale "not yet valid" CTA (#ef8f93) is themed into a
   deep saturated maroon, which the user reads as an enabled primary button. Washing the control out
   keeps its own hue but drops emphasis, so disabled state survives theming on any palette. */
html[data-vsp="smart"] :is(button,[role="button"],input[type="submit"],input[type="button"],input[type="reset"]):is(:disabled,[aria-disabled="true"]),
html[data-vsp="oled"] :is(button,[role="button"],input[type="submit"],input[type="button"],input[type="reset"]):is(:disabled,[aria-disabled="true"]){
  filter:grayscale(.3) opacity(.6)!important;
  cursor:not-allowed!important;
}
/* Mode 3: Static Palette (0 JS rewriting) */
html[data-vsp="palette"]{color-scheme:dark!important;background-color:var(--vsp-base,#1a1d22)!important;min-height:100vh!important;}
html[data-vsp="palette"] body{background-color:var(--vsp-base,#1a1d22)!important;color:var(--vsp-fg,#cbd0d8)!important;}
html[data-vsp="palette"] :where(section,main,article,aside,header,footer,nav,dialog,table,thead,tbody,tfoot,tr,th,td,blockquote,pre,code,div,ul,ol,li,dl,form,fieldset){
  background-color:var(--vsp-elev,#272b32)!important;color:var(--vsp-fg,#cbd0d8)!important;border-color:var(--vsp-bd,#3c414b)!important;
}
html[data-vsp="palette"] :where(p,span,h1,h2,h3,h4,h5,h6,li,dt,dd,label,caption,legend,strong,em,small,b){color:var(--vsp-fg,#cbd0d8)!important;}
html[data-vsp="palette"] a{color:#7aaef8!important;}
html[data-vsp="palette"] a:visited{color:#b29ef5!important;}
html[data-vsp="palette"] :where(input,textarea,select,button){background-color:var(--vsp-well,#202329)!important;color:var(--vsp-fg,#cbd0d8)!important;border-color:var(--vsp-bd,#3c414b)!important;}
/* Mode 4: GPU Invert fallback */
html[data-vsp="filter"]{background-color:#fff!important;min-height:100vh!important;color-scheme:light!important;filter:invert(.89) hue-rotate(180deg)!important;}
html[data-vsp="filter"]:has(:fullscreen){filter:none!important;background-color:#000!important;}
html[data-vsp="filter"][data-vsp-media="1"] :is(img,video,picture,embed,object,iframe[src*="youtube"],iframe[src*="youtu.be"],iframe[src*="vimeo"],iframe[src*="twitch"],iframe[src*="maps"]){filter:invert(1) hue-rotate(180deg)!important;}
html[data-vsp="filter"][data-vsp-canvas="1"] canvas{filter:invert(1) hue-rotate(180deg)!important;}
`;

  // ---------- Runtime State ----------

  let currentConfig = null;
  let effective = { ...E.DEFAULTS.defaults };
  let tokens = E.computeTokens(effective);
  let detectedNativeDark = false;
  let lastState = { active: false, reason: "init", mode: "smart", host: HOST };
  let engineActive = false;

  // Modular per-sheet CSSStyleSheets (0 DOM <style> nodes -> 0 hydration mismatches & instant incremental updates!)
  let coreSheet = null;
  let varSheet = null;
  let iconSheet = null;
  let guardSheet = null;
  let noTransSheet = null;
  let fallbackStyleEls = null;

  let localSheetState = new WeakMap(); // CSSStyleSheet -> { parsed, srcSig, ruleLen, outSheet, outSig, svgUrls }
  // Same stylesheet URL, different CSSStyleSheet object: client-side routing and CSS-in-JS
  // frameworks re-insert <link> tags for bundles that are already loaded, and every new tag is
  // a new object the CSSStyleSheet WeakMap has never seen. Re-walking the CSSOM for it is pure
  // repeated work (one GitHub brand bundle costs ~50 ms and was parsed four times per load),
  // so the parse tree is shared per URL.
  const urlSheetState = new Map();       // absolute href -> { parsed, ruleLen }
  const URL_SHEET_LIMIT = 96;
  const opaqueSheets = new WeakSet();    // cross-origin sheets whose cssRules throw -> never probe twice
  const remoteSheets = new Map();        // url -> { rootVars, scopedVars, varRoles, usedVars, imports, svgUrls, outSheet, css, varHash, paletteKey, inflightHash }
  const svgCssCache = new Map();         // `${url}|${fgHex}` -> dataUri | null
  const svgCssRules = new Map();         // `${sel}\x1f${url}` -> { sel, url, imp }
  const svgPending = new Set();

  let globalVars = Object.create(null);
  let globalDefinedSet = Object.create(null);
  let globalRoles = Object.create(null);
  let colorUsedVars = new Set();
  let lastSheetCount = 0;
  let lastSyncKey = null;
  let sheetVersion = 0; // bumped per applied sync; cheap validity sig for read caches
  // A remote compile reply changes the compiled sheet; the next sync pass must apply it even
  // though header vars/sheet count look identical (sheetsUnchanged would skip it otherwise).
  let remoteDirty = false;

  // Shadow DOM tracking via WeakRef (0 detached DOM retention!)
  const seenShadows = new WeakSet();
  let shadowRefs = [];

  // Guard rules (inline [style] + batched Read->Write viewport safety net)
  const guardMap = new Map();            // sig -> { id, bg, role, bgImg, fg, bd, pseudo }
  const guardById = new Map();           // id -> entry (lets a re-audit ignore its own guarded border colour)
  let guardSeq = 0;
  let guardDirty = false;
  let lastGuardKey = "";
  let lastInlineScanKey = "";
  let guardRuleKeys = [];               // emitted rule order (document sheet only)
  let guardRuleCss = [];                // matching rule text
  let guardIndex = new Map();           // key -> rule index inside the @layer block
  let guardCssMap = new Map();          // key -> last written rule text
  let guardSheetRef = null;             // sheet the index maps belong to
  let guardLayerRule = null;            // CSSLayerBlockRule holding the rules

  // Element-level SVG background-icon recolor (mask-image sprites, inline background-image icons)
  const iconGuardMap = new Map();        // abs url -> { id, url, uri, uriKey, inflight }
  let iconGuardSeq = 0;
  // Raster background textures sampled once per URL: "pending" | null | { cov, lum }
  const bgTexStats = new Map();
  let lastInvalidate = 0;

  // Strict Read->Write viewport audit state (NO 15,000-node IntersectionObserver!)
  let auditedEls = new WeakSet();
  // Elements skipped because they were not painted yet (display:none, visibility:hidden,
  // zero-area). A `class`/`open`/`hidden` flip later reveals them, so they must be re-audited
  // instead of staying locked out (white accordions, dropdowns, tab panels).
  let collapsedEls = new WeakSet();
  // Elements that already carry OUR background-colour guard. Text carriers are re-checked on
  // every pass, so without this the same row would re-intern its guard (and re-write the
  // attribute) on every slice.
  let bgGuardedEls = new WeakSet();
  const pendingRevealEls = new Set();
  const pendingVisibleEls = new Map(); // offscreen subtree root -> [doc top, doc bottom] when skipped
  let lastPendingLightCrawlAt = 0;     // throttles the layout-shift fallback crawl from lightWatchSample
  let lastMutAt = 0;                   // gates the per-pass text recheck after the page has gone quiet
  let lastCssInJsCheckAt = 0;          // throttles the full stylesheet walk in the mutation callback
  let revealTimer = 0;
  let auditQueue = [];
  let auditRaf = 0;
  let auditTimer = 0;
  let syncTimer = 0;
  let scrollTimer = 0;
  let interactTimer = 0;
  let resizeTimer = 0;
  let mutObserver = null;
  const MUT_OBS_OPTS = {
    childList: true,
    subtree: true,
    attributes: true,
    attributeFilter: ["style", "rel", "media", "disabled", "href", "src", "class", "hidden", "open", "aria-expanded", "aria-hidden"]
  };
  const pendingInlineEls = new Set();
  const pendingSubtrees = new Set();
  let mutFlushTimer = 0;

  // Low-priority idle queue for SVG & transparent-cutout raster logos/icons (never blocks paint!)
  const mediaQueue = [];
  const mediaQueuedEls = new WeakSet();
  const imgResultCache = new Map();      // `${url}|${fgHex}` -> dataUri | null
  let mediaActive = 0;
  let mediaIdleId = 0;
  // Dark monochrome background icons (CSS background-image or <img> whose visible pixels come
  // from `background:url(...)` on a 1x1 cleardot src - Gmail `img.ajz` "show details" caret).
  const bgIconQueue = [];
  const bgIconQueued = new WeakMap();    // el -> Set(`${pseudo}|${url}`)
  const bgIconCache = new Map();         // `${pseudo}|${url}|${fgHex}` -> dataUri | null
  let bgIconActive = 0;
  let bgIconIdleId = 0;
  let localCanvas = null;
  let localCtx = null;

  const rIC = typeof requestIdleCallback === "function"
    ? (fn) => requestIdleCallback(fn, { timeout: 600 })
    : (fn) => setTimeout(() => fn({ timeRemaining: () => 8 }), 40);

  // ---------- AdoptedStyleSheets Manager (with XML/Legacy Fallback) ----------

  function makeSheet(cssText = "") {
    const s = new CSSStyleSheet();
    s.__vsp = true;
    s.__vspText = cssText;
    if (cssText) s.replaceSync(cssText);
    return s;
  }

  function setSheetText(sheet, text) {
    if (sheet.__vspText === text) return;
    sheet.__vspText = text;
    try { sheet.replaceSync(text); } catch { /* ignore rare invalid rule */ }
  }

  function applyAdoptedList(targetDoc, ourSheets) {
    if (SUPPORTS_ADOPTED && targetDoc && Array.isArray(targetDoc.adoptedStyleSheets)) {
      const cur = targetDoc.adoptedStyleSheets;
      const foreign = [];
      for (let i = 0; i < cur.length; i++) {
        if (!cur[i].__vsp) foreign.push(cur[i]);
      }
      const next = foreign.concat(ourSheets);
      if (cur.length === next.length) {
        let same = true;
        for (let i = 0; i < cur.length; i++) {
          if (cur[i] !== next[i]) { same = false; break; }
        }
        if (same) return;
      }
      targetDoc.adoptedStyleSheets = next;
      return;
    }
    // Fallback for non-HTML frames without adoptedStyleSheets
    if (targetDoc === document) {
      if (!fallbackStyleEls) fallbackStyleEls = document.createElement("style");
      fallbackStyleEls.setAttribute("data-vsp-fb", "1");
      const combined = ourSheets.map((s) => s.__vspText || "").filter(Boolean).join("\n");
      if (fallbackStyleEls.textContent !== combined) fallbackStyleEls.textContent = combined;
      const host = document.documentElement || document.head;
      if (host && fallbackStyleEls.parentNode !== host) host.appendChild(fallbackStyleEls);
    }
  }

  function removeAdoptedList(targetDoc) {
    if (SUPPORTS_ADOPTED && targetDoc && Array.isArray(targetDoc.adoptedStyleSheets)) {
      const cur = targetDoc.adoptedStyleSheets;
      const kept = cur.filter((s) => !s.__vsp);
      if (kept.length !== cur.length) targetDoc.adoptedStyleSheets = kept;
    }
    if (targetDoc === document && fallbackStyleEls && fallbackStyleEls.parentNode) {
      fallbackStyleEls.remove();
    }
  }

  function ensureCoreSheet() {
    if (!coreSheet) {
      coreSheet = SUPPORTS_ADOPTED ? makeSheet(CORE_CSS) : { __vsp: true, __vspText: CORE_CSS };
    }
    if (!varSheet) varSheet = SUPPORTS_ADOPTED ? makeSheet("") : { __vsp: true, __vspText: "" };
    if (!iconSheet) iconSheet = SUPPORTS_ADOPTED ? makeSheet("") : { __vsp: true, __vspText: "" };
    if (!guardSheet) guardSheet = SUPPORTS_ADOPTED ? makeSheet("") : { __vsp: true, __vspText: "" };
  }

  // ---------- Pre-config canvas paint (kills the white flash before storage replies) ----------
  // Runs synchronously at document_start, before the parser builds any visible content and
  // long before `chrome.storage.local.get` calls back. Only html/body background + color-scheme
  // are touched; the element-level theme still comes from the normal engine once config lands.
  const EARLY_BASE_ID = "__vsp_early_base";
  const CURTAIN_ID = "__vsp_curtain";
  const EARLY_KEY = "__vsp_palette_v1";
  const EARLY_NAME_RE = /^__vsp=(rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\)|#[0-9a-f]{3,6})$/i;
  let earlyBaseEl = null;
  let earlyBaseObs = null;
  // The curtain lives in its own <style> so the pre-probe base colors can be stripped
  // (native-dark sampling needs the page's real colors) without uncovering the viewport.
  let curtainEl = null;
  // A dark surface at DOMContentLoaded is provisional until the recheck probes confirm it:
  // holds the curtain up so a light app behind a dark loader never paints natively.
  let provisionalDark = false;
  // The curtain is armed once per document, at document_start, and dropped exactly once.
  // Re-arming it later (after the engine or a skip decision removed the early base) would
  // black out a page that is already painted.
  let curtainDropped = false;
  let curtainTimer = 0;
  // Set in installEarlyBase, the moment the curtain actually goes up. The drop thresholds
  // (260 ms minimum / 220 ms stable, in curtainTick) are measured from here, not from the
  // first poll tick - which used to sit behind the config reply plus a 70 ms poll delay,
  // adding ~85 ms of pure idle curtain-on-blank-screen to every cold page.
  let curtainArmedAt = 0;
  // The curtain stays up while the parser is still loading or the page has not rendered any
  // content yet; 4 s is only the safety cap for an app that never renders.
  const CURTAIN_MAX_MS = 4000;

  function validEarlyColor(v) {
    return Boolean(v && (/^#[0-9a-f]{3,6}$/i.test(v) || /^rgb\(\s*\d{1,3}\s*,\s*\d{1,3}\s*,\s*\d{1,3}\s*\)$/.test(v)));
  }

  function readEarlyBase() {
    // window.name survives cross-origin navigations in the same tab, so it carries the
    // palette the user is actually on now (even if this origin's localStorage is stale).
    try {
      const n = window.name || "";
      if (EARLY_NAME_RE.test(n)) return n.slice(6);
    } catch { /* ignore */ }
    try {
      const v = localStorage.getItem(EARLY_KEY);
      if (validEarlyColor(v)) return v;
    } catch { /* storage blocked */ }
    return "";
  }

  function rememberEarlyBase(color) {
    if (!validEarlyColor(color)) return;
    try { localStorage.setItem(EARLY_KEY, color); } catch { /* storage blocked */ }
    try {
      const n = window.name || "";
      if (!n || n.startsWith("__vsp=")) window.name = "__vsp=" + color;
    } catch { /* ignore */ }
  }

  function forgetEarlyBase() {
    try { localStorage.removeItem(EARLY_KEY); } catch { /* ignore */ }
    try { if ((window.name || "").startsWith("__vsp=")) window.name = ""; } catch { /* ignore */ }
  }

  function ensureCurtainStyle(root) {
    if (curtainEl) return;
    const existing = root.querySelector(`#${CURTAIN_ID}`);
    if (existing) { curtainEl = existing; return; }
    const cs = document.createElement("style");
    cs.id = CURTAIN_ID;
    // The `data-vsp-c` curtain covers the viewport until the first audit pass has guarded
    // the visible tree: it is the only way to keep a page that paints `main` white 250 ms
    // after its shell from showing that white band at all. Pseudo-element, so it steals no
    // node from the page, and `pointer-events:none` keeps clicks working while it fades.
    cs.textContent = `html[data-vsp-c]::after{content:"";position:fixed;inset:0;` +
      `background:var(--vsp-base,#121212);z-index:2147483646;pointer-events:none}`;
    (root.head || root).appendChild(cs);
    curtainEl = cs;
  }

  function installEarlyBase() {
    if (earlyBaseEl) return;
    const root = document.documentElement;
    if (!root) {
      // document_start can fire a hair before <html> exists in some Chrome builds.
      if (earlyBaseObs) return;
      earlyBaseObs = new MutationObserver(() => {
        if (!document.documentElement) return;
        earlyBaseObs.disconnect();
        earlyBaseObs = null;
        installEarlyBase();
      });
      try { earlyBaseObs.observe(document, { childList: true }); } catch { /* ignore */ }
      return;
    }
    ensureCurtainStyle(root);
    if (root.querySelector(`#${EARLY_BASE_ID}`)) {
      earlyBaseEl = root.querySelector(`#${EARLY_BASE_ID}`);
      return;
    }
    // Seed the variable with the palette this origin used last time, so an OLED or
    // tone-shifted profile paints its real color on the very first frame instead of
    // showing the default gray and then snapping darker.
    const known = readEarlyBase();
    if (known) {
      try { root.style.setProperty("--vsp-base", known); } catch { /* ignore */ }
    }
    const st = document.createElement("style");
    st.id = EARLY_BASE_ID;
    // #121212 is Chrome's own dark canvas: between smart (#1b1c1d) and OLED (#0a0a0b),
    // so the first frame never snaps visibly when no cached tone exists yet.
    st.textContent = `:root{color-scheme:dark!important}` +
      `html,body{background-color:var(--vsp-base,#121212)!important}`;
    (root.head || root).appendChild(st);
    earlyBaseEl = st;
    if (!curtainDropped) {
      if (!curtainArmedAt) curtainArmedAt = performance.now();
      try { root.setAttribute("data-vsp-c", "1"); } catch { /* ignore */ }
      if (!curtainTimer) curtainTimer = setTimeout(curtainFailsafe, CURTAIN_MAX_MS);
    }
  }

  // Safety net for a page whose engine never starts (storage never replies): the curtain must
  // not outlive the cap. While the parser is still loading it is extended (hard stop at 2x),
  // because dropping it there uncovers a shell that has not rendered its app yet.
  function curtainFailsafe() {
    curtainTimer = 0;
    if (curtainDropped) return;
    if (provisionalDark) { curtainTimer = setTimeout(curtainFailsafe, 400); return; }
    const armed = curtainArmedAt || 0;
    if (armed && document.readyState === "loading" && performance.now() - armed < CURTAIN_MAX_MS * 2) {
      curtainTimer = setTimeout(curtainFailsafe, 400);
      return;
    }
    dropCurtain();
  }

  function dropCurtain() {
    if (curtainDropped) return true;
    if (provisionalDark) return false;
    curtainDropped = true;
    if (curtainTimer) { clearTimeout(curtainTimer); curtainTimer = 0; }
    if (curtainPoll) { clearTimeout(curtainPoll); curtainPoll = 0; }
    try {
      const root = document.documentElement;
      if (root && root.hasAttribute("data-vsp-c")) root.removeAttribute("data-vsp-c");
    } catch { /* ignore */ }
    if (curtainEl && curtainEl.parentNode) curtainEl.remove();
    curtainEl = null;
    if (engineActive) startLightWatch();
    return true;
  }

  // Removes only the forced canvas colors; the curtain stays up.
  function removeEarlyColors() {
    if (earlyBaseObs) { earlyBaseObs.disconnect(); earlyBaseObs = null; }
    if (earlyBaseEl && earlyBaseEl.parentNode) earlyBaseEl.remove();
    earlyBaseEl = null;
  }

  function removeEarlyBase() {
    removeEarlyColors();
    dropCurtain();
  }

  // ---------- Fast CSSOM Extractor (for same-origin <link> & runtime CSS-in-JS sheets) ----------

  const BORDER_SH_KEYS = Object.keys(E.BORDER_SHORTHAND_MAP);
  const BORDER_COLOR_SH_KEYS = ["border-color", "border-inline-color", "border-block-color"];

  function extractFromCssRules(ruleList, baseHref) {
    const rootVars = Object.create(null);
    const scopedVars = Object.create(null);
    const varRoles = Object.create(null);
    const varEdges = [];
    const edgeSet = new Set();
    const usedVars = new Set();
    const imports = [];

    const scanRefs = (val, role) => {
      if (!val || !val.includes("var(--")) return;
      const re = /var\(\s*(--[a-zA-Z0-9_-]+)/g;
      let m;
      while ((m = re.exec(val)) !== null) {
        usedVars.add(m[1]);
        if (role) E.recordVarRole(varRoles, m[1], role);
      }
    };

    const walk = (list) => {
      const nodes = [];
      if (!list) return nodes;
      for (let i = 0; i < list.length; i++) {
        const rule = list[i];
        if (rule.type === 1) {
          const sel = rule.selectorText || "";
          if (E.isDarkScopedSelector(sel)) continue;
          const st = rule.style;
          const decls = [];
          const m1 = st.getPropertyValue("-webkit-mask-image") || st.getPropertyValue("mask-image");
          const m2 = st.getPropertyValue("-webkit-mask") || st.getPropertyValue("mask");
          const hasMask = Boolean((m1 && m1.trim() !== "none") || (m2 && m2.trim() !== "none"));
          const isRootSel = E.isRootVarSelector(sel);
          const isCanvas = /^\s*(?::root|html|body)(?:\.[a-z0-9_-]+|\[[^\]]+\])*\s*$/i.test(sel);
          const bgRole = hasMask ? "fg" : (isCanvas ? "bg-canvas" : "bg");

          let hasPendingBg = false;
          let hasPendingBd = false;
          let hasPendingOut = false;
          for (let j = 0; j < st.length; j++) {
            const p = st[j];
            if (p.charCodeAt(0) === 45 && p.charCodeAt(1) === 45) {
              if (p.startsWith("--vsp-")) continue;
              const v = st.getPropertyValue(p).trim();
              if (!v || E.CSS_RESET_KW_RE.test(v)) continue;
              if (isRootSel) rootVars[p] = v;
              else if (scopedVars[p] === undefined) scopedVars[p] = v;
              usedVars.add(p);
              scanRefs(v, null);
              if (v.includes("url(")) {
                varRoles[p] = "conflict";
              } else {
                const deps = E.extractAliasVarDeps(v);
                if (deps) {
                  for (let di = 0; di < deps.length; di++) {
                    const ek = p + "\x1f" + deps[di];
                    if (!edgeSet.has(ek)) { edgeSet.add(ek); varEdges.push([p, deps[di]]); }
                  }
                }
              }
              decls.push({ p, v, imp: Boolean(st.getPropertyPriority(p)) });
              continue;
            }
            if (p === "width" || p === "height") {
              const v = st.getPropertyValue(p).trim();
              if (parseFloat(v) <= 44) decls.push({ p, v, imp: false });
              continue;
            }
            if (!E.COLOR_PROPS.has(p)) continue;
            const v = st.getPropertyValue(p).trim();
            if (!v) {
              if (p === "background-color" || p === "background-image") hasPendingBg = true;
              else if (p === "outline-color") hasPendingOut = true;
              else if (E.BORDER_LONGHANDS.has(p)) hasPendingBd = true;
              continue;
            }
            decls.push({ p, v, imp: Boolean(st.getPropertyPriority(p)) });
            if (p === "background-color" || p === "background-image" || p === "background") scanRefs(v, bgRole);
            else if (p === "color" || p === "fill" || p === "stroke" || p === "stop-color" || p === "caret-color" || p === "text-decoration-color" || p === "-webkit-text-fill-color") scanRefs(v, "fg");
            else if (E.BORDER_LONGHANDS.has(p)) scanRefs(v, "border");
          }

          // Chromium CSSOM pending-substitution shorthand recovery (`background: var(--x)`, `border-color: var(--y)`, `border: 1px solid var(--z)`)
          if (hasPendingBg) {
            const bsh = st.getPropertyValue("background").trim();
            if (bsh) {
              decls.push({ p: "background", v: bsh, imp: Boolean(st.getPropertyPriority("background")) });
              scanRefs(bsh, bgRole);
            }
          }
          if (hasPendingBd || hasPendingOut) {
            if (hasPendingBd) {
              for (let k = 0; k < BORDER_COLOR_SH_KEYS.length; k++) {
                const ck = BORDER_COLOR_SH_KEYS[k];
                const cv = st.getPropertyValue(ck).trim();
                if (cv) {
                  decls.push({ p: ck, v: cv, imp: Boolean(st.getPropertyPriority(ck)) });
                  scanRefs(cv, "border");
                }
              }
            }
            for (let k = 0; k < BORDER_SH_KEYS.length; k++) {
              const sk = BORDER_SH_KEYS[k];
              if (sk === "outline" ? !hasPendingOut : !hasPendingBd) continue;
              const sv = st.getPropertyValue(sk).trim();
              if (sv) {
                decls.push({ p: sk, v: sv, imp: Boolean(st.getPropertyPriority(sk)) });
                scanRefs(sv, null);
                const bt = E.extractShorthandColor(sv);
                if (bt) scanRefs(bt, "border");
              }
            }
          }

          const wv = parseFloat(st.getPropertyValue("width"));
          const hv = parseFloat(st.getPropertyValue("height"));
          const rad = st.getPropertyValue("border-radius") || st.getPropertyValue("border-top-left-radius") || "";
          const isKnob = Boolean(
            /(?:switch|toggle|slider)[-\w]*(?:::?before|::?after|\s+\.[-\w]*(?:knob|thumb|dot|circle|handle))|\.[-\w]*(?:switch|toggle)[-\w]*(?:knob|thumb|handle)(?![-\w])/i.test(sel) &&
            wv > 0 && wv <= 28 && hv > 0 && hv <= 28 && (rad.includes("50%") || parseFloat(rad) >= wv * 0.36)
          );
          const nested = rule.cssRules && rule.cssRules.length ? walk(rule.cssRules) : [];
          if (decls.length || nested.length) {
            nodes.push({ t: 1, sel, decls, nodes: nested, hasMask, isKnob });
          }
        } else if (rule.type === 3) { // @import
          const media = rule.media && rule.media.mediaText ? rule.media.mediaText.trim() : "";
          if (media && /\bprint\b/i.test(media) && !/\bscreen\b/i.test(media)) continue;
          const impUrl = E.resolveUrl(rule.href || (rule.styleSheet && rule.styleSheet.href) || "", baseHref);
          let ok = false;
          try {
            if (rule.styleSheet && rule.styleSheet.cssRules) {
              const inner = walk(rule.styleSheet.cssRules);
              if (inner.length) {
                if (media) nodes.push({ t: 2, head: `@media ${media}`, sub: { nodes: inner, decls: [], hasMask: false } });
                else for (let k = 0; k < inner.length; k++) nodes.push(inner[k]);
              }
              ok = true;
            }
          } catch { /* cross-origin @import */ }
          if (!ok && impUrl && /^https?:\/\//i.test(impUrl)) imports.push({ url: impUrl, media });
        } else if (rule.type === 4) { // @media
          const cond = (rule.conditionText || (rule.media && rule.media.mediaText) || "").trim();
          if (/\bprint\b/i.test(cond) && !/\bscreen\b/i.test(cond)) continue;
          if (/^\(\s*prefers-color-scheme\s*:\s*dark\s*\)$/i.test(cond)) {
            let raw = "";
            for (let k = 0; k < rule.cssRules.length; k++) raw += rule.cssRules[k].cssText + "\n";
            nodes.push({ t: 3, raw });
          } else if (!/prefers-color-scheme\s*:\s*dark/i.test(cond)) {
            const inner = walk(rule.cssRules);
            if (inner.length) nodes.push({ t: 2, head: `@media ${cond}`, sub: { nodes: inner, decls: [], hasMask: false } });
          }
        } else if (rule.type === 12) { // @supports
          const inner = walk(rule.cssRules);
          if (inner.length) nodes.push({ t: 2, head: `@supports ${rule.conditionText}`, sub: { nodes: inner, decls: [], hasMask: false } });
        } else if (rule.cssRules) {
          const inner = walk(rule.cssRules);
          if (!inner.length) continue;
          const cn = rule.constructor ? rule.constructor.name : "";
          let head = "";
          if (cn === "CSSContainerRule" || "containerName" in rule) head = `@container ${rule.conditionText}`;
          else if (cn === "CSSLayerBlockRule" || typeof rule.name === "string") head = rule.name ? `@layer ${rule.name}` : "@layer";
          else if (cn === "CSSScopeRule" || "start" in rule) {
            const sh = `${rule.start ? `(${rule.start})` : ""}${rule.end ? ` to (${rule.end})` : ""}`.trim();
            head = sh ? `@scope ${sh}` : "@scope";
          } else if (cn === "CSSStartingStyleRule") head = "@starting-style";
          if (head) nodes.push({ t: 2, head, sub: { nodes: inner, decls: [], hasMask: false } });
          else for (let k = 0; k < inner.length; k++) nodes.push(inner[k]);
        }
      }
      return nodes;
    };

    return { nodes: walk(ruleList), rootVars, scopedVars, varRoles, varEdges, usedVars: Array.from(usedVars), imports };
  }

  function getOrParseLocalSheet(sheet) {
    const owner = sheet.ownerNode;
    const ruleLen = sheet.cssRules.length;
    const isStyleTag = owner && owner.tagName === "STYLE";
    const rawText = isStyleTag ? (owner.textContent || "") : "";
    const textSig = rawText.length > 0 ? `${rawText.length}:${E.fnv1a(rawText.slice(0, 128) + rawText.slice(-128))}` : "";
    const prev = localSheetState.get(sheet);

    if (prev && prev.ruleLen === ruleLen && prev.textSig === textSig) {
      return prev;
    }

    // Re-linking an already transformed bundle: reuse the shared parse instead of walking
    // its rules again. ruleLen guards against a mutated sheet under the same URL. Only the
    // parse is shared - each <link> keeps its own output sheet so cascade order is identical
    // to before.
    const urlKey = sheet.href && /^https?:/i.test(sheet.href) ? sheet.href : "";
    let parsed = null;
    if (urlKey) {
      const shared = urlSheetState.get(urlKey);
      if (shared && shared.ruleLen === ruleLen) parsed = shared.parsed;
    }

    const href = sheet.href || location.href;
    if (!parsed) {
      // Prefer zero-CSSOM-loss raw text parsing for inline <style> unless JS dynamically mutated cssRules via insertRule!
      if (isStyleTag && rawText.trim().length > 0 && (!prev || prev.textSig !== textSig)) {
        parsed = E.parseCompactCss(rawText, href);
      } else {
        parsed = extractFromCssRules(sheet.cssRules, href);
      }
      if (urlKey) {
        if (urlSheetState.size >= URL_SHEET_LIMIT) urlSheetState.clear();
        urlSheetState.set(urlKey, { parsed, ruleLen });
      }
    }

    const entry = {
      parsed,
      ruleLen,
      textSig,
      outSheet: prev ? prev.outSheet : (SUPPORTS_ADOPTED ? makeSheet("") : { __vsp: true, __vspText: "" }),
      outSig: ""
    };
    localSheetState.set(sheet, entry);
    return entry;
  }

  function computeUsedVarHash(usedVars, varMap, varRoles, baseKey) {
    let h = E.fnv1a(baseKey);
    for (let i = 0; i < usedVars.length; i++) {
      const k = usedVars[i];
      h = E.fnv1a(k, h);
      const v = varMap[k];
      if (v !== undefined) h = E.fnv1a(v, h);
      const r = varRoles[k];
      if (r !== undefined) h = E.fnv1a(r, h);
    }
    return h.toString(36);
  }

  // Background compiles in flight. While any are pending, the audit/sampler must not
  // write background guards: they read the page's pre-compile computed colors, and the
  // merge logic then preserves that stale guard forever (a DeepL card guarded white ->
  // rgb(32,33,34) stayed there even after the compiled sheet arrived with rgb(41,41,41)).
  // The curtain also stays up in this state, because the sampler keeps reporting the
  // unguarded plate as big instead of clean.
  let remotePending = 0;
  // Also freeze before the first sync at all: the curtain poll and the mutation-fed
  // audit start at document_start, before any compiled sheet exists, and guarded the
  // page's raw white plates (the very first guard id on DeepL). The freeze lifts after
  // the first post-DCL sync applies the adopted sheets; remotePending extends it while
  // background compiles are still in flight.
  let firstSyncDone = false;
  function recountRemotePending() {
    let n = 0;
    for (const r of remoteSheets.values()) if (r.inflightHash || r.awaitingApply) n++;
    remotePending = n;
  }

  function requestRemoteCompile(url, osPrefersDark, extVars, extRoles, varHash) {
    let rec = remoteSheets.get(url);
    if (!rec) {
      rec = {
        rootVars: {}, scopedVars: {}, varRoles: {}, varEdges: [], usedVars: [], imports: [], svgUrls: [],
        outSheet: SUPPORTS_ADOPTED ? makeSheet("") : { __vsp: true, __vspText: "" },
        css: "", varHash: "", paletteKey: "", inflightHash: ""
      };
      remoteSheets.set(url, rec);
    }
    const reqKey = `${tokens.cacheKey}|${osPrefersDark ? 1 : 0}|${varHash}`;
    if (rec.inflightHash === reqKey) return;
    rec.inflightHash = reqKey;
    remotePending++;

    try {
      chrome.runtime.sendMessage({
        type: "COMPILE_CSS",
        url,
        settings: effective,
        osPrefersDark,
        extVars,
        extRoles,
        varHash
      }, (res) => {
        if (chrome.runtime.lastError || !res || !res.ok) {
          rec.inflightHash = "";
          rec.failed = true;
          recountRemotePending();
          // Unreachable 403/opaque CDN stylesheet -> let batched viewport safety net handle visible elements
          if (engineActive && document.body) scheduleViewportAudit(40, document.body, false);
          return;
        }
        rec.failed = false;
        const hadCss = Boolean(rec.css);
        const prevCss = rec.css;
        rec.rootVars = res.rootVars || {};
        rec.scopedVars = res.scopedVars || {};
        rec.varRoles = res.varRoles || {};
        rec.varEdges = res.varEdges || [];
        rec.usedVars = res.usedVars || [];
        rec.imports = res.imports || [];
        rec.svgUrls = res.svgUrls || [];
        rec.css = res.css || "";
        rec.paletteKey = tokens.cacheKey;
        rec.varHash = varHash;
        rec.inflightHash = "";
        // Keep the bg-guard freeze until a sync actually applies this css: clearing it
        // here let the sampler guard the still-white computed color in the gap before
        // the scheduled sync adopted the sheet (stale rgb(32,33,34) over rgb(41,41,41)).
        rec.awaitingApply = rec.css !== prevCss;
        recountRemotePending();
        setSheetText(rec.outSheet, rec.mediaWrap ? `@media ${rec.mediaWrap}{${rec.css}}` : rec.css);
        if (engineActive) {
          if (rec.css !== prevCss) {
            // The guard rules are still live and already carry the current palette, so the
            // marks stay until the re-audit walks back over and restores/extends
            // them. The fresh compiled CSS repaints surfaces the last audit already marked as
            // done (late cross-origin sheet on a static page -> no DOM mutation follows), so
            // queue the audit here instead of trusting the next mutation to arrive.
            // Full re-audit reset only after the curtain is down (a late sheet on a
            // settled page). During the covered first load the reset forced a whole
            // extra tree walk per reply; unguarded surfaces are reached there via the
            // textish/recheckBg paths, the surface watch and the sampler instead.
            if ((rec.css || !hadCss) && curtainDropped) auditedEls = new WeakSet();
            remoteDirty = true;
            scheduleSheetSync(0);
            if (document.body) scheduleViewportAudit(120, document.body, false);
          }
          registerCssSvgUrls(rec.svgUrls);
          scheduleSheetSync();
        }
      });
    } catch {
      rec.inflightHash = "";
      recountRemotePending();
    }
  }

  function registerCssSvgUrls(list) {
    if (!list || !list.length) return;
    for (let i = 0; i < list.length; i++) {
      const item = list[i];
      if (svgCssRules.size >= 140) break;
      const rk = `${item.sel}\x1f${item.url}`;
      if (!svgCssRules.has(rk)) svgCssRules.set(rk, item);
      const ck = `${item.url}|${tokens.fgHex}`;
      if (svgCssCache.has(ck) || svgPending.has(ck)) continue;
      svgPending.add(ck);
      try {
        chrome.runtime.sendMessage({ type: "REWRITE_SVG", url: item.url, settings: effective, asBg: true }, (res) => {
          svgPending.delete(ck);
          const uri = (!chrome.runtime.lastError && res && res.ok) ? (res.dataUri || null) : null;
          if (svgCssCache.size > 140) svgCssCache.clear();
          svgCssCache.set(ck, uri);
          if (uri && engineActive) flushIconSheet();
        });
      } catch {
        svgPending.delete(ck);
      }
    }
  }

  function flushIconSheet() {
    if (!iconSheet || svgCssRules.size === 0) return;
    const out = [];
    for (const it of svgCssRules.values()) {
      const uri = svgCssCache.get(`${it.url}|${tokens.fgHex}`);
      if (uri) out.push(`${it.sel}{background-image:url("${uri}")${it.imp};}`);
    }
    setSheetText(iconSheet, out.join("\n"));
  }

  // ---------- Modular Sheet Synchronization (O(changed sheets), never re-parses whole page!) ----------

  function collectInlineRootVars(el, out) {
    if (!el || !el.style) return;
    const st = el.style;
    for (let i = 0; i < st.length; i++) {
      const p = st[i];
      if (p.charCodeAt(0) === 45 && p.charCodeAt(1) === 45 && !p.startsWith("--vsp-")) {
        const v = st.getPropertyValue(p).trim();
        if (v) out[p] = v;
      }
    }
  }

  // The early canvas sheet is ours, not the page's. Feeding it back into the transform used
  // to emit `html,body{background-color:<literal>!important}` as an adopted sheet, which then
  // outranked the palette's own `var(--vsp-base)` rule: the page stayed on the seed color
  // (#121212) until DCL removed the sheet. Skipping it keeps the first frame on the live tone.
  function isEarlyBaseSheet(s) {
    const o = s && s.ownerNode;
    return Boolean(o && o.id === EARLY_BASE_ID);
  }

  // MutationObserver fires once per <style>/<link> insertion and the 120 ms window can land on
  // a set that was already transformed. Those no-op passes still cost a full merge + var-hash
  // walk (7-10 ms on GitHub, ~25 ms per load) and re-trigger the viewport audit for nothing.
  function sheetsUnchanged() {
    if (remoteDirty) return false;
    if (!document.documentElement) return false;
    const ds = document.styleSheets;
    if (!ds || ds.length !== lastSheetCount) return false;
    for (let i = 0; i < ds.length; i++) {
      const s = ds[i];
      if (s.disabled || s.__vsp || isEarlyBaseSheet(s)) continue;
      const owner = s.ownerNode;
      if (owner && owner.hasAttribute && owner.hasAttribute("data-vsp-fb")) continue;
      if (opaqueSheets.has(s)) {
        // hasCssInJsChanges marks a sheet opaque BEFORE calling us on its first failure, so
        // "already opaque" here can mean "never compiled yet". A cross-origin sheet that was
        // still loading at DOMContentLoaded (empty cssRules, cached as a local sheet) only
        // becomes opaque when it lands; skipping the pass here stranded it forever.
        const href = s.href || "";
        if (/^https?:\/\//i.test(href) && !remoteSheets.has(href)) return false;
        continue;
      }
      const prev = localSheetState.get(s);
      let len;
      // A cross-origin sheet's cssRules throw: cache it opaque (as hasCssInJsChanges does) and
      // treat it as unchanged instead of forcing a full sync pass on every call. Its content can
      // only change via the remote-compile path, which the syncKey (palette/OS/inline vars) gates.
      try { len = s.cssRules.length; } catch {
        // First opaque sighting: this sheet has never been sent to the remote compiler yet
        // (it was still loading at the last sync, when cssRules was an empty list). Reporting
        // "unchanged" here would strand it forever - the main loop's catch is what pushes it
        // to pushRemote. Only sheets already known-opaque (already requested) are unchanged.
        if (!opaqueSheets.has(s)) { opaqueSheets.add(s); return false; }
        continue;
      }
      if (!prev) return false;
      if (prev.ruleLen !== len) return false;
      if (owner && owner.tagName === "STYLE") {
        const t = owner.textContent || "";
        if (t.length > 0 && (t.length + ":" + E.fnv1a(t.slice(0, 128) + t.slice(-128))) !== prev.textSig) return false;
      }
    }
    if (SUPPORTS_ADOPTED && document.adoptedStyleSheets) {
      const ad = document.adoptedStyleSheets;
      for (let i = 0; i < ad.length; i++) {
        const s = ad[i];
        if (!s || s.__vsp) continue;
        // A page-owned constructed sheet can be rewritten in place with the same rule
        // count (replaceSync), so it is never safe to call the set unchanged.
        return false;
      }
    }
    return true;
  }

  function syncStylesheets() {
    if (!engineActive || !document.documentElement) return;
    const osPrefersDark = Boolean(window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches);
    // The skip key carries everything a pass depends on outside the sheet list: palette,
    // OS scheme (changes emitted colors) and the :root/body custom properties that feed
    // the variable merge. Anything else that matters shows up as a sheet change.
    const inlineSig = (document.documentElement.getAttribute("style") || "") + "|" + (document.body ? (document.body.getAttribute("style") || "") : "");
    const syncKey = `${tokens.cacheKey}|${osPrefersDark ? 1 : 0}|${inlineSig}`;
    if (lastSyncKey === syncKey && sheetsUnchanged()) return;
    lastSyncKey = syncKey;
    ensureCoreSheet();

    const items = [];
    const visitedUrls = new Set();

    const pushRemote = (url, media) => {
      if (!url || visitedUrls.has(url)) return;
      visitedUrls.add(url);
      const rec = remoteSheets.get(url);
      if (rec && rec.imports.length) {
        for (let i = 0; i < rec.imports.length; i++) pushRemote(rec.imports[i].url, rec.imports[i].media);
      }
      items.push({ kind: "remote", url, media: media || "", rec: rec || null });
    };

    const docSheets = document.styleSheets;
    lastSheetCount = docSheets ? docSheets.length : 0;
    if (docSheets) {
      for (let i = 0; i < docSheets.length; i++) {
        const s = docSheets[i];
        if (s.disabled || s.__vsp || isEarlyBaseSheet(s)) continue;
        const owner = s.ownerNode;
        if (owner && owner.hasAttribute && owner.hasAttribute("data-vsp-fb")) continue;
        try {
          if (s.cssRules) {
            // Same-origin <link> bundles are the expensive parse+emit on the main thread
            // (a large bundle costs ~50 ms parse + ~40 ms emit per sync round). The
            // background worker already compiles cross-origin sheets off-thread and
            // returns vars+css; routing readable link sheets the same way moves that
            // cost off the page entirely. The curtain covers the wait for the reply,
            // and a failed compile marks the record so later syncs fall back to the
            // local parse below instead of stranding the sheet unthemed.
            const href = s.href || "";
            const recFail = href ? remoteSheets.get(href) : null;
            if (owner && owner.tagName === "LINK" && /^https?:\/\//i.test(href) && !(recFail && recFail.failed)) {
              pushRemote(href, (owner.media || "").trim());
              continue;
            }
            const entry = getOrParseLocalSheet(s);
            for (let k = 0; k < entry.parsed.imports.length; k++) {
              pushRemote(entry.parsed.imports[k].url, entry.parsed.imports[k].media);
            }
            items.push({ kind: "local", sheet: s, entry });
          }
        } catch {
          opaqueSheets.add(s);
          if (s.href && /^https?:\/\//i.test(s.href)) pushRemote(s.href, "");
        }
      }
    }
    if (SUPPORTS_ADOPTED && document.adoptedStyleSheets) {
      const ad = document.adoptedStyleSheets;
      for (let i = 0; i < ad.length; i++) {
        const s = ad[i];
        if (!s || s.disabled || s.__vsp) continue;
        try {
          if (s.cssRules) items.push({ kind: "local", sheet: s, entry: getOrParseLocalSheet(s) });
        } catch { /* ignore */ }
      }
    }

    // Merge global Usage-Graph custom properties across all loaded sheets
    const mergedVars = Object.create(null);
    const sheetRootSet = Object.create(null);
    const sheetDefinedSet = Object.create(null);
    const mergedRoles = Object.create(null);
    const allEdges = [];
    const usedSet = new Set();

    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      const src = it.kind === "local" ? it.entry.parsed : it.rec;
      if (!src) continue;
      for (const k in src.scopedVars) {
        if (mergedVars[k] === undefined) mergedVars[k] = src.scopedVars[k];
        sheetDefinedSet[k] = 1;
      }
      for (const k in src.rootVars) {
        mergedVars[k] = src.rootVars[k];
        sheetRootSet[k] = 1;
        sheetDefinedSet[k] = 1;
      }
      for (const k in src.varRoles) E.recordVarRole(mergedRoles, k, src.varRoles[k]);
      if (src.varEdges && src.varEdges.length) {
        for (let ei = 0; ei < src.varEdges.length; ei++) allEdges.push(src.varEdges[ei]);
      }
      for (let u = 0; u < src.usedVars.length; u++) usedSet.add(src.usedVars[u]);
    }
    E.propagateVarRoles(mergedRoles, allEdges);

    // Inline :root / body custom properties
    const inlineRootVars = Object.create(null);
    collectInlineRootVars(document.documentElement, inlineRootVars);
    if (document.body) collectInlineRootVars(document.body, inlineRootVars);
    const inlineVarDecls = [];
    for (const k in inlineRootVars) {
      mergedVars[k] = inlineRootVars[k];
      const r = mergedRoles[k];
      if (r !== "conflict") {
        const role = r || E.classifySemanticVarName(k);
        if (role) {
          const next = E.transformVarDefValue(E.resolveVars(inlineRootVars[k], mergedVars, null), role, tokens);
          if (next) {
            inlineVarDecls.push(`${k}:${next}!important`);
            sheetRootSet[k] = 1;
            sheetDefinedSet[k] = 1;
          }
        }
      }
    }
    setSheetText(varSheet, inlineVarDecls.length ? `:root,body{${inlineVarDecls.join(";")};}` : "");

    globalVars = mergedVars;
    globalDefinedSet = sheetDefinedSet;
    globalRoles = mergedRoles;
    colorUsedVars = usedSet;

    const baseKey = `${tokens.cacheKey}|${osPrefersDark ? 1 : 0}`;
    let compiledChanged = remoteDirty;
    const orderedSheets = [coreSheet];
    if (inlineVarDecls.length) orderedSheets.push(varSheet);

    for (let i = 0; i < items.length; i++) {
      const it = items[i];
      if (it.kind === "local") {
        const { parsed, outSheet } = it.entry;
        if (!parsed.nodes.length) continue;
        const sig = computeUsedVarHash(parsed.usedVars, mergedVars, mergedRoles, baseKey);
        if (it.entry.outSig !== sig) {
          const svgUrls = [];
          const diff = E.emitCompactCss(parsed.nodes, mergedVars, mergedRoles, tokens, osPrefersDark, it.sheet.href || location.href, svgUrls, sheetDefinedSet);
          setSheetText(outSheet, diff);
          compiledChanged = true;
          it.entry.outSig = sig;
          if (svgUrls.length) registerCssSvgUrls(svgUrls);
        }
        if (outSheet.__vspText) orderedSheets.push(outSheet);
      } else {
        const rec = it.rec;
        const mWrap = it.media && !/^(?:all|screen)$/i.test(it.media) ? it.media : "";
        if (!rec || rec.paletteKey !== tokens.cacheKey) {
          requestRemoteCompile(it.url, osPrefersDark, null, null, "0");
          const created = remoteSheets.get(it.url);
          if (created) created.mediaWrap = mWrap;
          if (rec && rec.css) { orderedSheets.push(rec.outSheet); rec.awaitingApply = false; }
        } else {
          if (rec.mediaWrap !== mWrap) {
            rec.mediaWrap = mWrap;
            setSheetText(rec.outSheet, mWrap ? `@media ${mWrap}{${rec.css}}` : rec.css);
          }
          // Check ONLY variables referenced by this remote sheet (ignores unrelated vars!)
          const extVars = Object.create(null);
          const extRoles = Object.create(null);
          let needsExt = false;
          for (let u = 0; u < rec.usedVars.length; u++) {
            const vn = rec.usedVars[u];
            if (mergedVars[vn] !== undefined && ((sheetRootSet[vn] && rec.rootVars[vn] === undefined) || (rec.rootVars[vn] === undefined && rec.scopedVars[vn] === undefined))) {
              extVars[vn] = mergedVars[vn];
              needsExt = true;
            }
            if (mergedRoles[vn] !== undefined && rec.varRoles[vn] !== mergedRoles[vn]) {
              extRoles[vn] = mergedRoles[vn];
              needsExt = true;
            }
          }
          const vh = needsExt ? computeUsedVarHash(rec.usedVars, extVars, extRoles, "ext") : "0";
          if (rec.varHash !== vh) {
            requestRemoteCompile(it.url, osPrefersDark, needsExt ? extVars : null, needsExt ? extRoles : null, vh);
          }
          if (rec.css) { orderedSheets.push(rec.outSheet); rec.awaitingApply = false; }
        }
      }
    }

    flushIconSheet();
    orderedSheets.push(iconSheet);
    if (guardMap.size > 0 && lastGuardKey !== tokens.cacheKey) {
      guardDirty = true;
      flushGuardSheets();
    }
    orderedSheets.push(guardSheet);

    applyAdoptedList(document, orderedSheets);
    remoteDirty = false;
    sheetVersion++;
    firstSyncDone = true;
    recountRemotePending();

    // Refresh any open ShadowRoots
    if (shadowRefs.length > 0) {
      const alive = [];
      for (let i = 0; i < shadowRefs.length; i++) {
        const sr = shadowRefs[i].deref();
        if (sr && sr.host && sr.host.isConnected) {
          alive.push(shadowRefs[i]);
          syncShadowRoot(sr, osPrefersDark);
        }
      }
      shadowRefs = alive;
    }

    if (document.body) {
      // Inline style attributes only need a full pass when the palette changes; DOM mutations
      // are already handled by checkInlineEl, so re-scanning 10k nodes on every remote sheet
      // completion was pure repeated work.
      if (lastInlineScanKey !== tokens.cacheKey) {
        lastInlineScanKey = tokens.cacheKey;
        scanInlineAttrs(document.body);
      }
      // A sync that recompiled nothing (var-merge bookkeeping after a remote reply was
      // already applied, or a re-run over unchanged sheets) must not re-walk the whole
      // visible tree: on DeepL that re-audit alone was ~200 ms over the first seconds.
      // The 120 ms debounce additionally coalesces the burst of audits that follow
      // several sheets landing in quick succession (the remote-reply path uses the
      // same debounce; behind the curtain or ahead of the sampler this costs a frame
      // of theoretical latency, not a visible flash).
      if (compiledChanged) {
        if (curtainDropped) invalidateAudit(400);
        scheduleViewportAudit(120, document.body, false);
      }
    }
    // A stylesheet arriving (or being re-applied) can reveal white panels without any DOM
    // mutation; re-sample in the coming frame so the reveal never gets painted light.
    kickLightWatch();
  }

  function scheduleSheetSync(delay = 120) {
    // One pending sync only. Resetting on every remote sheet would let a CSS firehose
    // starve the page; a fixed 120 ms window coalesces all replies into one apply.
    // While the document is still parsing, render-blocking CSS has just landed and the
    // first paint is imminent: transform immediately instead of waiting out the window.
    if (syncTimer) return;
    // While the parser is still building, every landed sheet used to trigger an immediate
    // full parse+emit+apply on the main thread, competing with the page's own boot tasks
    // (6 syncs / ~100 ms on DeepL). The curtain already covers the viewport from
    // document_start, so the compiled sheets are not needed to avoid a flash: defer the
    // first sync to runPostLoad after DOMContentLoaded, where all landed sheets compile
    // in one coalesced pass. The DCL listener and the load listener both re-check.
    if (document.readyState === "loading") return;
    syncTimer = setTimeout(() => {
      syncTimer = 0;
      if (engineActive) syncStylesheets();
    }, delay);
  }

  function hasCssInJsChanges() {
    const ds = document.styleSheets;
    if (!ds) return false;
    if (ds.length !== lastSheetCount) return true;
    for (let i = 0; i < ds.length; i++) {
      const s = ds[i];
      if (s.disabled || s.__vsp || opaqueSheets.has(s) || isEarlyBaseSheet(s)) continue;
      try {
        const len = s.cssRules.length;
        const prev = localSheetState.get(s);
        if (!prev && len > 0) return true;
        if (prev && prev.ruleLen !== len) return true;
      } catch {
        // First opaque sighting = never remote-compiled yet: report a change so the caller
        // syncs and the main loop can pushRemote it (same trap as in sheetsUnchanged).
        if (!opaqueSheets.has(s)) { opaqueSheets.add(s); return true; }
        /* cross-origin: don't pay the exception again */
      }
    }
    return false;
  }

  // ---------- Shadow DOM Support (WeakRef + AdoptedStyleSheets) ----------

  function syncShadowRoot(sr, osPrefersDark) {
    const sVars = Object.assign(Object.create(null), globalVars);
    const sDefinedSet = Object.assign(Object.create(null), globalDefinedSet);
    const sRoles = Object.assign(Object.create(null), globalRoles);
    const sEdges = [];
    const parsedList = [];

    const readList = (sheets) => {
      if (!sheets) return;
      for (let i = 0; i < sheets.length; i++) {
        const s = sheets[i];
        if (!s || s.disabled || s.__vsp) continue;
        try {
          if (s.cssRules && s.cssRules.length) {
            const p = getOrParseLocalSheet(s).parsed;
            for (const k in p.scopedVars) {
              if (sVars[k] === undefined) sVars[k] = p.scopedVars[k];
              sDefinedSet[k] = 1;
            }
            for (const k in p.rootVars) {
              sVars[k] = p.rootVars[k];
              sDefinedSet[k] = 1;
            }
            for (const k in p.varRoles) E.recordVarRole(sRoles, k, p.varRoles[k]);
            if (p.varEdges && p.varEdges.length) {
              for (let ei = 0; ei < p.varEdges.length; ei++) sEdges.push(p.varEdges[ei]);
            }
            parsedList.push({ p, href: s.href || location.href });
          }
        } catch { /* ignore */ }
      }
    };
    readList(sr.styleSheets);
    if (SUPPORTS_ADOPTED) readList(sr.adoptedStyleSheets);
    E.propagateVarRoles(sRoles, sEdges);

    const out = [
      `:host{color-scheme:dark;color:${tokens.fgHex};}`,
      `:where(svg:not([fill])){fill:currentColor;}`,
      `img[data-v-img="rewritten"]{filter:none!important;}`,
      `img[data-v-img="inv"]{filter:invert(.83) hue-rotate(180deg)!important;}`
    ];
    for (let i = 0; i < parsedList.length; i++) {
      const diff = E.emitCompactCss(parsedList[i].p.nodes, sVars, sRoles, tokens, osPrefersDark, parsedList[i].href, null, sDefinedSet);
      if (diff) out.push(diff);
    }

    if (!sr.__vspMain) sr.__vspMain = makeSheet("");
    if (!sr.__vspGuard) sr.__vspGuard = makeSheet("");
    setSheetText(sr.__vspMain, out.join("\n"));
    if (guardMap.size > 0) setSheetText(sr.__vspGuard, buildGuardCss(true));
    applyAdoptedList(sr, [sr.__vspMain, sr.__vspGuard]);

    // Shadow roots fill in asynchronously (a consent widget attaches its root empty, then
    // injects its <style> + markup a task later). Without observing the root itself the
    // first paint of that content is white and nothing re-syncs until an unrelated event.
    if (mutObserver && !sr.__vspObs) {
      sr.__vspObs = true;
      try { mutObserver.observe(sr, MUT_OBS_OPTS); } catch { /* ignore */ }
    }
    // Animation events are not composed: a keyframe inside a shadow root never reaches a
    // document-level listener, so the root needs its own capture listeners.
    if (!sr.__vspAnimObs) {
      sr.__vspAnimObs = true;
      try {
        sr.addEventListener("animationstart", (ev) => guardCssEffect(ev.target, ev.animationName || ""), true);
        sr.addEventListener("transitionrun", (ev) => guardCssEffect(ev.target, ev.propertyName || ""), true);
      } catch { /* ignore */ }
    }
    scanInlineAttrs(sr);
    scheduleViewportAudit(25, sr, false);
  }

  function registerShadow(sr) {
    if (!sr || seenShadows.has(sr)) return;
    seenShadows.add(sr);
    shadowRefs.push(new WeakRef(sr));
    if (engineActive) {
      const osDark = Boolean(window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches);
      syncShadowRoot(sr, osDark);
    }
  }

  // ---------- Batched Guard Stylesheet (NEVER writes inside a read loop!) ----------

  function internGuard(bg, role, bgImg, fg, bd, pseudo = false, shadow = "", fill = "", bdMask = 15, bgRaw = "") {
    const bm = bd ? (bdMask || 15) : 0;
    const sig = `${bg || ""}\x1f${role || "bg"}\x1f${bgImg || ""}\x1f${fg || ""}\x1f${bd || ""}\x1f${bm}\x1f${pseudo ? 1 : 0}\x1f${shadow || ""}\x1f${fill || ""}\x1f${bgRaw || ""}`;
    let entry = guardMap.get(sig);
    if (!entry) {
      if (guardMap.size >= 1600) return "";
      entry = { id: `v${++guardSeq}`, bg, role: role || "bg", bgImg, fg, bd, bdMask: bm, pseudo, shadow, fill, bgRaw };
      guardMap.set(sig, entry);
      guardById.set(entry.id, entry);
      guardDirty = true;
    }
    return entry.id;
  }

  // A data-v-fb guard only counts as "background handled" when its entry actually carries a
  // background. Border/fg/shadow-only guards (the common first-pass outcome) left the white
  // surface itself unguarded, yet every safety net treated the mere attribute as done and
  // never re-checked -> permanent white plate.
  function hasBgGuard(el) {
    if (!el || el.nodeType !== 1) return false;
    if (bgGuardedEls.has(el)) return true;
    const g = guardById.get(el.getAttribute("data-v-fb") || "");
    return Boolean(g && (g.bg || g.bgImg || g.bgRaw));
  }

  // Intern a background guard for an element without dropping the fg/border/shadow parts of
  // the guard it already carries: replacing data-v-fb wholesale resurrected the page's light
  // border / dark ink the moment the new background guard landed.
  function mergedBgGuardId(el, bg, role, bgImg = "") {
    const own = guardById.get((el && el.getAttribute("data-v-fb")) || "");
    return internGuard(bg || (own && own.bg) || "", role || (own && own.role) || "bg",
      bgImg || (own && own.bgImg) || "", own ? own.fg || "" : "", own ? own.bd || "" : "", false,
      own ? own.shadow || "" : "", own ? own.fill || "" : "", own ? own.bdMask || 15 : 15,
      own ? own.bgRaw || "" : "");
  }

  // Rewrites a page SVG icon into the current fg palette (off-thread via background.js, shared cache)
  function requestIconGuard(g) {
    const key = `${g.url}|${tokens.fgHex}`;
    if (g.uriKey === key) return;
    const hit = svgCssCache.get(key);
    if (hit !== undefined) {
      g.uri = hit || "";
      g.uriKey = key;
      if (hit) guardDirty = true;
      return;
    }
    if (g.inflight === key) return;
    g.inflight = key;
    try {
      chrome.runtime.sendMessage({ type: "REWRITE_SVG", url: g.url, settings: effective, asBg: true, protectLight: true }, (res) => {
        if (g.inflight !== key) return;
        g.inflight = "";
        const uri = (!chrome.runtime.lastError && res && res.ok) ? (res.dataUri || null) : null;
        if (svgCssCache.size > 140) svgCssCache.clear();
        svgCssCache.set(key, uri);
        // Palette may have changed while the icon was in flight -> ignore stale result
        if (!engineActive || !uri || key !== `${g.url}|${tokens.fgHex}`) return;
        g.uri = uri;
        g.uriKey = key;
        guardDirty = true;
        flushGuardSheets();
      });
    } catch { g.inflight = ""; }
  }

  function internIconGuard(url) {
    let g = iconGuardMap.get(url);
    if (!g) {
      if (iconGuardMap.size >= 160) return "";
      g = { id: `i${++iconGuardSeq}`, url, uri: "", uriKey: "", inflight: "" };
      iconGuardMap.set(url, g);
    }
    requestIconGuard(g);
    return g.id;
  }

  function cssUrlOf(val) {
    if (!val || val === "none") return "";
    const m = /url\(\s*(?:(["'])([^]*?)\1|([^)\s]+))\s*\)/i.exec(val);
    if (!m) return "";
    if (m[2] != null) return m[2].trim();
    const bare = m[3] || "";
    return bare.startsWith('"') || bare.startsWith("'") ? "" : bare.trim();
  }

  function buildGuardCss(forShadow) {
    const out = [];
    const keys = [];
    const boost = ":not(#_vsp1#_vsp2#_vsp3)"; // Specificity (3,x,x) beats any page `#id .cls !important` rule!
    for (const e of guardMap.values()) {
      const d = [];
      if (e.bg) {
        const nb = E.transformColor(e.bg, e.role, tokens, false);
        if (nb) d.push(`background-color:${nb}!important`);
      }
      if (e.bgImg) {
        const ng = E.transformGradient(e.bgImg, e.role, globalVars, null, tokens, location.href);
        if (ng) d.push(`background-image:${ng}!important`);
      }
      if (e.bgRaw) {
        d.push(`background-image:${e.bgRaw}!important`);
      }
      if (e.fg) {
        const nf = e.fg.charCodeAt(0) === 33 ? e.fg.slice(1) : E.transformColor(e.fg, "fg", tokens, false);
        // `-webkit-text-fill-color` INHERITS and beats a child's own `color`. Writing it on every
        // guarded container turned white button labels on saturated red/orange brand bars gray
        // (2.88:1). Stylesheet fills are already rewritten in engine.js, and inline `!important`
        // fills are escalated per-element in `__inlFg`, so the guard rule only owns `color` —
        // except when the original fill was a dark ink being rescued: a background-clip:text
        // heading has a transparent fill, so the rescue must ride the fill itself (a stylesheet
        // `-webkit-text-fill-color:#111` outranks the guard's `color`, and clip:text paints the
        // gradient through the glyphs, so `color` alone stays invisible at ~1:1).
        // The rescue ink must also flatten the clipped gradient itself: with an opaque fill the
        // GLYPH SHAPE is solid, but `background-clip:text` still paints the (dark) gradient
        // through those glyphs, so background-image:none is emitted too.
        if (nf) d.push(`color:${nf}!important`);
        if (e.fg === "!#ffffff" || e.fg === "!#141517") {
          d.push(`-webkit-text-fill-color:${nf}!important`);
          d.push(`background-image:none!important`);
        }
      }
      if (e.bd) {
        // `!` prefix = verbatim colour. Used by the dark-caret rescue: a CSS triangle's only
        // visible side must become fgMuted, because transformColor("border") yields 1.26:1.
        const nd = e.bd.charCodeAt(0) === 33 ? e.bd.slice(1) : E.transformColor(e.bd, "border", tokens, false);
        if (nd) {
          if (!e.bdMask || e.bdMask === 15) {
            d.push(`border-color:${nd}!important`);
          } else {
            if (e.bdMask & 1) d.push(`border-top-color:${nd}!important`);
            if (e.bdMask & 2) d.push(`border-bottom-color:${nd}!important`);
            if (e.bdMask & 4) d.push(`border-left-color:${nd}!important`);
            if (e.bdMask & 8) d.push(`border-right-color:${nd}!important`);
          }
        }
      }
      if (e.shadow) {
        const ns = E.transformShadow(e.shadow, globalVars, null, tokens);
        if (ns) d.push(`box-shadow:${ns}!important`);
      }
      if (e.fill) {
        const nfl = E.transformColor(e.fill, "fg", tokens, false);
        if (nfl) d.push(`fill:${nfl}!important`);
      }
      if (!d.length) continue;
      const body = d.join(";");
      if (e.pseudo) {
        out.push(forShadow
          ? `[data-v-fbb="${e.id}"]${boost}::before,[data-v-fba="${e.id}"]${boost}::after{${body};}`
          : `html[data-vsp="smart"] [data-v-fbb="${e.id}"]${boost}::before,html[data-vsp="oled"] [data-v-fbb="${e.id}"]${boost}::before,html[data-vsp="smart"] [data-v-fba="${e.id}"]${boost}::after,html[data-vsp="oled"] [data-v-fba="${e.id}"]${boost}::after{${body};}`);
        keys.push(`g${e.id}b`);
      } else {
        out.push(forShadow
          ? `:is([data-v-inl="${e.id}"],[data-v-fb="${e.id}"])${boost}{${body};}`
          : `html[data-vsp="smart"] :is([data-v-inl="${e.id}"],[data-v-fb="${e.id}"])${boost},html[data-vsp="oled"] :is([data-v-inl="${e.id}"],[data-v-fb="${e.id}"])${boost}{${body};}`);
        keys.push(`g${e.id}`);
      }
    }
    for (const g of iconGuardMap.values()) {
      if (!g.uri || g.uriKey !== `${g.url}|${tokens.fgHex}`) continue;
      const body = `background-image:url("${g.uri}")!important`;
      out.push(forShadow
        ? `[data-v-fbi="${g.id}"]${boost}{${body};}`
        : `html[data-vsp="smart"] [data-v-fbi="${g.id}"]${boost},html[data-vsp="oled"] [data-v-fbi="${g.id}"]${boost}{${body};}`);
      keys.push(`i${g.id}`);
    }
    // Layered `!important` outranks every unlayered page `!important` (and later layers),
    // so Tailwind/@layer themes can't repaint our text back to dark ink.
    if (!forShadow) { guardRuleKeys = keys; guardRuleCss = out.slice(); }
    return out.length ? `@layer vsp-guard{${out.join("\n")}}` : "";
  }

  function resetGuardIndex() {
    guardIndex = new Map();
    guardCssMap = new Map();
    guardLayerRule = null;
    guardSheetRef = guardSheet;
    if (!SUPPORTS_ADOPTED || !guardSheet || !guardSheet.cssRules) return;
    const block = guardSheet.cssRules[0];
    if (!block || typeof block.insertRule !== "function" || !block.cssRules) return;
    // Only trust the cached order when the block holds exactly what we last emitted.
    if (block.cssRules.length !== guardRuleKeys.length) return;
    for (let i = 0; i < guardRuleKeys.length; i++) {
      guardIndex.set(guardRuleKeys[i], i);
      guardCssMap.set(guardRuleKeys[i], guardRuleCss[i]);
    }
    guardLayerRule = block;
  }

  function flushGuardSheets() {
    if (!guardDirty && lastGuardKey === tokens.cacheKey) return;
    guardDirty = false;
    if (!guardSheet) ensureCoreSheet();

    const paletteChanged = lastGuardKey !== tokens.cacheKey;
    lastGuardKey = tokens.cacheKey;

    const fullCss = buildGuardCss(false);
    // Replacing the whole adopted sheet invalidates style for the entire document, and the
    // audit adds rules one batch at a time. Patch single rules inside the @layer block instead
    // (insertRule/deleteRule touch only their own selectors); the full text is only used for a
    // palette switch, the first paint, or when the cached rule order can't be trusted.
    let incremental = SUPPORTS_ADOPTED && !paletteChanged && guardSheetRef === guardSheet &&
      guardLayerRule && guardLayerRule.cssRules.length === guardIndex.size &&
      guardRuleKeys.length >= guardIndex.size;
    if (incremental) {
      try {
        for (let i = 0; i < guardRuleCss.length; i++) {
          const k = guardRuleKeys[i];
          const css = guardRuleCss[i];
          if (guardCssMap.get(k) === css) continue;
          const at = guardIndex.has(k) ? guardIndex.get(k) : guardLayerRule.cssRules.length;
          if (guardIndex.has(k)) guardLayerRule.deleteRule(at);
          guardLayerRule.insertRule(css, at);
          guardIndex.set(k, at);
          guardCssMap.set(k, css);
        }
        guardSheet.__vspText = ""; // rules no longer match the cached text
      } catch {
        incremental = false;
      }
    }
    if (!incremental) {
      setSheetText(guardSheet, fullCss);
      resetGuardIndex();
    }
    if (shadowRefs.length > 0) {
      const shCss = buildGuardCss(true);
      for (let i = 0; i < shadowRefs.length; i++) {
        const sr = shadowRefs[i].deref();
        if (sr && sr.__vspGuard && sr.host && sr.host.isConnected) {
          setSheetText(sr.__vspGuard, shCss);
        }
      }
    }
  }

  // Fast Blink attribute-index scan (`[style], [bgcolor], font[color]`) with single batched sheet flush!
  function checkInlineEl(el, writes) {
    if (!el || el.nodeType !== 1 || el instanceof SVGElement) return;
    let rawBg = "", rawBgImg = "", rawFg = "", rawBd = "";
    let textFillFix = false;
    let inlOpacityFix = false;
    const role = (el === document.documentElement || el === document.body) ? "bg-canvas" : "bg";

    if (el.hasAttribute("bgcolor")) {
      const a = el.getAttribute("bgcolor").trim();
      const norm = /^[0-9a-fA-F]{3,6}$/.test(a) ? `#${a}` : a;
      if (E.transformColor(norm, role, tokens, false)) rawBg = norm;
    }
    if (el.tagName === "FONT" && el.hasAttribute("color")) {
      const a = el.getAttribute("color").trim();
      const norm = /^[0-9a-fA-F]{3,6}$/.test(a) ? `#${a}` : a;
      if (E.transformColor(norm, "fg", tokens, false)) rawFg = norm;
    }
    if (el.hasAttribute("style")) {
      const sa = el.getAttribute("style");
      if (sa && INLINE_HINT_RE.test(sa)) {
        const st = el.style;
        const bc = st.getPropertyValue("background-color").trim();
        const bs = st.getPropertyValue("background").trim();
        const bi = st.getPropertyValue("background-image").trim();
        if (bc) {
          const r = E.resolveVars(bc, globalVars, null);
          if (E.transformColor(r, role, tokens, false)) rawBg = r;
        } else if (bs) {
          const r = E.resolveVars(bs, globalVars, null);
          if (/gradient\(/i.test(r)) {
            if (E.transformGradient(r, role, globalVars, null, tokens, location.href)) rawBgImg = r;
          } else {
            const tok = /url\(/i.test(r) ? E.extractShorthandColor(r) : r;
            if (tok && E.transformColor(tok, role, tokens, false)) rawBg = tok;
          }
        }
        if (!rawBgImg && bi && /gradient\(/i.test(bi)) {
          const r = E.resolveVars(bi, globalVars, null);
          if (E.transformGradient(r, role, globalVars, null, tokens, location.href)) rawBgImg = r;
        }
        const fg = st.getPropertyValue("color").trim();
        if (fg) {
          const r = E.resolveVars(fg, globalVars, null);
          if (E.transformColor(r, "fg", tokens, false)) rawFg = r;
        }
        const tf = st.getPropertyValue("-webkit-text-fill-color").trim();
        if (tf) {
          const r = E.resolveVars(tf, globalVars, null);
          if (E.transformColor(r, "fg", tokens, false)) {
            if (!rawFg) rawFg = r;
            textFillFix = true;
          }
        }
        const bd = st.getPropertyValue("border-color").trim() || E.extractShorthandColor(E.resolveVars(st.getPropertyValue("border").trim(), globalVars, null));
        if (bd) {
          const r = E.resolveVars(bd, globalVars, null);
          if (E.transformColor(r, "border", tokens, false)) rawBd = r;
        }
        // Inline opacity is the one hole the engine's rule-level neutralization cannot reach
        // (it rewrites stylesheet rules only): nested inline 0.6 x 0.6 composites ink to
        // 0.36 and no fg colour can compensate that. Mirror the engine range [0.30,0.85)
        // (outside it opacity is intentional hidden/disabled/subtle state), and only on
        // text-bearing elements that are not mid-transition/animation.
        const opRaw = st.getPropertyValue("opacity").trim();
        if (opRaw && el.disabled !== true && el.getAttribute("aria-disabled") !== "true" && /^[\d.]+%?$/.test(opRaw)) {
          let opNum = parseFloat(opRaw);
          if (opRaw.endsWith("%")) opNum /= 100;
          if (opNum >= 0.30 && opNum < 0.85 &&
            (FORM_TAGS.has(el.tagName) || el.tagName === "I" || hasDirectText(el) || (el.textContent || "").trim().length > 0)) {
            let animated = false;
            try {
              const ocs = getComputedStyle(el);
              const tDur = (ocs.transitionDuration || "").split(",").map((s) => parseFloat(s) || 0);
              if (/(^|,)\s*(all|opacity)\s*($|,)/i.test(ocs.transitionProperty || "") && tDur.some((d) => d > 0)) animated = true;
              if (!animated && ocs.animationName && ocs.animationName !== "none" && parseFloat(ocs.animationDuration) > 0) animated = true;
            } catch { /* ignore */ }
            if (!animated) inlOpacityFix = true;
          }
        }
      }
    }

    if (rawBg || rawBgImg || rawFg || rawBd) {
      if (rawBg && el.style && el.style.getPropertyPriority("background-color") === "important") {
        const nb = E.transformColor(rawBg, role, tokens, false);
        if (nb) writes.push(el, "__inlBg", nb);
      }
      if (rawFg && (textFillFix || (el.style && el.style.getPropertyPriority("color") === "important"))) {
        const nf = E.transformColor(rawFg, "fg", tokens, false);
        if (nf) writes.push(el, "__inlFg", nf);
      }
      const id = internGuard(rawBg, role, rawBgImg, rawFg, rawBd, false);
      if (id && el.getAttribute("data-v-inl") !== id) writes.push(el, "data-v-inl", id);
    } else if (el.hasAttribute("data-v-inl")) {
      writes.push(el, "data-v-inl", null);
    }
    if (inlOpacityFix) writes.push(el, "__inlOp", "1");
  }

  function commitWriteTriples(writes) {
    for (let i = 0; i < writes.length; i += 3) {
      const el = writes[i], attr = writes[i + 1], val = writes[i + 2];
      if (!el.isConnected) continue;
      if (attr === "__inlBg") {
        if (!el.hasAttribute("data-v-obg")) el.setAttribute("data-v-obg", el.style.getPropertyValue("background-color"));
        el.style.setProperty("background-color", val, "important");
      } else if (attr === "__inlBgi") {
        if (!el.hasAttribute("data-v-obgi")) el.setAttribute("data-v-obgi", el.style.getPropertyValue("background-image"));
        el.style.setProperty("background-image", val, "important");
      } else if (attr === "__inlFg") {
        if (!el.hasAttribute("data-v-ofg")) el.setAttribute("data-v-ofg", el.style.getPropertyValue("color"));
        if (!el.hasAttribute("data-v-ofgf")) el.setAttribute("data-v-ofgf", el.style.getPropertyValue("-webkit-text-fill-color"));
        el.style.setProperty("color", val, "important");
        el.style.setProperty("-webkit-text-fill-color", val, "important");
      } else if (attr === "__inlOp") {
        el.setAttribute("data-v-oop", el.style.getPropertyValue("opacity"));
        el.setAttribute("data-v-oopp", el.style.getPropertyPriority("opacity"));
        el.style.setProperty("opacity", val, "important");
      } else if (attr.startsWith("__style:")) {
        el.style.setProperty(attr.slice(8), val);
      } else if (val === null) {
        el.removeAttribute(attr);
      } else if (el.getAttribute(attr) !== val) {
        el.setAttribute(attr, val);
      }
    }
  }

  function scanInlineAttrs(root) {
    if (!root) return;
    const writes = [];
    if (root.nodeType === 1) {
      if (root.hasAttribute("style") || root.hasAttribute("bgcolor") || root.tagName === "FONT") {
        checkInlineEl(root, writes);
      }
      if (root.shadowRoot) registerShadow(root.shadowRoot);
    }
    if (root.querySelectorAll) {
      const list = root.querySelectorAll("[style],[bgcolor],font[color]");
      for (let i = 0; i < list.length; i++) checkInlineEl(list[i], writes);
    }
    flushGuardSheets();
    commitWriteTriples(writes);
  }

  // ---------- Strict Two-Phase Read -> Write Viewport Audit (3.8 ms Frame Budget, 0 Thrashing!) ----------

  function hasDirectText(el) {
    // O(1) in practice: real text carriers keep their text at the edges of the child list.
    // Walking every sibling made this the #1 self-time on 24k-element pages (271 ms / 6 s).
    // Head 8 + tail 4 keeps mixed `<b>..</b> tail text` paragraphs safe without full walks.
    let n = el.firstChild;
    for (let i = 0; n && i < 8; i++, n = n.nextSibling) {
      if (n.nodeType === 3 && n.nodeValue && /\S/.test(n.nodeValue)) return true;
    }
    if (!n) return false;
    n = el.lastChild;
    for (let i = 0; n && i < 4; i++, n = n.previousSibling) {
      if (n.nodeType === 3 && n.nodeValue && /\S/.test(n.nodeValue)) return true;
    }
    return false;
  }

  function relLum255(r, g, b) {
    const f = (v) => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
    return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
  }

  function contrastRatio(r1, g1, b1, r2, g2, b2) {
    const l1 = relLum255(r1, g1, b1), l2 = relLum255(r2, g2, b2);
    return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
  }

  function compOver(fg, bg) {
    const a = fg.a == null ? 1 : Math.min(1, Math.max(0, fg.a));
    return { r: fg.r * a + bg.r * (1 - a), g: fg.g * a + bg.g * (1 - a), b: fg.b * a + bg.b * (1 - a) };
  }

  // Colour stops of a computed gradient, alpha included (a fully transparent stop is
  // kept: composited over the backdrop below it becomes that backdrop, not nothing).
  function parseGradientStops(bgImg) {
    if (!bgImg || !/gradient\(/i.test(bgImg)) return null;
    const cleaned = bgImg.replace(/url\([^)]*\)/gi, "");
    const stops = [];
    const re = /rgba?\([^)]*\)|#[0-9a-f]{3,8}\b|\btransparent\b/gi;
    let m;
    while ((m = re.exec(cleaned))) {
      const c = m[0].toLowerCase() === "transparent" ? { r: 0, g: 0, b: 0, a: 0 } : E.parseColor(m[0]);
      if (c) stops.push(c);
    }
    return stops.length ? stops : null;
  }

  function inkStatsOnPixels(px, ink, thr) {
    const a = ink.a == null ? 1 : Math.min(1, Math.max(0, ink.a));
    let pass = 0, sum = 0, min = Infinity;
    for (let i = 0; i < px.length; i++) {
      const bg = px[i];
      const rr = contrastRatio(ink.r * a + bg.r * (1 - a), ink.g * a + bg.g * (1 - a), ink.b * a + bg.b * (1 - a), bg.r, bg.g, bg.b);
      sum += rr;
      if (rr < min) min = rr;
      if (rr >= thr) pass++;
    }
    return { frac: px.length ? pass / px.length : 0, mean: px.length ? sum / px.length : 0, min: min === Infinity ? 0 : min };
  }

  function verbatimInk(c) {
    if (c.a == null || c.a >= 0.99) {
      return "!#" + [c.r, c.g, c.b].map((v) => Math.round(v).toString(16).padStart(2, "0")).join("");
    }
    return `!rgba(${Math.round(c.r)},${Math.round(c.g)},${Math.round(c.b)},${Number(c.a.toFixed(3))})`;
  }

  // Sibling <img>/<canvas> painted behind the text (hero/photo headers): the text's own
  // ancestor chain is transparent, so the solid-backdrop walk sees the dark page and
  // keeps light ink over a light photo. Returns the media element only when no solid or
  // gradient layer between the text and the media already decides the backdrop (scrims).
  const mediaSampleCache = new WeakMap();
  function findMediaBehind(el, rect) {
    let companion = el;
    for (let level = 0; level < 3 && companion; level++) {
      const cont = companion.parentElement;
      if (!cont || cont === document.documentElement) return null;
      const kids = cont.children;
      if (kids && kids.length <= 24) {
        for (let i = 0; i < kids.length; i++) {
          const kid = kids[i];
          if (kid === companion || kid.contains(el)) continue;
          if (kid.tagName !== "IMG" && kid.tagName !== "CANVAS") continue;
          let kr;
          try { kr = kid.getBoundingClientRect(); } catch { continue; }
          if (kr.width < 8 || kr.height < 8) continue;
          const ix = Math.max(0, Math.min(rect.right, kr.right) - Math.max(rect.left, kr.left));
          const iy = Math.max(0, Math.min(rect.bottom, kr.bottom) - Math.max(rect.top, kr.top));
          if (ix * iy < 0.5 * rect.width * rect.height) continue;
          let before = false;
          try { before = Boolean(kid.compareDocumentPosition(companion) & Node.DOCUMENT_POSITION_FOLLOWING); } catch { /* ignore */ }
          if (!before) {
            let compAbove = false;
            try { compAbove = getComputedStyle(companion).position !== "static"; } catch { /* ignore */ }
            if (!compAbove) continue;
          }
          let blocked = false;
          for (let n = el; n && n !== cont; n = n.parentElement) {
            let ncs;
            try { ncs = getComputedStyle(n); } catch { break; }
            if (parseGradientStops(ncs.backgroundImage)) { blocked = true; break; }
            const bc = E.parseColor(ncs.backgroundColor);
            if (bc && bc.a >= 0.45) { blocked = true; break; }
          }
          if (blocked) return null;
          return kid;
        }
      }
      companion = cont;
    }
    return null;
  }

  // Pixels of the media region actually behind `rect` (object-fit aware), composited
  // over the known solid under-colour. Null for unloaded/tainted (cross-origin) media:
  // the caller then keeps the existing behaviour instead of guessing.
  function sampleMediaPixels(media, rect, underRgb) {
    let mr;
    try { mr = media.getBoundingClientRect(); } catch { return null; }
    const ix0 = Math.max(rect.left, mr.left), iy0 = Math.max(rect.top, mr.top);
    const ix1 = Math.min(rect.right, mr.right), iy1 = Math.min(rect.bottom, mr.bottom);
    if (ix1 <= ix0 || iy1 <= iy0 || mr.width <= 0 || mr.height <= 0) return null;
    const isCanvas = media.tagName === "CANVAS";
    const natW = isCanvas ? media.width : media.naturalWidth;
    const natH = isCanvas ? media.height : media.naturalHeight;
    if (!natW || !natH || (!isCanvas && !media.complete)) return null;
    const fit = isCanvas ? "fill" : (getComputedStyle(media).objectFit || "fill");
    let sx, sy, sw, sh;
    if (fit === "cover" || fit === "contain") {
      const scale = fit === "cover" ? Math.max(mr.width / natW, mr.height / natH) : Math.min(mr.width / natW, mr.height / natH);
      const offX = (mr.width - natW * scale) / 2, offY = (mr.height - natH * scale) / 2;
      sx = ((ix0 - mr.left) - offX) / scale;
      sy = ((iy0 - mr.top) - offY) / scale;
      sw = (ix1 - ix0) / scale;
      sh = (iy1 - iy0) / scale;
    } else {
      sx = (ix0 - mr.left) / mr.width * natW;
      sy = (iy0 - mr.top) / mr.height * natH;
      sw = (ix1 - ix0) / mr.width * natW;
      sh = (iy1 - iy0) / mr.height * natH;
    }
    sx = Math.max(0, Math.min(sx, natW - 1));
    sy = Math.max(0, Math.min(sy, natH - 1));
    sw = Math.max(1, Math.min(sw, natW - sx));
    sh = Math.max(1, Math.min(sh, natH - sy));
    const key = `${sx | 0},${sy | 0},${sw | 0},${sh | 0},${natW}x${natH}`;
    let perMedia = mediaSampleCache.get(media);
    const now = performance.now();
    if (perMedia) {
      const hit = perMedia.get(key);
      if (hit && now - hit.at < 5000) return hit.px;
    }
    const W = 36, H = Math.max(8, Math.min(36, Math.round(36 * sh / Math.max(1, sw)) || 36));
    const cv = document.createElement("canvas");
    cv.width = W; cv.height = H;
    const ctx = cv.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;
    ctx.fillStyle = `rgb(${underRgb.r | 0},${underRgb.g | 0},${underRgb.b | 0})`;
    ctx.fillRect(0, 0, W, H);
    try { ctx.drawImage(media, sx, sy, sw, sh, 0, 0, W, H); } catch { return null; }
    let data;
    try { data = ctx.getImageData(0, 0, W, H).data; } catch { return null; }
    const px = [];
    for (let i = 0; i < data.length; i += 4) px.push({ r: data[i], g: data[i + 1], b: data[i + 2] });
    if (!perMedia) { perMedia = new Map(); mediaSampleCache.set(media, perMedia); }
    if (perMedia.size < 24) perMedia.set(key, { at: now, px });
    else perMedia.set(key, { at: now, px });
    return px;
  }

  // Average-tone pixels of a CSS background raster (the sibling-media sampler above only
  // sees <img>/<canvas> elements). Position/size are ignored on purpose: this is a tone
  // verdict (light card vs dark photo), composited over the known solid beneath the image.
  // Only already-loaded images sample synchronously; tainted/pending ones return null and
  // the caller keeps the existing behaviour instead of guessing.
  const cssBgSampleCache = new WeakMap();
  function sampleCssBgPixels(node, underRgb) {
    let bgImg = "";
    try { bgImg = getComputedStyle(node).backgroundImage || ""; } catch { return null; }
    const u = cssUrlOf(bgImg);
    if (!u) return null;
    const abs = E.resolveUrl(u, location.href);
    if (!abs || !(abs.startsWith("data:") || /^https?:\/\//i.test(abs))) return null;
    const hit = cssBgSampleCache.get(node);
    if (hit && hit.url === abs && performance.now() - hit.at < 5000) return hit.px;
    const img = hit && hit.url === abs ? hit.img : new Image();
    if (!hit || hit.url !== abs) {
      // Not loaded yet: the first audit leaves the ink alone, and the load completion
      // re-queues a pass (same pattern as the remote-compile failure fallback) instead
      // of sampling a blank image.
      img.onload = () => { if (engineActive && document.body) scheduleViewportAudit(40, document.body, true); };
      try { img.src = abs; } catch { return null; }
    }
    if (!img.complete || !img.naturalWidth || !img.naturalHeight) {
      cssBgSampleCache.set(node, { url: abs, img, at: 0, px: null });
      return null;
    }
    const cv = document.createElement("canvas");
    cv.width = 16; cv.height = 16;
    const ctx = cv.getContext("2d", { willReadFrequently: true });
    if (!ctx) return null;
    ctx.fillStyle = `rgb(${underRgb.r | 0},${underRgb.g | 0},${underRgb.b | 0})`;
    ctx.fillRect(0, 0, 16, 16);
    try { ctx.drawImage(img, 0, 0, 16, 16); } catch { return null; }
    let data;
    try { data = ctx.getImageData(0, 0, 16, 16).data; } catch { return null; }
    const px = [];
    for (let i = 0; i < data.length; i += 4) px.push({ r: data[i], g: data[i + 1], b: data[i + 2] });
    cssBgSampleCache.set(node, { url: abs, img, at: performance.now(), px });
    return px;
  }

  function isSwitchKnobOrColorSwatch(el, rect, cs, bgParsed) {
    if (rect.width > 36 || rect.height > 36) return false;
    if (el.childElementCount > 0 || FORM_TAGS.has(el.tagName)) return false;
    if (el.textContent && el.textContent.trim().length > 0) return false;
    if (bgParsed) {
      const [, oa, ob] = E.rgbToOklab(bgParsed.r, bgParsed.g, bgParsed.b);
      if (Math.hypot(oa, ob) >= 0.055) return true;
    }
    if (el.closest && el.closest('[class*="swatch" i],[class*="color-item" i],[class*="color-filter" i],[class*="renk" i]')) {
      return true;
    }
    if (rect.width <= 28 && rect.height <= 28 && el.parentElement) {
      const rad = parseFloat(cs.borderTopLeftRadius) || 0;
      if (rad >= rect.height * 0.36 || (cs.borderRadius && cs.borderRadius.includes("50%"))) {
        const pr = el.parentElement.getBoundingClientRect();
        if (pr.width >= 24 && pr.width <= 68 && pr.height >= 12 && pr.height <= 38 && pr.width >= rect.width * 1.32) {
          return true;
        }
      }
    }
    return false;
  }

  function collectInlineSvgWrites(svg, rect, svgWrites, writes) {
    const wA = parseFloat(svg.getAttribute("width") || "0") || (rect ? rect.width : 0);
    const hA = parseFloat(svg.getAttribute("height") || "0") || (rect ? rect.height : 0);
    // `smallCtrl` gates the checkbox/radio-only `white fill -> well` rule. It must NEVER be
    // inferred from size alone: a 21x20 white send-arrow icon is not a checkbox, and flipping
    // its white ink to `#212223` makes it invisible on a dark page.
    const controlCtx = Boolean(svg.closest && svg.closest(
      'input,label,[role="checkbox"],[role="radio"],[class*="checkbox" i],[class*="radio" i],[class*="check-box" i]'
    ));
    const smallCtrl = controlCtx && wA >= 10 && wA <= 28 && hA >= 10 && hA <= 28 && Math.abs(wA - hA) <= 4;

    const inspectSvgNode = (n) => {
      if (n.tagName === "style" || n.tagName === "STYLE") {
        const orig = n.getAttribute("data-v-ocss") ?? n.textContent ?? "";
        let ch = false;
        const next = orig.replace(/\b(fill|stroke|stop-color)\s*:\s*([^;}"']+)/gi, (full, prop, val) => {
          const bang = /\s*!important\s*$/i.test(val) ? " !important" : "";
          const clean = bang ? val.replace(/\s*!important\s*$/i, "") : val;
          const mapped = E.mapSvgColor(clean, prop.toLowerCase(), smallCtrl, tokens);
          if (!mapped) return full;
          ch = true;
          return `${prop}:${mapped}${bang}`;
        });
        if (ch && n.textContent !== next) svgWrites.push({ n, type: "css", orig, next });
        return;
      }
      if (n.hasAttribute("style")) {
        const origSt = n.getAttribute("data-v-ost") ?? n.getAttribute("style") ?? "";
        if (/fill|stroke|stop-color|color/i.test(origSt)) {
          let stCh = false;
          const nextSt = origSt.replace(/\b(fill|stroke|stop-color|color)\s*:\s*([^;}"']+)/gi, (full, prop, val) => {
            const bang = /\s*!important\s*$/i.test(val) ? " !important" : "";
            const clean = bang ? val.replace(/\s*!important\s*$/i, "") : val;
            const mapped = E.mapSvgColor(clean, prop.toLowerCase(), smallCtrl, tokens);
            if (!mapped) return full;
            stCh = true;
            return `${prop}:${mapped}${bang}`;
          });
          if (stCh && n.getAttribute("style") !== nextSt) {
            svgWrites.push({ n, type: "attr", attr: "style", okey: "data-v-ost", orig: origSt, next: nextSt });
          }
        }
      }
      for (const [attr, okey] of [["fill", "data-v-ofill"], ["stroke", "data-v-ostroke"], ["stop-color", "data-v-ostop"]]) {
        const attrVal = n.getAttribute(attr);
        const storedOrig = n.getAttribute(okey);
        if (storedOrig !== null) {
          // A framework re-render (Vue/React) can restore its own value after our rewrite.
          // Detect it and treat the fresh value as the new source of truth instead of
          // re-applying a mapping that was computed from the stale original.
          const expect = E.mapSvgColor(storedOrig, attr, smallCtrl, tokens) || storedOrig;
          if (attrVal !== expect) n.removeAttribute(okey);
        }
        const raw = n.getAttribute(okey) ?? attrVal;
        if (!raw) continue;
        const mapped = E.mapSvgColor(raw, attr, smallCtrl, tokens);
        if (mapped && n.getAttribute(attr) !== mapped) {
          svgWrites.push({ n, type: "attr", attr, okey, orig: raw, next: mapped });
        }
      }
    };

    // Inspect `<svg>` root ITSELF (not just descendants!) plus inline `[style]` attributes on shapes
    inspectSvgNode(svg);
    const nodes = svg.querySelectorAll("[fill],[stroke],[stop-color],[style],style");
    for (let i = 0; i < nodes.length; i++) inspectSvgNode(nodes[i]);

    // Also catch dark CSS-inherited `fill` or `color` on small/icon SVGs (`currentColor` inheriting `#000`!)
    if (wA >= 8 && wA <= 140 && hA >= 8 && hA <= 64) {
      try {
        const scs = getComputedStyle(svg);
        const sColor = E.parseColor(scs.color);
        const sFill = scs.fill && scs.fill !== "none" && !scs.fill.startsWith("url(") ? E.parseColor(scs.fill) : null;
        let needFg = "", needFill = "";
        if (sColor && sColor.a >= 0.25) {
          const [cL, ca, cb] = E.rgbToOklab(sColor.r, sColor.g, sColor.b);
          if (Math.hypot(ca, cb) < 0.048 && cL < 0.54) needFg = scs.color;
        }
        if (sFill && sFill.a >= 0.25) {
          const [fL, fa, fb] = E.rgbToOklab(sFill.r, sFill.g, sFill.b);
          if (Math.hypot(fa, fb) < 0.048 && fL < 0.54) needFill = scs.fill;
        }
        if (needFg || needFill) {
          const sid = internGuard("", "bg", "", needFg, "", false, "", needFill);
          if (sid) writes.push(svg, "data-v-fb", sid);
        }
      } catch { /* ignore */ }
    }
  }

  function enqueueMediaImg(img) {
    if (!img || mediaQueuedEls.has(img)) return;
    mediaQueuedEls.add(img);
    mediaQueue.push(img);
    if (!mediaIdleId) mediaIdleId = rIC(pumpMediaQueue);
  }

  // Crawl only the offscreen subtrees that scrolled into (or near) the viewport. Each one is
  // crawled once, so the set shrinks to empty after the page has been read through.
  // `forceAll` re-reads every root's rect (layout-shift fallback / resize); plain scrolling
  // filters on the cached document span first so thousands of skipped roots cost no layout
  // reads. A skipped root can be a tall wrapper, so the test is span overlap, not its top.
  function auditPendingVisible(forceAll) {
    if (!engineActive || pendingVisibleEls.size === 0) return;
    const vh = window.innerHeight || 900;
    const sy = window.scrollY || 0;
    const nearLo = sy - 540, nearHi = sy + vh + 540;
    const vpLo = sy - 220, vpHi = sy + vh + 220;
    let n = 0;
    for (const [el, span] of pendingVisibleEls) {
      if (!el.isConnected) { pendingVisibleEls.delete(el); continue; }
      if (!forceAll && (span[1] < nearLo || span[0] > nearHi)) continue;
      let r;
      try { r = el.getBoundingClientRect(); } catch { pendingVisibleEls.delete(el); continue; }
      const top = r.top + sy, bottom = r.bottom + sy;
      if (bottom >= vpLo && top <= vpHi) {
        pendingVisibleEls.delete(el);
        auditedEls.delete(el);
        auditQueue.push(el);
      }
      if (++n >= 6000) break;
    }
    if (auditQueue.length && !auditRaf) auditRaf = requestAnimationFrame(runAuditSlice);
  }

  function enqueueVisibleRoots(root, forceReaudit) {
    if (!root) return;
    if (forceReaudit) auditedEls = new WeakSet();
    if (root.nodeType === 1) {
      auditQueue.push(root);
    } else if (root.children) {
      for (let i = 0; i < root.children.length; i++) auditQueue.push(root.children[i]);
    }
    if (!auditRaf) auditRaf = requestAnimationFrame(runAuditSlice);
  }

  function scheduleViewportAudit(delay, root, forceReaudit) {
    if (auditTimer) clearTimeout(auditTimer);
    auditTimer = setTimeout(() => {
      auditTimer = 0;
      if (engineActive) enqueueVisibleRoots(root || document.body, forceReaudit);
    }, delay);
  }

  // A collapsed element (display:none / visibility:hidden / zero-area) that flips its class or
  // `open`/`hidden`/`aria-expanded` state gets one deferred re-audit. Without this the one-shot
  // pass never saw the panel and it stayed paper-white on the dark page.
  function queueReveal(el) {
    if (!el || !collapsedEls.has(el)) return;
    pendingRevealEls.add(el);
    if (!revealTimer) revealTimer = requestAnimationFrame(flushReveal);
  }

  function flushReveal() {
    revealTimer = 0;
    if (!engineActive) { pendingRevealEls.clear(); return; }
    const retry = [];
    for (const el of pendingRevealEls) {
      if (!el.isConnected) continue;
      let r;
      try { r = el.getBoundingClientRect(); } catch { continue; }
      if (r.width > 0 && r.height > 0) {
        collapsedEls.delete(el);
        auditedEls.delete(el);
        auditQueue.push(el);
      } else {
        retry.push(el);
      }
    }
    pendingRevealEls.clear();
    if (!auditRaf && auditQueue.length > 0) {
      // Already inside a rAF callback: audit the revealed panel in this frame instead of
      // paying one more frame of white before it repaints.
      runAuditSlice();
    }
    // `display:none` flipped to `block` can still be laid out one frame later (Vue/React
    // transition wrappers); one cheap retry covers it without polling forever.
    if (retry.length > 0) {
      revealTimer = setTimeout(() => {
        revealTimer = 0;
        if (!engineActive) return;
        for (const el of retry) {
          if (el.isConnected && collapsedEls.has(el)) {
            let r;
            try { r = el.getBoundingClientRect(); } catch { continue; }
            if (r.width > 0 && r.height > 0) {
              collapsedEls.delete(el);
              auditedEls.delete(el);
              auditQueue.push(el);
            }
          }
        }
        if (!auditRaf && auditQueue.length > 0) auditRaf = requestAnimationFrame(runAuditSlice);
        if (pendingRevealEls.size > 0) revealTimer = requestAnimationFrame(flushReveal);
      }, 140);
    }
  }

  // A late stylesheet can repaint a page after its first audit -> invalidate the "already clean"
  // marks (throttled) so the next pass re-checks backgrounds, borders and pseudo overlays too.
  function invalidateAudit(minGap = 350) {
    const t = performance.now();
    if (t - lastInvalidate < minGap) return false;
    lastInvalidate = t;
    auditedEls = new WeakSet();
    return true;
  }

  // ---------- Late-Styled Surface Watch ----------
  // A stylesheet can land after the one-shot audit pass: the page's own CSS paints a big
  // surface white and no DOM mutation follows, so nothing re-queues it. The few large
  // unguarded surfaces are re-checked on a short timer until they get a background guard.
  const surfaceEls = new Set();
  let surfaceTimer = 0;
  let surfaceTicks = 0;
  const bootAt = performance.now();
  let lastSeedAt = 0;
  function surfaceMinArea() {
    return Math.max(12000, (window.innerWidth || 1280) * (window.innerHeight || 800) * 0.2);
  }

  function startSurfaceWatch() {
    if (surfaceTimer) return;
    surfaceTicks = 0;
    surfaceTimer = setTimeout(recheckSurfaces, 70);
  }

  // Seed the watch from the app shells: the full-page container that a late stylesheet paints
  // white is `main` / `#app` / a top-level wrapper, and the audit queue can be seconds behind.
  function seedSurfaces(fromMut) {
    const b = document.body;
    if (!b || !engineActive) return;
    // Mutation flushes re-seed every 250 ms through the hydration storm; each pass forces
    // layout over hundreds of candidate rects while the DOM is dirty. When a seeded surface
    // is still connected the watch is already armed — only a wholesale shell swap (all
    // seeded nodes disconnected) needs a fresh seed, and the boot timers still re-seed
    // unconditionally.
    if (fromMut) {
      for (const el of surfaceEls) if (el.isConnected) return;
    }
    const minArea = surfaceMinArea();
    const add = (el) => {
      if (!el || el === b || hasBgGuard(el)) return;
      let r;
      try { r = el.getBoundingClientRect(); } catch { return; }
      if (r.width * r.height >= minArea) surfaceEls.add(el);
    };
    const shells = b.querySelectorAll("main,[role=main],#app,#root,#__next,#__nuxt,body>div,body>section");
    for (let i = 0; i < shells.length && i < 60; i++) add(shells[i]);
    // Plus a shallow walk, so wrappers without a telling id/tag are covered too.
    let visited = 0;
    for (let i = 0; i < b.children.length && i < 30; i++) {
      const el = b.children[i];
      add(el);
      for (let j = 0; j < el.children.length && j < 20; j++) { add(el.children[j]); visited++; }
    }
    if (surfaceEls.size > 0) startSurfaceWatch();
  }

  // ---------- Viewport light-patch sampler ----------
  // DOM heuristics ("is this element audited?") kept missing the same failure class: a plate
  // that the page paints AFTER we walked over it. This samples what actually hits the screen
  // at a coarse grid and reports the element painting a light backdrop there, so the decision
  // (lift the curtain / darken an unreadable strip) is based on the rendered result.
  // Photos are never touched: `img/video/canvas/svg/iframe` end the walk (their pixels are the
  // site's content), and only CSS plates (background-color, or a light CSS gradient with no
  // url() layer) are ever returned.
  const MEDIA_TAGS = new Set(["IMG", "VIDEO", "CANVAS", "IFRAME", "PICTURE", "OBJECT", "EMBED"]);
  // `document.elementFromPoint` retargets to the shadow host, so a white plate inside an open
  // shadow root (consent widgets, web components) is invisible to the sampler. Descend into
  // the open root at the same point, and let the ancestor walk cross the shadow boundary.
  function deepElementFromPoint(x, y) {
    let el = document.elementFromPoint(x, y);
    for (let hop = 0; hop < 8 && el && el.shadowRoot; hop++) {
      let inner = null;
      try { inner = el.shadowRoot.elementFromPoint(x, y); } catch { break; }
      if (!inner || inner === el) break;
      el = inner;
    }
    return el;
  }
  // Full hit-test stack at the point (topmost first), descending into open shadow roots.
  // A transparent hit-testable layer (overlay slot, event shield) takes the top of the stack
  // while the plate that actually paints the pixels is the next entry; walking the whole stack
  // instead of only the first element also keeps media (img/canvas) from masking the card
  // behind it at that probe. pointer-events:none layers never enter this stack at all.
  function deepElementsFromPoint(x, y) {
    let list = null;
    try { list = document.elementsFromPoint(x, y); } catch { list = null; }
    const out = [];
    const added = new Set();
    const pushOne = (el, depth) => {
      if (!el || el.nodeType !== 1 || out.length >= 48) return;
      if (depth < 4 && el.shadowRoot && !added.has(el)) {
        let inner = null;
        try { inner = el.shadowRoot.elementsFromPoint(x, y); } catch { inner = null; }
        if (inner && inner.length) {
          for (let i = 0; i < inner.length && i < 24; i++) pushOne(inner[i], depth + 1);
        }
      }
      if (!added.has(el)) { added.add(el); out.push(el); }
    };
    if (!list || !list.length) {
      const one = deepElementFromPoint(x, y);
      if (one && one.nodeType === 1) out.push(one);
      return out;
    }
    for (let i = 0; i < list.length && out.length < 48; i++) pushOne(list[i], 0);
    return out;
  }
  // pointer-events:none layers paint on top but hit testing skips them, so neither
  // elementFromPoint nor elementsFromPoint ever reports a pe:none white panel. The audit
  // registers visible painted ones here; the sampler tests their boxes against the probe grid.
  // Largest boxes win the 64 slots: icons inherit pe:none and must not crowd out a full screen
  // panel that was registered later in the walk.
  const peNoneEls = new Map();
  let peCacheSig = "";
  let peCacheRects = null;
  function registerPeNone(el, area) {
    if (!el || !el.isConnected || peNoneEls.has(el)) return;
    if (peNoneEls.size >= 64) {
      let smallestEl = null, smallestArea = Infinity;
      for (const [x, a] of peNoneEls) {
        if (!x.isConnected) { peNoneEls.delete(x); continue; }
        if (a < smallestArea) { smallestArea = a; smallestEl = x; }
      }
      if (peNoneEls.size >= 64 && (!smallestEl || !(area > smallestArea))) return;
      if (smallestEl) peNoneEls.delete(smallestEl);
    }
    peNoneEls.set(el, area || 0);
  }
  function parentAcrossShadow(el) {
    if (el.parentElement) return el.parentElement;
    let rn = null;
    try { rn = el.getRootNode ? el.getRootNode() : null; } catch { return null; }
    return rn && rn.nodeType === 11 && rn.host ? rn.host : null;
  }
  function lightGradient(bgi) {
    if (!bgi || bgi === "none" || /url\(/i.test(bgi) || !/gradient\(/i.test(bgi)) return false;
    const stops = bgi.match(/rgba?\([^)]+\)|#[0-9a-f]{3,8}\b/gi) || [];
    let anyOpaque = false;
    for (let i = 0; i < stops.length; i++) {
      const sc = E.parseColor(stops[i]);
      if (!sc || sc.a < 0.16) continue;
      anyOpaque = true;
      if (E.rgbToOklab(sc.r, sc.g, sc.b)[0] < 0.58) return false;
    }
    return anyOpaque;
  }
  function sampleLightPatches(maxHits = 18, coarse = false) {
    lastAnySampleAt = performance.now();
    const vw = window.innerWidth || 1280, vh = window.innerHeight || 800;
    if (!document.body) return [];
    const rootEl = document.documentElement;
    // 6x12 = 72 probes is plenty for a "white band" verdict; 8x24 doubled the GCS cost per pass.
    // A thin white bar (28-56 px topbar/header band) slipped between the 40 px rows and read
    // as FOUC while the big card below was guarded: rows are half-step offset and capped at
    // 28 px so no band taller than a text line can hide between two probes.
    // Coarse passes run only behind the curtain while the parser is still building: the
    // viewport is covered anyway, so a thin plate can wait for the full-density passes
    // that gate the drop, and hit-testing the half-built tree at full density on every
    // 60 ms poll was a visible slice of first-load main-thread time.
    const stepX = Math.max(48, Math.ceil(vw / (coarse ? 3 : 4))), stepY = coarse ? Math.max(48, Math.ceil(vh / 12)) : Math.min(48, Math.max(28, Math.ceil(vh / 14)));
    const out = [];
    const seen = new Set();
    // Layers overlap heavily between neighbouring probes; cache computed styles per pass.
    const csCache = new Map();
    const getCs = (node) => {
      let cs = csCache.get(node);
      if (cs === undefined) {
        try { cs = getComputedStyle(node); } catch { cs = null; }
        if (csCache.size < 768) csCache.set(node, cs);
      }
      return cs;
    };
    // Snapshot registered pe:none layers once per pass. They never show up in hit testing,
    // so each probe tests the cached boxes instead of calling getBoundingClientRect per probe.
    let peRects = null;
    const peBoxes = () => {
      if (peRects) return peRects;
      // Cross-pass box cache: rects only move on scroll/layout/sheet changes, and the
      // registered set changing (size) covers audit registrations. Rebuilding cost a
      // GCS+rect per registered layer on every sample (~35 ms on DeepL's profile).
      const sig = (window.scrollY | 0) + "|" + sheetVersion + "|" + peNoneEls.size;
      if (peCacheRects && peCacheSig === sig) {
        let alive = true;
        for (const b of peCacheRects) if (!b.el.isConnected) { alive = false; break; }
        if (alive) { peRects = peCacheRects; return peRects; }
      }
      peRects = [];
      if (peNoneEls.size === 0) return peRects;
      for (const el of peNoneEls.keys()) {
        if (!el.isConnected) { peNoneEls.delete(el); continue; }
        const pcs = getCs(el);
        if (!pcs || pcs.pointerEvents !== "none" || pcs.display === "none" || pcs.visibility === "hidden") {
          peNoneEls.delete(el);
          continue;
        }
        let r;
        try { r = el.getBoundingClientRect(); } catch { continue; }
        if (r.width < 2 || r.height < 2) continue;
        peRects.push({ el, left: r.left, top: r.top, right: r.right, bottom: r.bottom });
      }
      peCacheSig = sig;
      peCacheRects = peRects;
      return peRects;
    };
    for (let y = Math.max(8, stepY >> 1); y < vh; y += stepY) {
      for (let x = stepX >> 1; x < vw; x += stepX) {
        // Hit testing returns only the topmost chain: a transparent hit-testable overlay
        // takes the first slot while the plate that paints the pixels sits beneath it.
        // Walk the whole stack (plus registered pe:none layers) topmost-first, so the first
        // opaque backdrop found is the one actually painting at this point.
        const cands = [];
        const boxes = peBoxes();
        for (let i = 0; i < boxes.length; i++) {
          const b = boxes[i];
          if (x >= b.left && x < b.right && y >= b.top && y < b.bottom) cands.push(b.el);
        }
        const stack = deepElementsFromPoint(x, y);
        for (let i = 0; i < stack.length; i++) cands.push(stack[i]);
        if (cands.length === 0) continue;
        let inkL = -1, plate = null, plateBg = "", plateImg = "", plateRole = "bg";
        let decided = false;
        for (let ci = 0; ci < cands.length && !decided; ci++) {
          const el = cands[ci];
          if (!el || el.nodeType !== 1) continue;
          const tag = el.tagName;
          if (MEDIA_TAGS.has(tag) || el instanceof SVGElement) continue; // media: never a plate; keep descending
          const cs = getCs(el);
          if (!cs || cs.display === "none" || cs.visibility === "hidden") continue;
          if (el === rootEl) {
            // The root paints the canvas; guard `body` (a real descendant) for it.
            const hc = E.parseColor(cs.backgroundColor);
            if (hc && hc.a >= 0.16) {
              if (E.rgbToOklab(hc.r, hc.g, hc.b)[0] >= 0.62) {
                plate = document.body || el; plateBg = cs.backgroundColor; plateRole = "bg-canvas";
              }
              decided = true;
            }
            continue;
          }
          if (inkL < 0 && el !== document.body && hasDirectText(el)) {
            const ic = E.parseColor(cs.color);
            if (ic && ic.a >= 0.3) inkL = E.rgbToOklab(ic.r, ic.g, ic.b)[0];
          }
          const isBody = el === document.body;
          const c = E.parseColor(cs.backgroundColor);
          const opaque = c && c.a >= 0.16;
          const bgi = cs.backgroundImage;
          const grad = lightGradient(bgi);
          if (opaque) {
            if (E.rgbToOklab(c.r, c.g, c.b)[0] >= 0.62) {
              plate = el; plateBg = cs.backgroundColor; plateImg = grad ? bgi : "";
              plateRole = isBody ? "bg-canvas" : "bg";
            }
            decided = true; // first opaque backdrop is the one that paints
          } else if (grad && bgi && bgi !== "none") {
            plate = el; plateBg = ""; plateImg = bgi; plateRole = isBody ? "bg-canvas" : "bg";
            decided = true;
          }
        }
        if (!decided && !plate) {
          // A zero-height body (absolute-positioned app shell) is missing from
          // elementsFromPoint even though its background paints the canvas.
          const owners = [document.body, rootEl];
          for (let oi = 0; oi < owners.length; oi++) {
            const owner = owners[oi];
            if (!owner) continue;
            const cs = getCs(owner);
            if (!cs || cs.display === "none" || cs.visibility === "hidden") continue;
            const hc = E.parseColor(cs.backgroundColor);
            if (hc && hc.a >= 0.16) {
              if (E.rgbToOklab(hc.r, hc.g, hc.b)[0] >= 0.62) {
                plate = document.body || owner; plateBg = cs.backgroundColor; plateRole = "bg-canvas";
              }
              break;
            }
          }
        }
        if (!plate || seen.has(plate) || hasBgGuard(plate)) continue;
        seen.add(plate);
        let area;
        if (plate === document.body || plate === rootEl) area = vw * vh;
        else { const r = plate.getBoundingClientRect(); area = Math.max(0, r.width) * Math.max(0, r.height); }
        out.push({ el: plate, bg: plateBg, bgImg: plateImg, role: plateRole, inkL, area });
        if (out.length >= maxHits) return out;
      }
    }
    return out;
  }

  // Darkens sampled plates whose ink is light (unreadable light-on-light) or, with
  // `mode` = "safe", every plate large enough to read as a white band. Photos are excluded
  // by construction: media elements are never sampled and only CSS plates are rewritten.
  // Total light area a sample pass found. Several small white plates (filter section
  // headers, chips, list separators) added up paint as much white as one big plate, so
  // "big" is a budget across hits, not a per-element test.
  function lightHitsTotalArea(hits) {
    let a = 0;
    for (let i = 0; i < hits.length; i++) a += hits[i].area || 0;
    return a;
  }
  function guardLightPatches(hits, mode = "ink") {
    if (!hits || !hits.length) return 0;
    if (remotePending > 0 || !firstSyncDone) return 0;
    const vpArea = (window.innerWidth || 1280) * (window.innerHeight || 800);
    const bigTotal = mode === "safe" && lightHitsTotalArea(hits) >= vpArea * 0.04;
    const writes = [];
    let n = 0;
    for (let i = 0; i < hits.length; i++) {
      const h = hits[i];
      if ((!h.bg && !h.bgImg) || !h.el.isConnected) continue;
      if (mode === "ink" && !(h.inkL >= 0.5)) continue;
      if (mode === "safe" && !(h.inkL >= 0.5) && h.area < vpArea * 0.04 && !bigTotal) continue;
      if (h.bg) { const c = E.parseColor(h.bg); if (!c || c.a < 0.16) continue; }
      if (bgTransitioning(h.el)) continue;
      const gid = mergedBgGuardId(h.el, h.bg || "", h.role || "bg", h.bgImg || "");
      if (!gid) continue;
      writes.push(h.el, "data-v-fb", gid);
      bgGuardedEls.add(h.el);
      n++;
    }
    if (n) {
      flushGuardSheets();
      commitWriteTriples(writes);
    }
    return n;
  }

  // CSS animations and transitions repaint an element without any DOM mutation to react
  // to: a keyframe rule in a stylesheet we do not own can drive an already-audited dark
  // block to white. `animationstart` / `transitionrun` fire as the effect is created, so
  // we read its keyframes, cancel the effect and write the guard before it paints light.
  // A running transition outranks even `!important` author declarations, which is why the
  // effect is cancelled instead of only being overridden.
  function colorLum(str) {
    if (!str) return -1;
    const sc = E.parseColor(str);
    if (!sc || sc.a < 0.16) return -1;
    return E.rgbToOklab(sc.r, sc.g, sc.b)[0];
  }
  // Loading spinners restart the same animation_name on the same element dozens of times
  // during a page load; each restart used to re-run the keyframe scan + ancestor style walk
  // (~140 ms of self time on DeepL's profile). One handling per (element, name) per 800 ms
  // keeps the cancel+guard for genuinely new effects; restarts inside the window are
  // covered by the light-watch sampler backstop.
  const cssEffectSeen = new WeakMap();
  // An element mid-transition on background-color reads its ANIMATED (still light)
  // computed color; guarding that snapshot wrote a permanent dark guard over a surface
  // the compiled sheet was already painting dark (translucent panel cards: the compiled
  // rgb(41,41,41) hid under a stale rgb(32,33,34) guard). Callers invoke this only for
  // elements already judged light, so the getAnimations() cost stays off the hot path.
  function bgTransitioning(el) {
    let anims;
    try { anims = el.getAnimations(); } catch { return false; }
    for (const a of anims) {
      if (a.playState !== "running" && a.playState !== "pending") continue;
      const tp = a.transitionProperty;
      if (tp) { if (/background/.test(tp)) return true; continue; }
      try {
        const kfs = a.effect && a.effect.getKeyframes ? a.effect.getKeyframes() : [];
        for (const k of kfs) if (k.backgroundColor || k.background) return true;
      } catch { /* ignore */ }
    }
    return false;
  }

  // For a running background TRANSITION, the destination (last keyframe) decides: a
  // transition the compiled sheet just started from light to dark must be left alone —
  // guardCssEffect otherwise cancelled it and guarded the light from-value, pinning
  // surfaces at the stale guard colour forever (DeepL panels: rgb(41,41,41) under a
  // rgb(32,33,34) guard). Returns null when no bg transition is running.
  const bgDestCache = new WeakMap();
  function bgTransitionDest(el) {
    const hit = bgDestCache.get(el);
    if (hit && performance.now() - hit.t < 120) return hit.v;
    const v = bgTransitionDestUncached(el);
    bgDestCache.set(el, { t: performance.now(), v });
    return v;
  }
  function bgTransitionDestUncached(el) {
    let anims;
    try { anims = el.getAnimations(); } catch { return null; }
    for (const a of anims) {
      if (a.playState !== "running" && a.playState !== "pending") continue;
      const tp = a.transitionProperty;
      if (!tp || !/background/.test(tp)) continue;
      let kfs;
      try { kfs = a.effect && a.effect.getKeyframes ? a.effect.getKeyframes() : []; } catch { continue; }
      for (let i = kfs.length - 1; i >= 0; i--) {
        const v = kfs[i].backgroundColor || kfs[i].background;
        if (!v) continue;
        const cols = String(v).match(/rgba?\([^)]+\)|#[0-9a-f]{3,8}\b/gi) || [];
        for (const col of cols) {
          const lum = colorLum(col);
          if (lum >= 0) return { destLight: lum >= 0.62 };
        }
        break;
      }
      return { destLight: true };
    }
    return null;
  }

  function guardCssEffect(el, nameKey) {
    if (!engineActive || !el || el.nodeType !== 1 || !el.isConnected) return;
    if (remotePending > 0 || !firstSyncDone) return;
    if (nameKey) {
      let seen = cssEffectSeen.get(el);
      if (!seen) { seen = new Map(); cssEffectSeen.set(el, seen); }
      const t = performance.now();
      if (t - (seen.get(nameKey) || 0) < 800) return;
      seen.set(nameKey, t);
    }
    // Sub-icon targets (spinners, glyphs, caret spans) dominate the event stream on
    // animation-heavy pages and can neither paint a plate nor cover one: the late area
    // check already refuses to guard them, so skip the keyframe scan + ancestor style
    // walk entirely below 0.25% of the viewport. The sampler still catches any plate a
    // small element might reveal.
    {
      let rr = null;
      try { rr = el.getBoundingClientRect(); } catch { /* ignore */ }
      if (rr && rr.width * rr.height < (window.innerWidth || 1280) * (window.innerHeight || 800) * 0.0025) {
        return;
      }
    }
    // A background transition heading to a dark destination (the compiled sheet turning
    // this surface dark right now) must not be cancelled/guarded from its light start.
    const dest0 = bgTransitionDest(el);
    if (dest0 && !dest0.destLight) return;
    let anims = [];
    try { anims = el.getAnimations(); } catch { return; }
    let lightBg = "", plate = null, plateRole = "bg", plateImg = "";
    for (let i = 0; i < anims.length; i++) {
      let kfs = [];
      try { kfs = anims[i].effect && anims[i].effect.getKeyframes ? anims[i].effect.getKeyframes() : []; } catch { kfs = []; }
      for (let k = 0; k < kfs.length; k++) {
        const kf = kfs[k];
        if (kf.backgroundColor && colorLum(kf.backgroundColor) >= 0.62 && !lightBg) lightBg = kf.backgroundColor;
        if (kf.background) {
          const cols = String(kf.background).match(/rgba?\([^)]+\)|#[0-9a-f]{3,8}\b/ig) || [];
          for (let q = 0; q < cols.length; q++) if (colorLum(cols[q]) >= 0.62 && !lightBg) lightBg = cols[q];
        }
      }
    }
    // A reveal (opacity / transform / filter / clip-path) can also expose a light block
    // that was invisible while the audit walked past it: look at what the element (or its
    // nearest opaque ancestor) is actually painting.
    let cur = el;
    const rootEl = document.documentElement;
    for (let d = 0; d < 14 && cur && cur.nodeType === 1; d++, cur = parentAcrossShadow(cur)) {
      if (MEDIA_TAGS.has(cur.tagName) || cur instanceof SVGElement) break;
      let cs; try { cs = getComputedStyle(cur); } catch { break; }
      if (cur === rootEl) {
        const hc = E.parseColor(cs.backgroundColor);
        if (hc && hc.a >= 0.16 && E.rgbToOklab(hc.r, hc.g, hc.b)[0] >= 0.62) { plate = document.body || cur; plateRole = "bg-canvas"; }
        break;
      }
      const c = E.parseColor(cs.backgroundColor);
      if (c && c.a >= 0.16) {
        const dc = bgTransitionDest(cur);
        if (dc && !dc.destLight) break;
        if (E.rgbToOklab(c.r, c.g, c.b)[0] >= 0.62) { plate = cur; plateRole = cur === document.body ? "bg-canvas" : "bg"; if (!lightBg) lightBg = cs.backgroundColor; }
        break;
      }
      if (lightGradient(cs.backgroundImage)) { plate = cur; plateRole = cur === document.body ? "bg-canvas" : "bg"; plateImg = cs.backgroundImage; break; }
    }
    if (!lightBg && !plateImg) return;
    for (let i = 0; i < anims.length; i++) { try { anims[i].cancel(); } catch { /* ignore */ } }
    const target = plate || el;
    const vpArea = (window.innerWidth || 1280) * (window.innerHeight || 800);
    let area = vpArea;
    if (target !== document.body && target !== rootEl) {
      const r = target.getBoundingClientRect();
      area = Math.max(0, r.width) * Math.max(0, r.height);
    }
    if (!plateImg && area < vpArea * 0.01) return; // a tiny pill animating light is not a plate
    const gid = internGuard(plateImg ? "" : lightBg, plateRole, plateImg, "", "", false);
    if (!gid) return;
    flushGuardSheets();
    target.setAttribute("data-v-fb", gid);
    bgGuardedEls.add(target);
  }
  document.addEventListener("animationstart", (ev) => guardCssEffect(ev.target, ev.animationName || ""), true);
  document.addEventListener("transitionrun", (ev) => guardCssEffect(ev.target, ev.propertyName || ""), true);

  // True once the page has actually rendered something: text, a media/control box or a
  // viewport-sized container. An empty SPA shell (`<div id=app></div>`) returns false, so the
  // curtain is not lifted a second before the app paints its white layout.
  function pageHasVisibleContent() {
    const b = document.body;
    if (!b) return false;
    if (document.readyState === "loading") return false;
    try {
      const txt = b.innerText;
      if (txt && txt.trim().length > 0) return true;
      const vw = window.innerWidth || 1280, vh = window.innerHeight || 800;
      const media = b.querySelectorAll("img,video,canvas,svg,input,button,select,textarea");
      for (let i = 0; i < media.length && i < 30; i++) {
        const r = media[i].getBoundingClientRect();
        if (r.width >= 8 && r.height >= 8) return true;
      }
      for (let i = 0; i < b.children.length && i < 40; i++) {
        const r = b.children[i].getBoundingClientRect();
        if (r.width * r.height >= vw * vh * 0.05) return true;
      }
    } catch { /* ignore */ }
    return false;
  }

  // Keeps the pre-audit curtain up until the page has rendered real content AND the sampled
  // viewport has stayed clean for a stable window (or the hard cap fires), and darkens big
  // plates in the meantime.
  let curtainPoll = 0;
  // curtainArmedAt is declared with the other curtain state above and set in installEarlyBase.
  let lastBigPlateAt = 0;
  function auditDrainCurtain() {
    if (!curtainDropped) curtainTick();
  }
  function startCurtainPoll(delay = 60) {
    if (curtainDropped || curtainPoll) return;
    curtainPoll = setTimeout(curtainTick, delay);
  }
  function curtainTick() {
    curtainPoll = 0;
    if (curtainDropped) return;
    if (!document.body) { curtainPoll = setTimeout(curtainTick, 50); return; }
    if (!curtainArmedAt) curtainArmedAt = performance.now();
    const now = performance.now();
    // Ready-phase polls shrink to 8 ms near the drop thresholds; sampling the full probe
    // grid on each one re-runs ~144 hit tests for a verdict that cannot have changed in
    // 40 ms. Reuse the last pass and wake again when it could matter.
    if (now - lastAnySampleAt < 40) { curtainPoll = setTimeout(curtainTick, 40); return; }
    // While bg guarding is frozen (first compile not applied yet / SW compiles in
    // flight) a sample can neither guard nor clear: the curtain stays up regardless.
    // Poll cheaply until the freeze lifts instead of hit-testing on every tick.
    if (!firstSyncDone || remotePending > 0) { curtainPoll = setTimeout(curtainTick, 100); return; }
    const vpArea = (window.innerWidth || 1280) * (window.innerHeight || 800);
    const coarse = document.readyState === "loading";
    let hits = sampleLightPatches(18, coarse);
    let big = lightHitsTotalArea(hits) >= vpArea * 0.04;
    if (big) {
      guardLightPatches(hits, "safe");
      lastBigPlateAt = now;
      hits = sampleLightPatches(18, coarse);
      big = lightHitsTotalArea(hits) >= vpArea * 0.04;
    }
    const stable = now - Math.max(lastBigPlateAt, curtainArmedAt);
    // Two independent reasons to keep it up: the parser is still building (an empty shell
    // samples "clean" and the app then paints white 3 s later on a slow phone), or the page
    // has finished parsing but its app has not rendered any content yet.
    const ready = document.readyState !== "loading" && pageHasVisibleContent();
    if (!big && ready && stable > 220 && now - curtainArmedAt > 260) { if (dropCurtain()) return; }
    // Next wake: while loading or a big plate is up, poll at 60 ms as before. Once the page
    // is ready and clean, wake exactly when the 260/220 thresholds first hold instead of
    // overshooting them by up to a full 60 ms poll interval on every fast page.
    const wakeAt = Math.max(curtainArmedAt + 261, Math.max(lastBigPlateAt, curtainArmedAt) + 221);
    const delay = big || !ready ? (document.readyState === "loading" ? 100 : 60) : Math.min(60, Math.max(8, wakeAt - now));
    if (now - curtainArmedAt < CURTAIN_MAX_MS || provisionalDark) curtainPoll = setTimeout(curtainTick, delay);
    // A parser that is still loading at the cap has not rendered its app yet; hold a little
    // longer (hard stop at 2x) instead of uncovering a blank shell that paints white later.
    else if (document.readyState === "loading" && now - curtainArmedAt < CURTAIN_MAX_MS * 2) curtainPoll = setTimeout(curtainTick, delay);
    else dropCurtain();
  }

  // After the curtain is gone, keep sampling for the life of the page: SPA panels, accordions
  // and late CSS chunks keep appearing, and on a slow phone the app's first render can land
  // seconds after DOMContentLoaded. A white plate that is painted by a JS task is caught by
  // the mutation-triggered rAF sample BEFORE the browser paints that frame (guard writes and
  // the sheet flush happen synchronously inside the frame callback). The timer chain is the
  // backstop for CSS-driven changes that fire no mutation we listen to.
  let lightWatchTimer = 0;
  let lightWatchTicks = 0;
  let lightWatchRaf = 0;
  let lastLightSampleAt = 0;
  // Every sampler (curtain poll, light-watch timer, mutation rAF kick) used to run its own
  // 144-probe hit-test pass on its own clock: timer+rAF pairs sampled twice inside 100 ms and
  // the curtain's ready-phase polls dropped to 8 ms spacing. One shared timestamp gates all
  // three so a pass that just ran is never repeated by the next caller a few ms later.
  let lastAnySampleAt = 0;
  let lightKickTimer = 0;
  let lightShiftObs = null;
  let flashCoverUntil = 0;
  let flashCoverTimer = 0;

  // Re-arm the opaque cover when a big light plate survives the guard pass (e.g. it can only
  // be fixed by the audit slice). The cover is dark, never white, and lifts as soon as the
  // viewport samples clean again (hard limit 700 ms, then the guard has had its chance).
  function coverFlash() {
    const root = document.documentElement;
    if (!root || !engineActive || !earlyBaseEl) return;
    if (!root.hasAttribute("data-vsp-c")) root.setAttribute("data-vsp-c", "1");
    flashCoverUntil = performance.now() + 700;
    if (flashCoverTimer) return;
    const tick = () => {
      flashCoverTimer = 0;
      const r = document.documentElement;
      if (!engineActive || !earlyBaseEl) { if (r) r.removeAttribute("data-vsp-c"); return; }
      const vpArea = (window.innerWidth || 1280) * (window.innerHeight || 800);
      const hits = sampleLightPatches();
      const big = lightHitsTotalArea(hits) >= vpArea * 0.04;
      if (big) guardLightPatches(hits, "safe");
      if (big && performance.now() < flashCoverUntil) { flashCoverTimer = setTimeout(tick, 60); return; }
      if (r) r.removeAttribute("data-vsp-c");
    };
    flashCoverTimer = setTimeout(tick, 70);
  }

  function lightWatchSample() {
    if (!engineActive) return 0;
    // Timer ticks and mutation rAF kicks share this entry point; if either just sampled,
    // the second pass a few ms later re-runs the full probe grid for nothing.
    if (performance.now() - lastAnySampleAt < 350) return 0;
    if (!firstSyncDone || remotePending > 0) return 0;
    lastLightSampleAt = performance.now();
    const hits = sampleLightPatches();
    if (!hits.length) return 0;
    const vpArea = (window.innerWidth || 1280) * (window.innerHeight || 800);
    const big = lightHitsTotalArea(hits) >= vpArea * 0.04;
    const n = guardLightPatches(hits, "safe");
    // A skipped offscreen subtree can slide into view from a layout shift (no scroll event).
    // A white hit inside the viewport is the signal to crawl those skipped roots now.
    if (pendingVisibleEls.size > 0) {
      const now = performance.now();
      if (now - lastPendingLightCrawlAt > 400) {
        lastPendingLightCrawlAt = now;
        auditPendingVisible(true);
      }
    }
    if (n > 0) {
      // A guarded plate can unbalance a container above it: let the audit re-check the tree.
      invalidateAudit(300);
      scheduleViewportAudit(30, document.body, false);
    }
    if (big) {
      const again = sampleLightPatches();
      const left = lightHitsTotalArea(again) >= vpArea * 0.04;
      if (left) coverFlash();
    }
    return n;
  }
  function lightWatchSampleRaf() {
    lightWatchRaf = 0;
    if (!engineActive || !curtainDropped) return;
    if (document.visibilityState === "hidden") return;
    lightWatchSample();
  }
  function lightWatchTick() {
    lightWatchTimer = 0;
    if (!engineActive) { stopLightWatch(); return; }
    if (document.visibilityState !== "hidden") lightWatchSample();
    const n = ++lightWatchTicks;
    const hidden = document.visibilityState === "hidden";
    // The timer chain is only the backstop: mutation kicks sample in the next frame and
    // every stylesheet landing goes through syncStylesheets -> kickLightWatch. At the old
    // 120 ms cadence the backstop alone cost ~270 ms of hit-testing over a 7 s DeepL load
    // (26 full-grid passes) for plates the kicks had already caught.
    const d = hidden ? 1200 : n < 3 ? 500 : n < 12 ? 1500 : 3000;
    lightWatchTimer = setTimeout(lightWatchTick, d);
  }
  // DOM mutation / layout shift hook: sample in the coming frame, before it is painted.
  function kickLightWatch() {
    if (!engineActive || !curtainDropped || lightWatchRaf || lightKickTimer) return;
    // A full 72-probe viewport sample ran on every animation frame while a framework was
    // re-rendering (~50 ms/frame on heavy pages). Throttle mutation-triggered samples to
    // 350 ms with a trailing timeout: isolated mutations still sample in the next frame
    // (the gate only bites right after a sample), and the timer chain keeps sampling
    // during a continuous mutation stream.
    const wait = 350 - (performance.now() - lastLightSampleAt);
    if (wait > 0) {
      lightKickTimer = setTimeout(() => { lightKickTimer = 0; kickLightWatch(); }, wait);
      return;
    }
    lightWatchRaf = requestAnimationFrame(lightWatchSampleRaf);
  }
  function startLightWatch() {
    if (!lightShiftObs && typeof PerformanceObserver === "function") {
      try {
        lightShiftObs = new PerformanceObserver((list) => {
          let big = false;
          for (const e of list.getEntries()) if (!e.hadRecentInput && e.value > 0.004) { big = true; break; }
          if (big) kickLightWatch();
        });
        lightShiftObs.observe({ type: "layout-shift", buffered: true });
      } catch { lightShiftObs = null; }
    }
    if (lightWatchTimer || lightWatchRaf) return;
    lightWatchTimer = setTimeout(lightWatchTick, 80);
  }
  function stopLightWatch() {
    if (lightWatchTimer) { clearTimeout(lightWatchTimer); lightWatchTimer = 0; }
    if (lightWatchRaf) { cancelAnimationFrame(lightWatchRaf); lightWatchRaf = 0; }
    if (lightKickTimer) { clearTimeout(lightKickTimer); lightKickTimer = 0; }
    if (flashCoverTimer) { clearTimeout(flashCoverTimer); flashCoverTimer = 0; }
    try { const r = document.documentElement; if (r && r.hasAttribute("data-vsp-c")) r.removeAttribute("data-vsp-c"); } catch { /* ignore */ }
    if (lightShiftObs) { try { lightShiftObs.disconnect(); } catch { /* ignore */ } lightShiftObs = null; }
    lightWatchTicks = 0;
  }

  // Last verified signature per surface: rect + sheet version + foreign-mutation stamp.
  // An unchanged signature means the computed background cannot have changed, so the
  // per-tick style read is skipped (the watch ticks at 250 ms over ~20 shells).
  const surfaceSig = new WeakMap();

  function recheckSurfaces() {
    surfaceTimer = 0;
    if (!engineActive || surfaceEls.size === 0) return;
    if (remotePending > 0 || !firstSyncDone) { surfaceTimer = setTimeout(recheckSurfaces, 150); return; }
    const writes = [];
    for (const el of surfaceEls) {
      if (!el.isConnected || hasBgGuard(el)) { surfaceEls.delete(el); continue; }
      let r;
      try { r = el.getBoundingClientRect(); } catch { surfaceEls.delete(el); continue; }
      const sig = r.width + "x" + r.height + "@" + Math.round(r.top + (window.scrollY || 0)) + "|" + sheetVersion + "|" + lastMutAt;
      if (surfaceSig.get(el) === sig) continue;
      surfaceSig.set(el, sig);
      let cs;
      try { cs = getComputedStyle(el); } catch { surfaceEls.delete(el); continue; }
      if (r.width * r.height < 12000) { surfaceEls.delete(el); continue; }
      if (cs.display === "none" || cs.visibility === "hidden") { surfaceEls.delete(el); continue; }
      const bgStr = cs.backgroundColor;
      const bc = E.parseColor(bgStr);
      if (!bc || bc.a < 0.16) continue; // still transparent: the stylesheet has not landed yet
      const [bL, ba, bb] = E.rgbToOklab(bc.r, bc.g, bc.b);
      const bC = Math.hypot(ba, bb);
      if (bL < 0.62 || (bL < 0.72 && bC >= 0.115)) { surfaceEls.delete(el); continue; }
      if (bgTransitioning(el)) continue;
      const gid = mergedBgGuardId(el, bgStr, "bg");
      if (gid) { writes.push(el, "data-v-fb", gid); bgGuardedEls.add(el); }
    }
    if (guardDirty) flushGuardSheets();
    if (writes.length) commitWriteTriples(writes);
    if (surfaceEls.size > 0 && ++surfaceTicks < 12) surfaceTimer = setTimeout(recheckSurfaces, 400);
  }

  function runAuditSlice() {
    auditRaf = 0;
    if (!engineActive || auditQueue.length === 0) {
      auditQueue.length = 0;
      return;
    }

    const t0 = performance.now();
    const recentMutSlice = performance.now() - lastMutAt < 1500;
    const vh = window.innerHeight || 900;
    const writes = [];
    const svgWrites = [];

    // ===== PHASE 1: READ ONLY (ZERO DOM / CSS WRITES!) =====
    // One element minimum, then the 7.5 ms frame budget decides. The old `checked < 12`
    // floor forced at least 12 nodes per frame: a 24k-node page needed 2000 frames (33 s)
    // to finish its first pass, so the page stayed white for half a minute.
    let checked = 0;
    while (auditQueue.length > 0 && (checked === 0 || (performance.now() - t0) < 7.5)) {
      const el = auditQueue.pop();
      if (!el || !el.isConnected || el.nodeType !== 1) continue;

      const tag = el.tagName;
      if (NON_VISUAL.has(tag)) continue;

      if (tag === "IMG") {
        if (!auditedEls.has(el)) {
          const r = el.getBoundingClientRect();
          if (r.bottom >= -200 && r.top <= vh + 200) {
            auditedEls.add(el);
      checked++;
            enqueueMediaImg(el);
            // An <img> can paint its visible glyph through background-image instead of src
            // (Gmail `img.ajz`: cleardot.gif src + black PNG caret background).
            if (r.width >= 8 && r.height >= 8 && r.width <= 96 && r.height <= 96) {
              try { maybeBgIcon(el, getComputedStyle(el), r.width, r.height); } catch { /* ignore */ }
            }
          }
        }
        continue;
      }

      if (el instanceof SVGElement) {
        if (tag.toLowerCase() === "svg" && (!auditedEls.has(el) || el.hasAttribute("data-v-svg"))) {
          const r = el.getBoundingClientRect();
          if (r.bottom >= -200 && r.top <= vh + 200) {
            auditedEls.add(el);
            const svgBefore = svgWrites.length;
            checked++;
            collectInlineSvgWrites(el, r, svgWrites, writes);
            // Re-verify on later passes only where we actually rewrote something
            if (svgWrites.length > svgBefore && el.getAttribute("data-v-svg") !== "1") {
              writes.push(el, "data-v-svg", "1");
            }
          }
        }
        continue;
      }

      if (el.shadowRoot) registerShadow(el.shadowRoot);

      // Seen-element fast path, before any layout/style read: a non-text container that
      // already carries its bg guard needs nothing on ordinary passes (new nodes arrive
      // via mutation enqueues, sheet changes reset `seen`), and on a quiet page (no
      // foreign mutation for 1.5 s) even text carriers have nothing to re-verify —
      // syncs reset `seen` when their inputs change. Previously every pop paid a
      // getBoundingClientRect first (~7.7k reads / 7 s to audit only ~2.7k elements).
      let textishPre = null;
      if (auditedEls.has(el) && el !== document.body && el !== document.documentElement) {
        textishPre = FORM_TAGS.has(tag) || tag === "I" || !el.firstElementChild || hasDirectText(el);
        if ((!textishPre && hasBgGuard(el)) || !recentMutSlice) continue;
      }

      const isRootContainer = el === document.body || el === document.documentElement;
      const rect = isRootContainer ? null : el.getBoundingClientRect();

      // Subtree pruning: skip ENTIRE 250-node offscreen product card in 1 check!
      // Any positive-height box fully outside the margin prunes (not just >24px):
      // offscreen leaves were previously walked + style-read only to be deferred by
      // the scroll crawl anyway, and hydration churn produced thousands of them.
      if (rect && rect.height > 0 && (rect.bottom < -220 || rect.top > vh + 220)) {
        // Remember the skipped root so a scroll can crawl it; without this the only
        // way back was re-queueing the WHOLE body on every scroll (24k nodes -> 679 ms/6 s).
        if (!auditedEls.has(el)) { auditedEls.add(el); const sy = window.scrollY || 0; pendingVisibleEls.set(el, [rect.top + sy, rect.bottom + sy]); }
        continue;
      }

      // Big or top-level unguarded surfaces are the ones that flash white when a stylesheet
      // lands late. Depth-bounded so the watch stays a few dozen nodes, not every card.
      if (rect && surfaceEls.size < 120 && !hasBgGuard(el) && rect.height >= 24) {
        let depth = 0, p = el.parentElement;
        while (p && p !== document.body && depth < 5) { depth++; p = p.parentElement; }
        if (depth <= 3 || rect.width * rect.height >= surfaceMinArea()) {
          surfaceEls.add(el);
          startSurfaceWatch();
        }
      }

      // Layout-heavy nodes are audited once (cheap). Text & icon carriers are re-verified on
      // every pass so late-loading CSS-in-JS / SPA theme swaps can never leave dark ink on dark.
      const seen = auditedEls.has(el);
      const textish = textishPre !== null ? textishPre : (FORM_TAGS.has(tag) || tag === "I" || !el.firstElementChild || hasDirectText(el));

      // Queue children (pushed in reverse for natural top-to-bottom paint order). A seen,
      // non-text container that already carries its background guard has no work left for
      // its subtree on ordinary passes: new nodes arrive via the mutation path, sheet
      // changes reset `seen`, and text carriers under it are reached through their own
      // enqueue on those events. Re-walking guarded card subtrees on every pass was the
      // audit's largest repeat cost on card-heavy pages.
      if (!seen || textish || !hasBgGuard(el)) {
        const kids = el.children;
        for (let i = kids.length - 1; i >= 0; i--) {
          auditQueue.push(kids[i]);
        }
      }
      // A container is normally audited once. A stylesheet that lands AFTER that pass (CSS
      // modules, async chunks) can still paint it white; as long as it carries no background
      // guard, re-check the handful of large surfaces instead of trusting the one-shot mark.
      let recheckBg = false;
      if (seen && !textish) {
        if (hasBgGuard(el) || !rect) continue;
        if (rect.width * rect.height < 12000) continue;
        recheckBg = true;
      }
      if (rect && rect.width <= 0 && rect.height <= 0) {
        collapsedEls.add(el);
        continue;
      }

      let cs;
      try { cs = getComputedStyle(el); } catch { continue; }
      if (!cs || cs.display === "none" || cs.visibility === "hidden") {
        collapsedEls.add(el);
        continue;
      }

      // Only elements that were actually painted count as audited. Marking a hidden element
      // used to lock it out forever: `open` on an accordion or `display:block` on a tab panel
      // later revealed content that the one-shot background pass had never seen (white bands).
      if (!seen) {
        auditedEls.add(el);
        collapsedEls.delete(el);
      }
      checked++;
      const w = rect ? rect.width : (window.innerWidth || 1280);
      const h = rect ? rect.height : vh;

      // Painted pe:none layers are invisible to elementFromPoint; remember visible ones so
      // the light-patch sampler can test their boxes at each probe. Registration cannot
      // require a current paint: a class flip can paint a previously transparent layer light
      // with no stylesheet change (and no audit) to re-register it.
      if (cs.pointerEvents === "none" && !isRootContainer && rect && w * h >= 400) {
        registerPeNone(el, w * h);
      }

      // 1. Runtime CSS mask-image dark icons (Iconify / UnoCSS / Nuxt)
      const hasMask = (cs.webkitMaskImage && cs.webkitMaskImage !== "none") || (cs.maskImage && cs.maskImage !== "none");
      if (hasMask && firstSyncDone && remotePending === 0) {
        const mc = E.parseColor(cs.backgroundColor);
        if (mc && mc.a >= 0.3 && E.rgbToOklab(mc.r, mc.g, mc.b)[0] < 0.56) {
          const id = internGuard(cs.backgroundColor, "fg", "", "", "", false);
          if (id) writes.push(el, "data-v-fb", id);
        }
      }

      // SVG background icons AND CSS wordmark logos (`mask + background-image: url(logo.svg)`).
      // Icons are <=96px; logos stay up to 360px wide because they paint an SVG whose ink is dark.
      if (w >= 8 && h >= 8) {
        const bgiU = cs.backgroundImage;
        if (bgiU && bgiU !== "none" && !/gradient\(/i.test(bgiU)) {
          const bigPlate = isRootContainer || (rect && rect.width * rect.height > (window.innerWidth || 1280) * (window.innerHeight || 800) * 0.5);
          const iconSized = w <= 96 && h <= 96;
          // Raster (PNG/WebP/GIF) dark cutout icons painted as a background-image: only the
          // SVG branches below existed before, so black PNG carets/stars stayed invisible.
          maybeBgIcon(el, cs, w, h);
          const wordmark = h >= 8 && h <= 96 && w >= 24 && w <= 360 && w * h <= 360 * 96 &&
            (hasMask || w >= h * 1.6 || Boolean(el.closest && el.closest("header,nav,[class*=\"logo\" i],[id*=\"logo\" i]")));
          // Semi-transparent white decorative textures (bg-saydam-beyaz.png) read as a milky
          // gray band on a dark surface: drop the image once the sampled bitmap proves it is
          // a white veil. Opaque photos/patterns keep their texture (lum/cov test fails).
          if (!iconSized && !wordmark && rect && rect.width * rect.height > 60000 &&
            /repeat/.test(cs.backgroundRepeat || "")) {
            const texRaw = cssUrlOf(bgiU);
            if (texRaw && /\.(?:png|webp|gif)(?:$|[?#])/i.test(texRaw)) {
              const texUrl = E.resolveUrl(texRaw, location.href);
              const texSt = bgTexStats.get(texUrl);
              if (texSt && texSt !== "pending" && texSt.cov > 0 && texSt.cov <= 0.92 && texSt.lum >= 0.72) {
                const tid = internGuard("", "bg", "", "", "", false, "", "", 15, "none");
                if (tid) writes.push(el, "data-v-fb", tid);
              } else if (!texSt && /^https?:\/\//i.test(texUrl) && bgTexStats.size < 60) {
                bgTexStats.set(texUrl, "pending");
                try {
                  chrome.runtime.sendMessage({ type: "IMAGE_STATS", url: texUrl }, (res) => {
                    if (chrome.runtime.lastError || !res || !res.ok) { bgTexStats.set(texUrl, null); return; }
                    bgTexStats.set(texUrl, { cov: res.cov, lum: res.lum });
                    if (engineActive && res.cov > 0 && res.cov <= 0.92 && res.lum >= 0.72) {
                      auditedEls = new WeakSet();
                      invalidateAudit(0);
                      scheduleViewportAudit(60, document.body, false);
                    }
                  });
                } catch { bgTexStats.set(texUrl, null); }
              }
            }
          }
          if (/data:image\/svg\+xml/i.test(bgiU)) {
            if (iconSized || wordmark || bigPlate) {
              const nextSvg = E.rewriteInlineSvgDataUri(bgiU, tokens, bigPlate, !bigPlate);
              if (nextSvg) {
                const iid = internGuard("", "bg", "", "", "", false, "", "", 15, nextSvg);
                if (iid) writes.push(el, "data-v-fb", iid);
              }
            }
          } else if (iconSized || wordmark) {
            const u = cssUrlOf(bgiU);
            if (u && /\.svg(?:$|[?#])/i.test(u)) {
              const abs = E.resolveUrl(u, location.href);
              if (/^https?:\/\//i.test(abs)) {
                const iid = internIconGuard(abs);
                if (iid) writes.push(el, "data-v-fbi", iid);
              }
            } else if (wordmark && u && /\.(?:png|webp|jpe?g|avif)(?:$|[?#])/i.test(u) &&
              el.children.length === 0 &&
              Boolean(el.closest && el.closest('[class*="logo" i],[id*="logo" i],[class*="brand" i],[id*="brand" i]'))) {
              // CSS-background raster wordmark on a white plate (Tureng-style `h1` logo sprites).
              // Restricted to wordmark geometry + a real logo container: emoji sprites and
              // avatars live at icon sizes and must never be tone-flipped.
              if (el.getAttribute("data-v-fbl") !== "1") {
                let anc = el.parentElement, plate = null;
                for (let ai = 0; ai < 6 && anc; ai++) {
                  let acs;
                  try { acs = getComputedStyle(anc); } catch { break; }
                  const ac = E.parseColor(acs.backgroundColor);
                  if (ac && ac.a >= 0.5) { plate = ac; break; }
                  anc = anc.parentElement;
                }
                if (plate) {
                  const pl = 0.2126 * plate.r + 0.7152 * plate.g + 0.0722 * plate.b;
                  const k = Math.min(0.92, Math.max(0.72, 1 - pl / 255));
                  writes.push(el, "__style:--vsp-inv", k.toFixed(3));
                }
                writes.push(el, "data-v-fbl", "1");
              }
            }
          }
        }
      }

      let fbBg = "", fbBgImg = "", fbFg = "", fbBd = "", fbBdMask = 0, fbShadow = "";
      let textFillInk = "";
      const bgStr = cs.backgroundColor;
      const bgImg = cs.backgroundImage;
      // Background colour is re-read on every pass for text carriers too. A late stylesheet
      // that paints a filter row / list item white used to be invisible to us: the row was
      // already "seen", so only the ink was re-checked, which kept the label light -> the
      // exact light-on-white strip from the sahibinden filter panel. Borders, shadows and
      // pseudo plates stay layout-pass-only work (they never change on a re-check).
      const recentMut = performance.now() - lastMutAt < 1500;
      const bgRecheck = !seen || recheckBg || (textish && !bgGuardedEls.has(el) && recentMut);
      const bgFrozen = remotePending > 0 || !firstSyncDone;
      if (bgRecheck && !hasMask) {
      if (bgStr && bgStr !== "rgba(0, 0, 0, 0)" && bgStr !== "transparent") {
        const bc = E.parseColor(bgStr);
        if (bc && bc.a >= 0.16) {
          const [bL, ba, bb] = E.rgbToOklab(bc.r, bc.g, bc.b);
          const bC = Math.hypot(ba, bb);
          if (bL >= 0.62 && !(bL < 0.72 && bC >= 0.115)) {
            if (!bgFrozen && !bgTransitioning(el) && (!rect || !isSwitchKnobOrColorSwatch(el, rect, cs, bc))) {
              fbBg = bgStr;
            }
          }
        }
      }

      // Catch glaring white / bright-gray borders (`#737373`, `#d4d4d4`, lifted `currentColor`, `<hr>`, `divide-y`) on ALL visible elements!
      if ((!seen || recheckBg) && !isRootContainer) {
        const maxBdL = tokens.borderL + 0.12;
        const sidePairs = [
          [cs.borderTopWidth, cs.borderTopStyle, cs.borderTopColor],
          [cs.borderBottomWidth, cs.borderBottomStyle, cs.borderBottomColor],
          [cs.borderLeftWidth, cs.borderLeftStyle, cs.borderLeftColor],
          [cs.borderRightWidth, cs.borderRightStyle, cs.borderRightColor]
        ];
        let visibleMask = 0;
        // The guard rule is !important and overrides the page, so on a re-audit the computed
        // border colour is OUR output. Re-reading a rescued caret (`#989ca0`) as a "bright
        // border" downgraded it to a dark border (invisible again). Ignore sides we guarded.
        const ownG = guardById.get(el.getAttribute("data-v-fb") || "");
        const ownBdMask = ownG && ownG.bd ? (ownG.bdMask || 0) : 0;
        for (let si = 0; si < 4; si++) {
          const [bw, bs, bcStr] = sidePairs[si];
          if (bs === "none" || bs === "hidden" || parseFloat(bw) < 0.5) continue;
          const bit = 1 << si;
          if (ownBdMask & bit) continue;
          visibleMask |= bit;
          const bdc = E.parseColor(bcStr);
          if (!bdc || bdc.a < 0.22) continue;
          const [bdL, bda, bdb] = E.rgbToOklab(bdc.r, bdc.g, bdc.b);
          if (Math.hypot(bda, bdb) < 0.045 && bdL > maxBdL) {
            if (!fbBd) fbBd = bcStr;
            fbBdMask |= bit;
          }
        }
        if (fbBdMask && fbBdMask === visibleMask) fbBdMask = 15;
        // Dark CSS-triangle caret (`border:4px solid transparent;border-top-color:#000`) used by
        // native <select>/menu arrows. The rescue above only handles LIGHT borders, so a pure
        // black triangle stayed black on our #19191a surface (1.20:1 -> invisible). Accept only
        // real triangles: exactly one opaque dark side (>=2px) and the other three fully
        // transparent, on a transparent icon-sized box. Cards, photos and 1px rules never match.
        if (!fbBd && !fbBg && w <= 28 && h <= 28) {
          let darkSide = -1, darkCount = 0, clearCount = 0;
          for (let si = 0; si < 4; si++) {
            if (ownBdMask & (1 << si)) continue; // our own rescued caret: not a fresh dark triangle
            const [bw, bs, bcStr] = sidePairs[si];
            const px = parseFloat(bw) || 0;
            const bdc = E.parseColor(bcStr);
            if (bs === "none" || bs === "hidden" || px < 0.5 || !bdc || bdc.a < 0.12) { clearCount++; continue; }
            const [bdL2] = E.rgbToOklab(bdc.r, bdc.g, bdc.b);
            if (bdL2 < 0.42 && px >= 2) { darkCount++; darkSide = si; }
          }
          if (darkCount === 1 && clearCount === 3) {
            fbBd = "!" + tokens.fgMutedHex;
            fbBdMask = 1 << darkSide;
          }
        }
        // Catch Tailwind `ring-1` (`box-shadow: 0px 0px 0px 1px rgb(...)`) & white `inset` fills
        const sh = cs.boxShadow;
        if (sh && sh !== "none" && (sh.includes("0px 0px 0px ") || sh.includes("inset"))) {
          const nextSh = E.transformShadow(sh, globalVars, null, tokens);
          if (nextSh && nextSh !== sh) fbShadow = sh;
        }
      }

      if (bgImg && bgImg !== "none" && !bgImg.includes("url(") && bgImg.includes("gradient(")) {
        if (E.transformGradient(bgImg, "bg", globalVars, null, tokens, location.href)) {
          fbBgImg = bgImg;
        }
      }

      // 2. ::before / ::after white card overlays, 16x16 custom checkboxes & dark icon-font glyphs
      if ((!seen || recheckBg) && !isRootContainer && w >= 10 && h >= 10) {
        for (const [pseudo, attr] of [["::before", "data-v-fbb"], ["::after", "data-v-fba"]]) {
          const ps = getComputedStyle(el, pseudo);
          if (!ps || !ps.content || ps.content === "none" || ps.content === "normal") continue;
          let pBg = "", pFg = "", pBd = "", pImg = "", pBdMask = 15;
          const pc = E.parseColor(ps.backgroundColor);
          if (pc && pc.a >= 0.2 && E.rgbToOklab(pc.r, pc.g, pc.b)[0] >= 0.64) {
            const pw = parseFloat(ps.width) || w;
            const ph = parseFloat(ps.height) || h;
            const rad = parseFloat(ps.borderTopLeftRadius) || 0;
            const isPseudoKnob = pw <= 28 && ph <= 28 && (rad >= ph * 0.36 || (ps.borderRadius && ps.borderRadius.includes("50%"))) && w >= pw * 1.32 && w <= 68;
            if (!isPseudoKnob) {
              pBg = ps.backgroundColor;
              if (pw <= 44 && ph <= 44 && parseFloat(ps.borderTopWidth) >= 0.5) {
                const pbc = E.parseColor(ps.borderTopColor);
                if (pbc && pbc.a >= 0.2 && E.rgbToOklab(pbc.r, pbc.g, pbc.b)[0] >= 0.62) pBd = ps.borderTopColor;
              }
            }
          }
          if (ps.content !== '""' && ps.content !== "''") {
            const pfc = E.parseColor(ps.color);
            if (pfc && pfc.a >= 0.25 && E.rgbToOklab(pfc.r, pfc.g, pfc.b)[0] < 0.55) {
              pFg = ps.color;
            }
          }
          // Dark CSS-triangle caret painted by ::before/::after (same 1.20:1 blind spot as the
          // real-element case). Only a genuine triangle: one opaque dark side, three transparent.
          if (!pBg && !pFg) {
            const psides = [
              [ps.borderTopWidth, ps.borderTopStyle, ps.borderTopColor],
              [ps.borderBottomWidth, ps.borderBottomStyle, ps.borderBottomColor],
              [ps.borderLeftWidth, ps.borderLeftStyle, ps.borderLeftColor],
              [ps.borderRightWidth, ps.borderRightStyle, ps.borderRightColor]
            ];
            let pDark = -1, pDarkN = 0, pClearN = 0;
            for (let si = 0; si < 4; si++) {
              const [bw, bs, bcStr] = psides[si];
              const px = parseFloat(bw) || 0;
              const bdc = E.parseColor(bcStr);
              if (bs === "none" || bs === "hidden" || px < 0.5 || !bdc || bdc.a < 0.12) { pClearN++; continue; }
              const [pl] = E.rgbToOklab(bdc.r, bdc.g, bdc.b);
              if (pl < 0.42 && px >= 2) { pDarkN++; pDark = si; }
            }
            if (pDarkN === 1 && pClearN === 3) {
              pBd = "!" + tokens.fgMutedHex;
              pBdMask = 1 << pDark;
            }
          }
          // Dark inline-SVG data-URI icon painted by the pseudo element (very common in CSS-in-JS headers)
          const pbi = ps.backgroundImage;
          if (pbi && pbi !== "none" && /data:image\/svg\+xml/i.test(pbi)) {
            const pw2 = parseFloat(ps.width), ph2 = parseFloat(ps.height);
            const nextPbi = E.rewriteInlineSvgDataUri(pbi, tokens, !(pw2 <= 64 && ph2 <= 64), pw2 <= 64 && ph2 <= 64);
            if (nextPbi) pImg = nextPbi;
          } else if (pbi && pbi !== "none" && /url\(/i.test(pbi) && !/gradient\(/i.test(pbi)) {
            // Pseudo-element raster icon (Gmail star/spinner `::before` sprites): same dark cutout rescue.
            const pw2 = parseFloat(ps.width), ph2 = parseFloat(ps.height);
            if (pw2 >= 8 && pw2 <= 64 && ph2 >= 8 && ph2 <= 64) {
              const pu = cssUrlOf(pbi);
              const abs0 = pu ? E.resolveUrl(pu, location.href) : "";
              if (pu && /^https?:\/\//i.test(abs0) && !/\.(?:svg|jpe?g|avif)(?:$|[?#])/i.test(pu)) {
                enqueueBgIcon(el, pseudo, pu);
              }
            }
          }
          if (pBg || pFg || pBd || pImg) {
            const pid = internGuard(pBg, "bg", "", pFg, pBd, true, "", "", pBdMask, pImg);
            if (pid) writes.push(el, attr, pid);
          }
        }
      }
      } // end layout-only audit (first visit)

      // 3. Direct text & icon-carrier contrast invariant (handles dark-on-dark, white-on-white, AND light-on-bright-orange/yellow brand bars!)
      const isIconCarrier = tag === "I" || (el.childElementCount === 0 && w <= 42 && h <= 42);
      // After the page has gone quiet (no mutation for 1.5 s) already-audited elements skip
      // the text pass: re-running it on every scroll pass was pure idle CPU.
      // A gradient-clipped container whose text lives in a child span never passes
      // hasDirectText, and the span's own guard cannot flatten the parent's clipped
      // gradient (measured ~1.1:1): let the container itself in, but only when it is
      // really a text-clip carrier (clip:text + gradient paint + non-empty text) —
      // the gradInk branch below still requires a dark gradient stop before it acts.
      const isGradClipCarrier = !isIconCarrier &&
        (cs.webkitBackgroundClip === "text" || cs.backgroundClip === "text") &&
        /gradient\(/i.test(bgImg || "") && (el.textContent || "").trim().length > 0;
      if ((!seen || recheckBg || recentMut) && (hasDirectText(el) || FORM_TAGS.has(tag) || isIconCarrier || isGradClipCarrier)) {
        const rawFgCol = (cs.webkitTextFillColor && cs.webkitTextFillColor !== cs.color) ? cs.webkitTextFillColor : cs.color;
        // The page actually paints with `-webkit-text-fill-color` (chat widgets, design systems).
        // If its stylesheet is unreachable (opaque/unfetched), the guard's `color` cannot win:
        // this flag forces the per-element inline escalation that owns both properties.
        if (rawFgCol && rawFgCol !== cs.color) textFillInk = rawFgCol;
        const fc = E.parseColor(rawFgCol);
        // A gradient-clipped heading has color/fill rgba(0,0,0,0): the a>=0.12 gate below would
        // skip it forever. Enter the branch with a dark sentinel so the gradient-ink fix runs.
        const fcEff = (fc && fc.a >= 0.12) ? fc : { r: 20, g: 21, b: 23, a: 1 };
        if (fcEff) { const fc = fcEff;
          const fL = E.rgbToOklab(fc.r, fc.g, fc.b)[0];
          // Find nearest effective opaque backdrop (self if already opaque and not being darkened, else walk up to 5 ancestors)
          let effAnc = null, effBgStr = "", effL = 0.22, effC = 0;
          if (!fbBg && bgStr && bgStr !== "rgba(0, 0, 0, 0)" && bgStr !== "transparent") {
            const sc = E.parseColor(bgStr);
            if (sc && sc.a >= 0.45) {
              const [sl, sa, sb] = E.rgbToOklab(sc.r, sc.g, sc.b);
              effAnc = el; effBgStr = bgStr; effL = sl; effC = Math.hypot(sa, sb);
            }
          }
          // First CSS raster backdrop met on the way up (own bg-image, else an ancestor's):
          // the opaque walk below cannot see it, so light ink survived over a white card
          // painted with background-image (measured 1.8:1). Only recorded while no opaque
          // layer closer to the text has decided the backdrop yet.
          let bgImgNode = null;
          if (!effAnc && bgImg && bgImg !== "none" && bgImg.includes("url(")) bgImgNode = el;
          if (!effAnc) {
            let anc = el.parentElement;
            for (let hop = 0; hop < 12 && anc && anc.nodeType === 1; hop++) {
              const acs = getComputedStyle(anc);
              if (!bgImgNode) {
                const abi = acs.backgroundImage;
                if (abi && abi !== "none" && abi.includes("url(")) {
                  const abc = E.parseColor(acs.backgroundColor);
                  if (!abc || abc.a < 0.45) bgImgNode = anc;
                }
              }
              const ab = acs.backgroundColor;
              const ac = E.parseColor(ab);
              if (ac && ac.a >= 0.45) {
                const [al, aa, ab2] = E.rgbToOklab(ac.r, ac.g, ac.b);
                effAnc = anc; effBgStr = ab; effL = al; effC = Math.hypot(aa, ab2);
                break;
              }
              // parentElement stops at a shadow root: cross to the host so a card painted
              // outside the shadow tree is still found instead of assuming a dark backdrop.
              let next = anc.parentElement;
              if (!next) {
                const rn = anc.getRootNode && anc.getRootNode();
                next = rn && rn.host ? rn.host : null;
              }
              anc = next;
            }
          }
          const onBrightBrand = effC >= 0.08 && effL >= 0.59;
          // Dark ink (#141517) is the cheapest rescue on a saturated bright surface: it stays
          // legible on Instagram/Facebook blue (5.8:1) and Twitter cyan, where white label text
          // is only 2.3-3.1:1. Only switch when the measured ratio actually passes; otherwise
          // fall through to the white/tinted-lift branches below.
          const bgParsed = effBgStr ? E.parseColor(effBgStr) : null;
          const darkInkOk = Boolean(bgParsed && bgParsed.a >= 0.85 &&
            contrastRatio(20, 21, 23, bgParsed.r, bgParsed.g, bgParsed.b) >= 4.6);
          const ownGuard = guardById.get(el.getAttribute("data-v-fb") || "");
          const ownHasFg = Boolean(ownGuard && ownGuard.fg);
          // Photo/canvas sibling backdrop: sample the actual pixels behind this text.
          // The solid-backdrop walk above cannot see a sibling <img>/<canvas>, so light
          // ink survived over a light photo (1.01-1.15:1). dimImages/protectCanvas
          // defaults stay untouched; this only re-picks the ink when the sampled pixels
          // prove the current one clashes. Scrims between text and media block sampling
          // inside findMediaBehind, so scrimmed cases keep their existing behaviour.
          let mediaHandled = false;
          if (rect && !fbBg && !isIconCarrier && (hasDirectText(el) || FORM_TAGS.has(tag))) {
            const mediaEl = findMediaBehind(el, rect);
            if (mediaEl) {
              const underRgb = bgParsed || { r: tokens.baseR, g: tokens.baseG, b: tokens.baseB, a: 1 };
              const mpx = sampleMediaPixels(mediaEl, rect, underRgb);
              if (mpx && mpx.length >= 16) {
                mediaHandled = true;
                const mThr = (parseFloat(cs.fontSize) || 16) >= 24 || ((parseFloat(cs.fontSize) || 16) >= 18.66 && (parseInt(cs.fontWeight) || 400) >= 700) ? 3.0 : 4.5;
                const curSt = inkStatsOnPixels(mpx, fc, mThr);
                const darkSt = inkStatsOnPixels(mpx, { r: 20, g: 21, b: 23, a: 1 }, mThr);
                const whiteSt = inkStatsOnPixels(mpx, { r: 255, g: 255, b: 255, a: 1 }, mThr);
                const whiteWins = whiteSt.frac > darkSt.frac || (whiteSt.frac === darkSt.frac && whiteSt.mean > darkSt.mean);
                const bestSt = whiteWins ? whiteSt : darkSt;
                if (bestSt.frac > curSt.frac) {
                  fbFg = whiteWins ? "!#ffffff" : "!#141517";
                } else if (ownHasFg && (fbBg || fbBgImg)) {
                  fbFg = verbatimInk(fc);
                }
              }
            }
          }
          // CSS background-raster backdrop (ancestor painted with background-image): same
          // blind spot as the sibling-media case - the solid walk skips image layers, so
          // lifted ink survived over a white raster card (measured 1.8:1). Sample the
          // raster tone over the solid beneath it; re-pick ink only on a proven clash.
          let bgImgHandled = false;
          if (rect && !mediaHandled && !fbBg && !isIconCarrier && bgImgNode && (hasDirectText(el) || FORM_TAGS.has(tag))) {
            const underRgb = bgParsed || { r: tokens.baseR, g: tokens.baseG, b: tokens.baseB, a: 1 };
            const bpx = sampleCssBgPixels(bgImgNode, underRgb);
            if (bpx && bpx.length >= 16) {
              bgImgHandled = true;
              const bThr = (parseFloat(cs.fontSize) || 16) >= 24 || ((parseFloat(cs.fontSize) || 16) >= 18.66 && (parseInt(cs.fontWeight) || 400) >= 700) ? 3.0 : 4.5;
              const bCur = inkStatsOnPixels(bpx, fc, bThr);
              const bDark = inkStatsOnPixels(bpx, { r: 20, g: 21, b: 23, a: 1 }, bThr);
              const bWhite = inkStatsOnPixels(bpx, { r: 255, g: 255, b: 255, a: 1 }, bThr);
              const bWhiteWins = bWhite.frac > bDark.frac || (bWhite.frac === bDark.frac && bWhite.mean > bDark.mean);
              const bBest = bWhiteWins ? bWhite : bDark;
              if (bBest.frac > bCur.frac) fbFg = bWhiteWins ? "!#ffffff" : "!#141517";
            }
          }
          // Gradient-clipped headings paint the `background` gradient through the glyphs with a
          // transparent fill: `color`/`-webkit-text-fill-color` transforms never reach the ink,
          // so a dark gradient stays invisible on the dark surface (~1:1) while sibling
          // paragraphs (normal ink) read fine. The gradient itself is the ink: force pure
          // white + opaque fill so the glyphs paint solid. Only `text` clip counts — a
          // `padding-box` clip on a card must never be flattened.
          let gradInk = false;
          if (!fbBg && !isIconCarrier && (cs.webkitBackgroundClip === "text" || cs.backgroundClip === "text") &&
            /gradient\(/i.test(bgImg || "") && (hasDirectText(el) || (el.textContent || "").trim().length > 0)) {
            const stops = (bgImg.match(/rgba?\([^)]+\)|#[0-9a-f]{3,8}\b/gi) || []).map((s) => E.parseColor(s)).filter(Boolean);
            const darkStops = stops.filter((s) => s.a >= 0.3 && E.rgbToOklab(s.r, s.g, s.b)[0] < 0.55);
            if (darkStops.length) gradInk = true;
          }
          if (gradInk) {
            // The glyphs ARE the gradient: flatten to solid white ink with opaque fill.
            fbFg = "!#ffffff";
            if (!fbBgImg) fbBgImg = bgImg;
          }
          if (!bgImgHandled && !mediaHandled && fL < 0.55) {
            // Keep crisp dark text if sitting on a preserved bright orange/yellow/lime brand bar!
            const onPhoto = bgImg && bgImg !== "none" && bgImg.includes("url(") && !fbBg && (bgStr === "rgba(0, 0, 0, 0)" || bgStr === "transparent") && !isIconCarrier;
            if (!onPhoto && !onBrightBrand && !gradInk) fbFg = rawFgCol;
          } else if (!bgImgHandled && !mediaHandled && fL >= 0.66 && !fbBg && !isIconCarrier) {
            if (onBrightBrand) {
              // Washed-out white/gray text on bright orange/yellow/cyan bar (e.g. Hacker News #ff6600, Bootstrap warning) -> crisp dark ink!
              if ((fL - effL) < 0.26 || darkInkOk) fbFg = "!#141517";
            } else if (effAnc && effAnc !== el && effC < 0.055 && effL >= 0.64) {
              const ancRole = (effAnc === document.body || effAnc.id === "app" || effAnc.id === "__next" || effAnc.id === "__nuxt" || effAnc.id === "root") ? "bg-canvas" : "bg";
              if (!bgFrozen && !bgTransitioning(effAnc)) {
                const aid = mergedBgGuardId(effAnc, effBgStr, ancRole);
                if (aid) writes.push(effAnc, "data-v-fb", aid);
              }
            } else if (effAnc && effAnc !== el && effC >= 0.08 && effL < 0.58 && (fL - effL) < 0.34) {
              // Tinted light ink on a saturated mid-dark brand surface (salmon "IDIOM" label on a red card:
              // 2.6:1) -> pure white. Already-white labels have fL-effL ~0.48 and are left untouched.
              fbFg = "!#ffffff";
            } else if (h <= 64 && bgParsed && bgParsed.a >= 0.85 && effC >= 0.08 &&
              contrastRatio(fc.r, fc.g, fc.b, bgParsed.r, bgParsed.g, bgParsed.b) < 4.4) {
              // Small pill/badge on a saturated surface (n11 pink campaign label: white 3.54:1):
              // pick whichever ink actually measures AA instead of trusting a light/dark guess.
              if (darkInkOk) fbFg = "!#141517";
              else if (contrastRatio(255, 255, 255, bgParsed.r, bgParsed.g, bgParsed.b) >= 4.5) fbFg = "!#ffffff";
            } else if (effAnc && bgParsed && bgParsed.a >= 0.85 &&
              contrastRatio(fc.r, fc.g, fc.b, bgParsed.r, bgParsed.g, bgParsed.b) <
                ((parseFloat(cs.fontSize) || 16) >= 24 || ((parseFloat(cs.fontSize) || 16) >= 18.66 && (parseInt(cs.fontWeight) || 400) >= 700) ? 3.0 : 4.5)) {
              // Measured clash the L/C heuristics above miss (tinted card in the chroma gap,
              // mid-tone backdrop, or the text element's OWN light plate): darken the matching
              // backdrop instead of leaving lifted ink on it. Own plate -> fbBg guard below.
              if (effAnc === el) {
                if (!bgFrozen && !bgTransitioning(el)) fbBg = effBgStr;
              } else if (!bgFrozen && !bgTransitioning(effAnc)) {
                const ancRole2 = (effAnc === document.body || effAnc.id === "app" || effAnc.id === "__next" || effAnc.id === "__nuxt" || effAnc.id === "root") ? "bg-canvas" : "bg";
                const aid2 = mergedBgGuardId(effAnc, effBgStr, ancRole2);
                if (aid2) writes.push(effAnc, "data-v-fb", aid2);
              }
            }
          }
          if (gradInk) { fbFg = "!#ffffff"; if (!fbBgImg) fbBgImg = bgImg; }
          // Alpha-gradient recovery, decided on composited stops: a translucent veil
          // stop over a bright brand bar reads near-white, so the solid ancestor colour
          // alone picks the wrong ink; and once a dark-ink guard is in place the next
          // pass read THAT as the page ink and overwrote it with a bgImg-only guard
          // (dark<->light oscillation). Evaluate every stop composited over the solid
          // beneath the gradient instead: transparent stops become that solid, never
          // skipped. Current ink passing every stop is kept (and preserved verbatim
          // through a same-pass bg guard rewrite); otherwise the ink passing the most
          // stops wins, then mean ratio, then dark deterministically.
          if (!fbBg && !mediaHandled && !bgImgHandled) {
            let gradStops = null, gradNodeBg = null, belowSolid = null;
            for (let gn = el, hop = 0; hop < 12 && gn && gn.nodeType === 1; hop++, gn = gn.parentElement) {
              const gcs = gn === el ? cs : getComputedStyle(gn);
              if (!gradStops) {
                const stp = parseGradientStops(gcs.backgroundImage);
                if (stp) { gradStops = stp; gradNodeBg = E.parseColor(gcs.backgroundColor); continue; }
                const sc0 = E.parseColor(gcs.backgroundColor);
                if (sc0 && sc0.a >= 0.98) break;
              } else {
                const sc0 = E.parseColor(gcs.backgroundColor);
                if (sc0 && sc0.a >= 0.45) { belowSolid = sc0; break; }
              }
            }
            if (gradStops) {
              const baseUnder = belowSolid || { r: tokens.baseR, g: tokens.baseG, b: tokens.baseB, a: 1 };
              const gUnder = gradNodeBg && gradNodeBg.a > 0.001 ? compOver(gradNodeBg, baseUnder) : baseUnder;
              const gbgs = gradStops.map((st) => compOver(st, gUnder));
              const gFs = parseFloat(cs.fontSize) || 16;
              const gThr = gFs >= 24 || (gFs >= 18.66 && (parseInt(cs.fontWeight) || 400) >= 700) ? 3.0 : 4.5;
              const gCur = inkStatsOnPixels(gbgs, fc, gThr);
              if (gCur.frac >= 0.999) {
                fbFg = "";
                if (ownHasFg && (fbBg || fbBgImg)) fbFg = verbatimInk(fc);
              } else {
                const gDark = inkStatsOnPixels(gbgs, { r: 20, g: 21, b: 23, a: 1 }, gThr);
                const gWhite = inkStatsOnPixels(gbgs, { r: 255, g: 255, b: 255, a: 1 }, gThr);
                fbFg = (gWhite.frac > gDark.frac || (gWhite.frac === gDark.frac && gWhite.mean > gDark.mean)) ? "!#ffffff" : "!#141517";
              }
            }
          }
        }
      }

      if (fbBg || fbBgImg || fbFg || fbBd || fbShadow) {
        // Preserve the components of the guard this element already carries: on a re-audit
        // the computed style shows OUR guard output (background already dark, ink already
        // lifted), so the branches above derive nothing for those components and the fresh
        // intern would silently drop them — the background guard vanished, the plate went
        // white again, and no later pass ever restored it. Merge, never replace.
        const ownG = guardById.get(el.getAttribute("data-v-fb") || "");
        const freshBg = fbBg;
        if (ownG) {
          if (!fbBg && ownG.bg) fbBg = ownG.bg;
          if (!fbBgImg && ownG.bgImg) fbBgImg = ownG.bgImg;
          if (!fbFg && ownG.fg) fbFg = ownG.fg;
          if (!fbBd && ownG.bd) { fbBd = ownG.bd; if (!fbBdMask) fbBdMask = ownG.bdMask || 15; }
          if (!fbShadow && ownG.shadow) fbShadow = ownG.shadow;
        }
        const rRole = (!freshBg && ownG && ownG.bg) ? (ownG.role || "bg") : (isRootContainer || el.id === "app" || el.id === "__next" || el.id === "__nuxt" || el.id === "root") ? "bg-canvas" : "bg";
        // Inline `style="... !important"` and `@layer { ... !important }` beat unlayered stylesheet `!important` -> escalate directly & restore cleanly on toggle-off.
        // Never escalate merely because the guard id is unchanged: inherited `-webkit-text-fill-color`
        // on a container overrides a child's own white `color` (red login pill: 2.88:1).
        const gid = internGuard(fbBg, rRole, fbBgImg, fbFg, fbBd, false, fbShadow, "", fbBdMask || 15);
        if (fbBg) bgGuardedEls.add(el);
        if (fbBg && el.style && el.style.getPropertyPriority("background-color") === "important") {
          const nb = E.transformColor(fbBg, rRole, tokens, false);
          if (nb) writes.push(el, "__inlBg", nb);
        }
        if (fbFg && (textFillInk || (el.style && (el.style.getPropertyPriority("color") === "important" ||
          el.style.getPropertyPriority("-webkit-text-fill-color") === "important")))) {
          const nf = fbFg.charCodeAt(0) === 33 ? fbFg.slice(1) : E.transformColor(fbFg, "fg", tokens, false);
          if (nf) writes.push(el, "__inlFg", nf);
        }
        if (gid) writes.push(el, "data-v-fb", gid);
      }
    }

    // ===== PHASE 2: WRITE ONLY (ONE SINGLE BATCHED STYLE UPDATE -> 0 FORCED RECALCS!) =====
    // Guard rules MUST be live before the attributes land: an element carrying `data-v-fb`
    // whose rule is still queued for the 80 ms flush paints its original white until then.
    if (guardDirty) flushGuardSheets();
    commitWriteTriples(writes);

    for (let i = 0; i < svgWrites.length; i++) {
      const sw = svgWrites[i];
      if (!sw.n.isConnected) continue;
      if (sw.type === "css") {
        if (!sw.n.hasAttribute("data-v-ocss")) sw.n.setAttribute("data-v-ocss", sw.orig);
        sw.n.textContent = sw.next;
      } else {
        if (!sw.n.hasAttribute(sw.okey)) sw.n.setAttribute(sw.okey, sw.orig);
        sw.n.setAttribute(sw.attr, sw.next);
      }
    }

    if (auditQueue.length > 0 && engineActive) {
      auditRaf = requestAnimationFrame(runAuditSlice);
    } else if (!curtainDropped && performance.now() - bootAt > 90) {
      // First complete pass over the visible tree is written and the guard sheet is live.
      // Lift the curtain once the sampled viewport has stayed free of large light plates
      // (hard cap: CURTAIN_MAX_MS).
      auditDrainCurtain();
    }
  }

  // ---------- Low-Priority Idle Queue for SVG & Cutout Raster Logos/Icons (Off-Thread SW!) ----------

  function effectiveParentBgL(start) {
    let cur = start;
    for (let h = 0; h < 6 && cur && cur.nodeType === 1; h++, cur = cur.parentElement) {
      const c = E.parseColor(getComputedStyle(cur).backgroundColor);
      if (c && c.a >= 0.45) return E.rgbToOklab(c.r, c.g, c.b)[0];
    }
    return 0.22;
  }

  function processSingleImg(img) {
    if (!engineActive || !img.isConnected) return;
    const origSrc = img.getAttribute("data-v-orig-src") || img.getAttribute("src") || "";
    if (!origSrc) return;
    if (img.getAttribute("data-v-img-key") === tokens.fgHex) return;

    // 1. Inline data:image/svg+xml <img>
    if (/^data:image\/svg\+xml/i.test(origSrc)) {
      const comma = origSrc.indexOf(",");
      if (comma === -1) return;
      try {
        const xml = origSrc.slice(0, comma).toLowerCase().includes(";base64")
          ? atob(origSrc.slice(comma + 1))
          : decodeURIComponent(origSrc.slice(comma + 1));
        const next = E.rewriteSvgXml(xml, tokens);
        img.setAttribute("data-v-img-key", tokens.fgHex);
        if (next) {
          if (!img.hasAttribute("data-v-orig-src")) img.setAttribute("data-v-orig-src", origSrc);
          img.setAttribute("data-v-img", "rewritten");
          img.setAttribute("src", next);
        }
      } catch { /* ignore */ }
      return;
    }

    // 2. External .svg <img> (rewritten off-thread in background.js!)
    if (/\.svg(?:$|[?#])/i.test(origSrc)) {
      const abs = E.resolveUrl(origSrc, location.href);
      if (!/^https?:\/\//i.test(abs)) return;
      const ck = `s|${abs}|${tokens.fgHex}`;
      if (imgResultCache.has(ck)) {
        applyImgRewrite(img, origSrc, imgResultCache.get(ck));
        return;
      }
      mediaActive++;
      try {
        chrome.runtime.sendMessage({ type: "REWRITE_SVG", url: abs, settings: effective }, (res) => {
          mediaActive--;
          const uri = (!chrome.runtime.lastError && res && res.ok) ? (res.dataUri || null) : null;
          if (imgResultCache.size > 120) imgResultCache.clear();
          imgResultCache.set(ck, uri);
          applyImgRewrite(img, origSrc, uri);
          if (mediaQueue.length && !mediaIdleId) mediaIdleId = rIC(pumpMediaQueue);
        });
      } catch { mediaActive--; }
      return;
    }

    // 3. Raster PNG/WebP transparent-cutout icon or compact horizontal wordmark ("trendyol plus", etc.)
    if (/\.(?:jpe?g)(?:$|[?#])/i.test(origSrc)) return; // JPEG has zero alpha channel -> instant skip!
    if (!img.complete || img.naturalWidth <= 0) {
      img.addEventListener("load", () => {
        if (engineActive && img.isConnected) {
          mediaQueuedEls.delete(img);
          enqueueMediaImg(img);
        }
      }, { once: true });
      return;
    }

    const r = img.getBoundingClientRect();
    const isIcon = r.width >= 10 && r.width <= 46 && r.height >= 10 && r.height <= 46;
    const isWordmark = r.height >= 10 && r.height <= 96 && r.width >= 20 && r.width <= 320 &&
      (r.width >= r.height * 1.65 || Boolean(img.closest && img.closest('header,nav,footer,[class*="logo" i],[id*="logo" i]')));
    if (!isIcon && !isWordmark) return;
    if (effectiveParentBgL(img.parentElement) >= 0.56) return;

    // White-plate tone flip is DESTRUCTIVE for imagery: only allow it on a genuinely
    // horizontal wordmark, or on a square logo that sits in an explicit logo container.
    // Channel avatars, emoji sprites and product icons are square -> never flipped.
    const inLogoBox = Boolean(img.closest && img.closest('[class*="logo" i],[id*="logo" i],[class*="brand" i],[id*="brand" i]')) ||
      /logo|brand|wordmark/i.test(img.getAttribute("alt") || "") || /logo|brand|wordmark/i.test(origSrc);
    const plateAllowed = r.width >= 40 && !/favicon|\/ico\/|sprite/i.test(origSrc) &&
      (r.width >= r.height * 1.5 || inLogoBox);

    // Same-origin or data: PNG fast path (zero IPC)
    if (origSrc.startsWith("data:") || (!img.hasAttribute("data-v-orig-src") && origSrc.startsWith(location.origin))) {
      try {
        const w = E.clamp(img.naturalWidth, 10, 320);
        const h = E.clamp(img.naturalHeight, 10, 96);
        if (!localCanvas) {
          localCanvas = document.createElement("canvas");
          localCtx = localCanvas.getContext("2d", { willReadFrequently: true });
        }
        localCanvas.width = w;
        localCanvas.height = h;
        localCtx.clearRect(0, 0, w, h);
        localCtx.drawImage(img, 0, 0, w, h);
        const idata = localCtx.getImageData(0, 0, w, h);
        const changed = E.rewriteCutoutRgbaPixels(idata.data, w, h, tokens);
        if (changed) {
          localCtx.putImageData(idata, 0, 0);
          applyImgRewrite(img, origSrc, localCanvas.toDataURL("image/png"));
        } else if (plateAllowed && E.isOpaqueWhitePlate(idata.data, w, h)) {
          applyImgRewrite(img, origSrc, "!inv");
        }
        return;
      } catch { /* fall through to off-thread SW */ }
    }

    // Cross-origin CDN image -> completely off-thread OffscreenCanvas in background.js (0 ms tab CPU!)
    const abs = E.resolveUrl(origSrc, location.href);
    if (!/^https?:\/\//i.test(abs)) return;
    const ck = `i|${abs}|${tokens.fgHex}`;
    if (imgResultCache.has(ck)) {
      applyImgRewrite(img, origSrc, imgResultCache.get(ck));
      return;
    }
    mediaActive++;
    try {
      chrome.runtime.sendMessage({ type: "REWRITE_IMG", url: abs, settings: effective }, (res) => {
        mediaActive--;
        const uri = (!chrome.runtime.lastError && res && res.ok) ? (res.dataUri === "!inv" ? (plateAllowed ? "!inv" : null) : (res.dataUri || null)) : null;
        if (imgResultCache.size > 120) imgResultCache.clear();
        imgResultCache.set(ck, uri);
        applyImgRewrite(img, origSrc, uri);
        if (mediaQueue.length && !mediaIdleId) mediaIdleId = rIC(pumpMediaQueue);
      });
    } catch { mediaActive--; }
  }

  // ---------- Dark Background-Icon Rescue (raster/SVG icon painted via background-image) ----------
  // The IMG pipeline only ever looked at `src`, so an icon that paints its glyph through
  // `background:url(...)` (Gmail's `img.ajz` caret = cleardot.gif src + black PNG background,
  // star/spinner `::before` sprites) was never fetched, analysed or recoloured.
  function maybeBgIcon(el, cs, w, h) {
    if (!engineActive || !el || !cs) return;
    if (w < 8 || h < 8 || w > 96 || h > 96) return;
    const bgi = cs.backgroundImage;
    if (!bgi || bgi === "none" || /gradient\(/i.test(bgi)) return;
    const u = cssUrlOf(bgi);
    if (!u) return;
    // data: SVG backgrounds are rewritten synchronously by the audit/SVG guard path.
    if (/^data:image\/svg\+xml/i.test(u)) return;
    // Non-IMG SVG URLs already have the dedicated stylesheet icon guard.
    if (el.tagName !== "IMG" && /\.svg(?:$|[?#])/i.test(u)) return;
    // JPEG/AVIF carry no alpha -> can never be a monochrome cutout icon.
    if (/\.(?:jpe?g|avif)(?:$|[?#])/i.test(u)) return;
    if (el.getAttribute("data-v-obgi-key") === tokens.fgHex) return;
    enqueueBgIcon(el, "", u);
  }

  function enqueueBgIcon(el, pseudo, url) {
    if (!engineActive || !el || !url) return;
    let set = bgIconQueued.get(el);
    if (!set) { set = new Set(); bgIconQueued.set(el, set); }
    const key = `${pseudo || ""}|${url}`;
    if (set.has(key)) return;
    set.add(key);
    bgIconQueue.push({ el, pseudo: pseudo || "", url });
    if (!bgIconIdleId) bgIconIdleId = rIC(pumpBgIconQueue);
  }

  function pumpBgIconQueue(deadline) {
    bgIconIdleId = 0;
    if (!engineActive) { bgIconQueue.length = 0; return; }
    while (bgIconQueue.length > 0 && bgIconActive < 3 && (!deadline || deadline.timeRemaining() > 2)) {
      processBgIcon(bgIconQueue.shift());
    }
    if (bgIconQueue.length > 0 && bgIconActive < 3) {
      bgIconIdleId = rIC(pumpBgIconQueue);
    }
  }

  function applyBgIcon(job, uri) {
    if (!uri || !engineActive || !job.el.isConnected) return;
    const el = job.el;
    const val = `url("${uri}")`;
    if (job.pseudo) {
      const attr = job.pseudo === "::before" ? "data-v-fbb" : "data-v-fba";
      const pid = internGuard("", "bg", "", "", "", true, "", "", 15, val);
      if (!pid) return;
      const w = [];
      w.push(el, attr, pid);
      flushGuardSheets();
      commitWriteTriples(w);
      return;
    }
    // A framework re-render can overwrite the inline style; only re-apply when our data URI is gone.
    const cur = el.style.getPropertyValue("background-image");
    if (cur.includes(uri.slice(0, 64))) return;
    const w = [];
    w.push(el, "__inlBgi", val);
    w.push(el, "data-v-obgi-key", tokens.fgHex);
    commitWriteTriples(w);
  }

  function processBgIcon(job) {
    if (!engineActive || !job.el.isConnected) return;
    const ck = `${job.pseudo}|${job.url}|${tokens.fgHex}`;
    if (bgIconCache.has(ck)) { applyBgIcon(job, bgIconCache.get(ck)); return; }
    const abs = E.resolveUrl(job.url, location.href);
    if (!/^(?:https?:|data:image\/)/i.test(abs)) { bgIconCache.set(ck, null); return; }
    bgIconActive++;
    try {
      chrome.runtime.sendMessage({ type: "REWRITE_IMG", url: abs, settings: effective, mode: "bgIcon" }, (res) => {
        bgIconActive--;
        const uri = (!chrome.runtime.lastError && res && res.ok && typeof res.dataUri === "string" && res.dataUri.startsWith("data:")) ? res.dataUri : null;
        if (bgIconCache.size > 160) bgIconCache.clear();
        bgIconCache.set(ck, uri);
        applyBgIcon(job, uri);
        if (bgIconQueue.length && !bgIconIdleId) bgIconIdleId = rIC(pumpBgIconQueue);
      });
    } catch { bgIconActive--; }
  }

  function applyImgRewrite(img, origSrc, dataUri) {
    if (!engineActive || !img.isConnected) return;
    img.setAttribute("data-v-img-key", tokens.fgHex);
    if (dataUri === "!inv") {
      if (!img.hasAttribute("data-v-orig-src")) img.setAttribute("data-v-orig-src", origSrc);
      if (img.getAttribute("data-v-img") !== "inv") img.setAttribute("data-v-img", "inv");
      return;
    }
    if (!dataUri) return;
    if (!img.hasAttribute("data-v-orig-src")) img.setAttribute("data-v-orig-src", origSrc);
    img.setAttribute("data-v-img", "rewritten");
    if (img.getAttribute("src") !== dataUri) img.setAttribute("src", dataUri);
  }

  function pumpMediaQueue(deadline) {
    mediaIdleId = 0;
    if (!engineActive) { mediaQueue.length = 0; return; }
    while (mediaQueue.length > 0 && mediaActive < 3 && (!deadline || deadline.timeRemaining() > 2)) {
      processSingleImg(mediaQueue.shift());
    }
    if (mediaQueue.length > 0 && mediaActive < 3) {
      mediaIdleId = rIC(pumpMediaQueue);
    }
  }

  // ---------- Clean MutationObserver (Zero Scroll-Var Rebuild Storms!) ----------

  function isSheetNode(n) {
    if (!n || n.nodeType !== 1) return false;
    if (n.id === EARLY_BASE_ID) return false;
    if (n.hasAttribute && n.hasAttribute("data-vsp-fb")) return false;
    if (n.tagName === "STYLE") return true;
    return n.tagName === "LINK" && (n.getAttribute("rel") || "").toLowerCase().includes("stylesheet");
  }

  // A <link rel=stylesheet> that was already in the parsed HTML and only finishes loading
  // after DOMContentLoaded (slow cross-origin CSS) fires no mutation the observer can see.
  // Listening on its load event is the difference between re-compiling at ~150 ms and waiting
  // for the 3.2 s timer. The same handler serves links added dynamically later.
  function watchLinkLoad(link) {
    if (!link || link.__vspLoadWatched) return;
    link.__vspLoadWatched = 1;
    link.addEventListener("load", () => {
      if (!engineActive) return;
      // The sheet's text just changed behind our back (was empty when it was first read as a
      // local sheet): drop the one-shot marks and make the pass happen now instead of skipping
      // it on the cached state. Audits only run after an actual stylesheet pass.
      auditedEls = new WeakSet();
      scheduleSheetSync(30);
      // The sync pass re-schedules its own audit 25 ms after applying; this covers the case
      // where the pass is skipped as unchanged (page sheet re-laid out without new rules).
      if (document.body) scheduleViewportAudit(60, document.body, false);
      kickLightWatch();
    }, { once: true });
  }

  function startObserver() {
    if (mutObserver || !document.documentElement) return;
    const links = document.querySelectorAll('link[rel~="stylesheet" i]');
    for (let i = 0; i < links.length; i++) watchLinkLoad(links[i]);
    const flushMut = () => {
      mutFlushTimer = 0;
      if (!engineActive) { pendingInlineEls.clear(); pendingSubtrees.clear(); return; }
      if (pendingInlineEls.size > 0) {
        const w = [];
        for (const el of pendingInlineEls) {
          if (el.isConnected) checkInlineEl(el, w);
        }
        flushGuardSheets();
        commitWriteTriples(w);
        pendingInlineEls.clear();
      }
      if (pendingSubtrees.size > 0) {
        for (const sub of pendingSubtrees) {
          if (!sub.isConnected) continue;
          // Nested inserts in one batch enqueue the same subtree twice (ancestor walk
          // already covers descendants when the ancestor is queued).
          let covered = false;
          for (let p = sub.parentElement; p && !covered; p = p.parentElement) if (pendingSubtrees.has(p)) covered = true;
          if (covered) continue;
          if (sub.tagName === "IMG") {
            mediaQueuedEls.delete(sub);
            enqueueMediaImg(sub);
          } else {
            scanInlineAttrs(sub);
            enqueueVisibleRoots(sub, false);
          }
        }
        pendingSubtrees.clear();
      }
      // Hydration swaps the app shell wholesale (a new <main>), so a seed from an earlier
      // node is dead by the time its stylesheet paints it white. Re-seed on real DOM churn,
      // throttled, and only while the first seconds of the page's life are still running.
      if (performance.now() - bootAt < 8000 && performance.now() - lastSeedAt > 250) {
        lastSeedAt = performance.now();
        seedSurfaces(true);
      }
    };

    mutObserver = new MutationObserver((list) => {
      if (!engineActive) return;
      // A document.write-rewritten frame lost its <html> element (and our mode attrs with
      // it): put them back before anything else reads them, and force a sheet sync below
      // via the normal added-node path (the written <style> is inside the new <html>).
      assertRootModeAttrs();
      // lastMutAt tracks FOREIGN page mutations only: our own guard writes (inline
      // style escalations on data-v-inl/data-v-fbl elements) used to keep it fresh
      // forever, so the audit's quiet-page skips never engaged and every pass
      // re-verified the whole seen tree.
      let foreignMut = false;
      let needSync = false;
      let addedEl = false;
      let shadowDirty = null;

      for (let i = 0; i < list.length; i++) {
        const m = list[i];
        if (m.type === "childList") {
          for (let j = 0; j < m.addedNodes.length && !foreignMut; j++) {
            const n = m.addedNodes[j];
            if (n.nodeType !== 1 || !(n.id === CURTAIN_ID || n.id === EARLY_BASE_ID || n.hasAttribute("data-vsp-fb"))) foreignMut = true;
          }
          for (let j = 0; j < m.removedNodes.length && !foreignMut; j++) foreignMut = true;
        } else {
          const t0 = m.target;
          if (!(t0 && t0.nodeType === 1 && m.attributeName === "style" && (t0.hasAttribute("data-v-inl") || t0.hasAttribute("data-v-fbl")))) foreignMut = true;
        }
        // A <style>/<link> landing inside an open ShadowRoot must be compiled right now:
        // the next style recalc paints that root, and the delayed document sync is too late.
        {
          const tn = m.target;
          let sroot = null;
          if (tn) {
            if (tn.nodeType === 11 && tn.host) sroot = tn;
            else if (tn.nodeType === 1 && (m.type === "childList" || tn.tagName === "STYLE" || tn.tagName === "LINK")) {
              const rn = tn.getRootNode ? tn.getRootNode() : null;
              if (rn && rn.nodeType === 11 && rn.host) sroot = rn;
            }
          }
          if (sroot) {
            let sheetChange = m.type === "attributes";
            if (m.type === "childList") {
              for (let j = 0; j < m.addedNodes.length && !sheetChange; j++) {
                const a = m.addedNodes[j];
                if (a.nodeType === 1 && (a.tagName === "STYLE" || a.tagName === "LINK")) sheetChange = true;
              }
              for (let j = 0; j < m.removedNodes.length && !sheetChange; j++) {
                const r = m.removedNodes[j];
                if (r.nodeType === 1 && (r.tagName === "STYLE" || r.tagName === "LINK")) sheetChange = true;
              }
            }
            if (sheetChange) { if (!shadowDirty) shadowDirty = new Set(); shadowDirty.add(sroot); }
          }
        }
        if (m.type === "childList") {
          for (let j = 0; j < m.addedNodes.length; j++) {
            const n = m.addedNodes[j];
            if (n.nodeType !== 1 || (n.hasAttribute && n.hasAttribute("data-vsp-fb"))) continue;
            if (isSheetNode(n) || n.tagName === "LINK") {
              if (isSheetNode(n)) needSync = true;
              if (n.tagName === "LINK") watchLinkLoad(n);
            } else {
              addedEl = true;
              if (n.shadowRoot) registerShadow(n.shadowRoot);
              if (n.querySelector && n.querySelector('style,link[rel*="stylesheet" i]')) needSync = true;
              if (!NON_VISUAL.has(n.tagName)) pendingSubtrees.add(n);
            }
          }
          for (let j = 0; j < m.removedNodes.length; j++) {
            if (isSheetNode(m.removedNodes[j])) needSync = true;
          }
        } else if (m.type === "attributes") {
          const t = m.target;
          if (!t || t.nodeType !== 1 || (t.hasAttribute && t.hasAttribute("data-vsp-fb"))) continue;
          const a = m.attributeName;
          if (a === "rel" || a === "media" || a === "disabled" || a === "href") {
            if (t.tagName === "LINK" || t.tagName === "STYLE") {
              needSync = true;
              if (t.tagName === "LINK") watchLinkLoad(t);
              setTimeout(() => { if (engineActive) scheduleSheetSync(); }, 110);
            }
          } else if (a === "src") {
            if (t.tagName === "IMG") {
              const s = t.getAttribute("src") || "";
              if (!s.startsWith("data:")) {
                t.removeAttribute("data-v-orig-src");
                t.removeAttribute("data-v-img");
                t.removeAttribute("data-v-img-key");
                pendingSubtrees.add(t);
              }
            }
          } else if (a === "style") {
            const st = t.getAttribute("style") || "";
            // ONLY trigger sheet sync if an inline `--var` is ACTUALLY a color-referenced variable (ignores --scroll-y / --mouse-x!)
            if (st.includes("--") && colorUsedVars.size > 0 && (t === document.documentElement || t === document.body)) {
              const matches = st.match(/--[a-zA-Z0-9_-]+(?=\s*:)/g);
              if (matches) {
                for (let k = 0; k < matches.length; k++) {
                  if (colorUsedVars.has(matches[k])) { needSync = true; break; }
                }
              }
            }
            if (INLINE_HINT_RE.test(st) || t.hasAttribute("data-v-inl")) {
              pendingInlineEls.add(t);
            }
            // Inline `display:none` -> `display:flex/block` reveals a previously hidden panel.
            queueReveal(t);
          } else if (a === "class" || a === "hidden" || a === "open" || a === "aria-expanded" || a === "aria-hidden") {
            // Accordions / dropdowns / tab panels flip a class or state attribute while the
            // element is still styled. Only collapsed elements pay for the reveal re-audit.
            if (collapsedEls.has(t)) queueReveal(t);
          }
        }
      }

      if (foreignMut) lastMutAt = performance.now();

      if (shadowDirty) {
        const osDarkNow = Boolean(window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches);
        for (const sr of shadowDirty) {
          if (engineActive && sr.host && sr.host.isConnected) syncShadowRoot(sr, osDarkNow);
        }
      }
      // The full sheet walk ran on every mutation batch; on a re-rendering SPA that is dozens of
      // walks per second for a check that the load timers and interaction hook also cover. Gate
      // it to 400 ms: in-place CSS-in-JS rule edits are still caught, just not frame-by-frame.
      if (!needSync && addedEl && lastMutAt - lastCssInJsCheckAt > 400) {
        lastCssInJsCheckAt = lastMutAt;
        if (hasCssInJsChanges()) needSync = true;
      }
      if (needSync) scheduleSheetSync();
      if ((pendingInlineEls.size > 0 || pendingSubtrees.size > 0) && !mutFlushTimer) {
        // While the parser is streaming, coalesce mutations into one 80 ms batch. After load,
        // newly inserted panels are user-visible immediately: a 4-5 frame white gap before the
        // audit paints them is exactly the flash this extension must not have.
        mutFlushTimer = setTimeout(flushMut, document.readyState === "loading" ? 80 : 24);
      }
      // A freshly inserted/restyled subtree can paint white this very frame. Sample it in the
      // coming rAF (still before paint) instead of waiting for the next 80-320 ms timer.
      if (curtainDropped && engineActive && list.length > 0) kickLightWatch();
    });

    // Observe the Document node, not documentElement: a page that rewrites its own frame
    // via document.open/write/close replaces the <html> element wholesale, and an observer
    // rooted on the old element never fires again (written inline styles then stay light
    // forever). The Document object itself survives the rewrite.
    mutObserver.observe(document, {
      childList: true,
      subtree: true,
      attributes: true,
      attributeFilter: ["style", "rel", "media", "disabled", "href", "src", "class", "hidden", "open", "aria-expanded", "aria-hidden"]
    });
  }

  // ---------- Native-Dark Auto Detection (Supports Late-Mounting SPAs & Native Theme Switches) ----------

  const ROOT_DARK_ATTRS = ["data-theme", "data-mode", "data-color-mode", "data-bs-theme", "data-kumo-theme", "data-mantine-color-scheme", "data-joy-color-scheme"];
  const ROOT_DARK_CLASS_RE = /(?:^|\s)(?:dark|theme-dark|dark-theme|night-mode|sl-theme-dark|bp\d-dark|chakra-ui-dark)(?=\s|$)/i;

  function hasExplicitDarkMarker(el) {
    if (!el) return false;
    for (let i = 0; i < ROOT_DARK_ATTRS.length; i++) {
      const v = (el.getAttribute(ROOT_DARK_ATTRS[i]) || "").trim().toLowerCase();
      if (v === "dark") return true;
      if (v === "light") return false;
    }
    const cls = typeof el.className === "string" ? el.className : "";
    return Boolean(cls && ROOT_DARK_CLASS_RE.test(cls));
  }

  // Set by checkNativeDark when the dark verdict rests on an EXPLICIT declaration
  // (color-scheme: dark meta/computed, a dark root marker, or prefers-dark media
  // paired with a declared dark scheme) on top of a dark surface vote. A loader
  // splash passes the surface vote alone but carries no declaration, so it stays
  // provisional; a declared-dark surface is skipped in the first probe instead
  // of paying for a compile + guards + a held curtain behind two rechecks.
  let nativeDarkStrong = false;

  function checkNativeDark() {
    nativeDarkStrong = false;
    const root = document.documentElement;
    if (!root || !document.body) return false;
    // Probe hygiene for EVERY caller (post-load probe, rechecks, root-theme watcher):
    // the early-base style forces `:root{color-scheme:dark}` + dark canvas, so a probe
    // that reads surfaces/scheme while it is still mounted measures our own forced
    // colors, not the site's. The curtain (a separate style) keeps the viewport
    // covered while these are stripped, so removing them here cannot flash.
    removeEarlyColors();

    const prevMode = root.getAttribute("data-vsp");
    const savedAdopted = SUPPORTS_ADOPTED ? document.adoptedStyleSheets.slice() : null;
    if (prevMode) root.removeAttribute("data-vsp");
    removeAdoptedList(document);

    // Freeze CSS transitions/animations so `transition: background-color 0.5s` (e.g. VitePress/Vue/Nuxt) never reads Vespera's own `#1b1c1d` mid-transition!
    let tempNoTransEl = null;
    if (SUPPORTS_ADOPTED) {
      if (!noTransSheet) noTransSheet = makeSheet("*,*::before,*::after{transition:none!important;animation:none!important;}");
      applyAdoptedList(document, [noTransSheet]);
    } else {
      tempNoTransEl = document.createElement("style");
      tempNoTransEl.setAttribute("data-vsp-fb", "1");
      tempNoTransEl.textContent = "*,*::before,*::after{transition:none!important;animation:none!important;}";
      root.appendChild(tempNoTransEl);
    }

    let isDark = false;
    try {
      const meta = document.querySelector('meta[name="color-scheme"]');
      const mc = meta ? (meta.getAttribute("content") || "").trim().toLowerCase() : "";
      const metaDarkOnly = mc === "dark" || mc === "only dark";

      const probeCsCache = new Map();
      const probeCs = (node) => {
        let cs = probeCsCache.get(node);
        if (cs === undefined) { try { cs = getComputedStyle(node); } catch { cs = null; } probeCsCache.set(node, cs); }
        return cs;
      };

      const opaqueLum = (el) => {
        let cur = el;
        while (cur && cur.nodeType === 1) {
          const pcs = probeCs(cur);
          const c = pcs ? E.parseColor(pcs.backgroundColor) : null;
          if (c && c.a >= 0.5) return E.rgbToOklab(c.r, c.g, c.b)[0];
          cur = cur.parentElement;
        }
        return null;
      };

      const bodyL = opaqueLum(document.body);
      const vw = Math.max(window.innerWidth || 0, 1);
      const vh = Math.max(window.innerHeight || 0, 1);
      let mainL = null;
      for (const sel of ["#__next", "#__nuxt", "#root", "#app", "#react-app", "#content", "main", '[role="main"]']) {
        const el = document.querySelector(sel);
        if (!el) continue;
        const r = el.getBoundingClientRect();
        if (r.width >= vw * 0.45 && r.height >= Math.min(vh * 0.35, 180)) {
          const l = opaqueLum(el);
          if (l !== null) { mainL = l; break; }
        }
      }

      // 5-point large-surface majority vote (immune to single dark cookie banners, buttons, or hero cards!)
      // Each distinct surface element votes at most once: when one full-viewport hero covers all
      // five points it is still a single dark block on a white page, not a native dark theme
      // (stage4.com.tr inner pages: #0a0a0a hero over body #fff read as 5/6 dark and the site
      // was auto-skipped, leaving the whole page white).
      const samples = [];
      const seenSurfaces = new Set();
      if (mainL !== null) { samples.push(mainL); samples.push(mainL); }
      if (bodyL !== null) { samples.push(bodyL); seenSurfaces.add(document.body); }

      if (mainL === null && vw > 80 && vh > 80 && typeof document.elementFromPoint === "function") {
        const pts = [[0.10, 0.30], [0.50, 0.35], [0.90, 0.35], [0.25, 0.72], [0.75, 0.72]];
        for (let pi = 0; pi < pts.length; pi++) {
          let cur = document.elementFromPoint((vw * pts[pi][0]) | 0, (vh * pts[pi][1]) | 0);
          while (cur && cur !== root && cur.nodeType === 1) {
            const tg = cur.tagName;
            if (tg === "IMG" || tg === "VIDEO" || tg === "CANVAS" || tg === "SVG" || tg === "BUTTON" || tg === "A") {
              cur = cur.parentElement; continue;
            }
            const cs = probeCs(cur);
            if (!cs) { cur = cur.parentElement; continue; }
            if (cs.position === "fixed" && cur.getBoundingClientRect().height < vh * 0.7) {
              cur = null; break; // Ignore floating dark cookie banners / chat widgets!
            }
            const c = E.parseColor(cs.backgroundColor);
            if (c && c.a >= 0.5) {
              const cr = cur.getBoundingClientRect();
              if (cur === document.body || (cr.width >= vw * 0.25 && cr.height >= 120)) {
                if (!seenSurfaces.has(cur)) {
                  seenSurfaces.add(cur);
                  samples.push(E.rgbToOklab(c.r, c.g, c.b)[0]);
                }
                break;
              }
            }
            cur = cur.parentElement;
          }
        }
      }

      // Explicit dark declarations, read from the site's own signals (our adopted
      // sheets are stripped above, so the computed scheme is the site's unless the
      // early-base style is still mounted - post-load probes remove it first):
      //  - dark-only scheme (meta or computed `color-scheme: dark` / `only dark`)
      //  - a dark root/body marker (data-theme="dark", .dark, ...)
      //  - a declared scheme list containing dark while the OS prefers dark:
      //    the site renders its dark palette under this media, so the pairing is
      //    a declaration that the dark surfaces below are its dark theme.
      const computedScheme = (probeCs(root) && probeCs(root).colorScheme) || "";
      const schemeText = (mc + " " + String(computedScheme)).toLowerCase();
      const schemeTokens = schemeText.split(/\s+/).filter(Boolean);
      const schemeDarkOnly = metaDarkOnly || schemeTokens.length === 1 && schemeTokens[0] === "dark" ||
        schemeTokens.length === 2 && schemeTokens[0] === "only" && schemeTokens[1] === "dark";
      const explicitMarker = hasExplicitDarkMarker(root) || hasExplicitDarkMarker(document.body);
      const explicitDark = schemeDarkOnly || explicitMarker;
      const osPrefersDark = Boolean(window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches);
      const mediaDark = osPrefersDark && schemeTokens.indexOf("dark") >= 0;

      if (samples.length > 0) {
        let darkVotes = 0;
        for (let si = 0; si < samples.length; si++) if (samples[si] < 0.44) darkVotes++;
        isDark = (darkVotes / samples.length) >= 0.60;
        // The verdict follows the RENDERED surfaces: a dark declaration (meta/computed
        // color-scheme, root marker) makes a dark vote strong/immediate below, but it
        // must never override a light-majority render. A site that declares dark yet
        // paints light cards (stale declaration, mixed theme) stays themed so its
        // bright surfaces are darkened instead of being stranded by the skip.
        // (mediaDark likewise never overrides: a scheme-listing site that renders
        // light surfaces under prefers-dark is a light site.)
      } else if (explicitDark || mediaDark) {
        isDark = true;
      }

      // Inside an embedded frame the surface vote is unreliable (skeletons, empty modals,
      // transparent bodies). Only an EXPLICIT `dark` declaration may auto-skip a sub-frame.
      if (isDark && !IS_TOP && !explicitDark) {
        isDark = false;
      }

      nativeDarkStrong = isDark && (explicitDark || mediaDark);
    } catch {
      isDark = false;
    }

    if (tempNoTransEl && tempNoTransEl.parentNode) tempNoTransEl.remove();
    if (prevMode) root.setAttribute("data-vsp", prevMode);
    if (savedAdopted) document.adoptedStyleSheets = savedAdopted;
    else if (fallbackStyleEls && document.documentElement) document.documentElement.appendChild(fallbackStyleEls);
    return isDark;
  }

  let rootThemeObs = null;
  function startRootThemeWatcher() {
    if (rootThemeObs || !document.documentElement) return;
    let tmr = 0;
    let lastProbe = 0;
    rootThemeObs = new MutationObserver(() => {
      if (tmr) clearTimeout(tmr);
      const run = () => {
        tmr = 0;
        // The post-load native probe owns the verdict until its rechecks settle.
        if (provisionalDark) return;
        // Coalesce chatty body-class mutations (modals, cookie banners) into at most one
        // expensive native-color probe per 600 ms; a trailing timer keeps real theme
        // switches from being lost.
        const now = performance.now();
        const wait = 600 - (now - lastProbe);
        if (wait > 0) { tmr = setTimeout(run, wait); return; }
        lastProbe = now;
        const nextDark = checkNativeDark();
        if (nextDark !== detectedNativeDark && currentConfig) {
          detectedNativeDark = nextDark;
          applyFromConfig(currentConfig);
        }
      };
      tmr = setTimeout(run, 90);
    });
    const opts = { attributes: true, subtree: false, attributeFilter: ["class", ...ROOT_DARK_ATTRS] };
    rootThemeObs.observe(document.documentElement, opts);
    if (document.body) rootThemeObs.observe(document.body, opts);
  }

  // ---------- Lifecycle & Config ----------

  function clearDomMarks(scope) {
    if (!scope || !scope.querySelectorAll) return;
    const marked = scope.querySelectorAll("[data-v-inl],[data-v-fb],[data-v-fbb],[data-v-fba],[data-v-fbi],[data-v-fbl],[data-v-img],[data-v-img-key],[data-v-obgi],[data-v-obgi-key]");
    for (let i = 0; i < marked.length; i++) {
      const m = marked[i];
      m.removeAttribute("data-v-inl");
      m.removeAttribute("data-v-fb");
      m.removeAttribute("data-v-fbb");
      m.removeAttribute("data-v-fba");
      m.removeAttribute("data-v-fbi");
      if (m.hasAttribute("data-v-fbl")) m.style.removeProperty("--vsp-inv");
      m.removeAttribute("data-v-fbl");
      m.removeAttribute("data-v-img");
      m.removeAttribute("data-v-img-key");
      m.removeAttribute("data-v-obgi-key");
      if (m.hasAttribute("data-v-obgi")) {
        const ov = m.getAttribute("data-v-obgi");
        if (ov) m.style.setProperty("background-image", ov, "important");
        else m.style.removeProperty("background-image");
        m.removeAttribute("data-v-obgi");
      }
    }
    // Marks are gone, so the guards are gone: forget which rows were background-guarded or a
    // later re-enable would trust a guard that no longer paints.
    bgGuardedEls = new WeakSet();
    if (scope === document) stopLightWatch();
    const imgs = scope.querySelectorAll("img[data-v-orig-src]");
    for (let i = 0; i < imgs.length; i++) {
      const o = imgs[i].getAttribute("data-v-orig-src");
      if (o) imgs[i].setAttribute("src", o);
      imgs[i].removeAttribute("data-v-orig-src");
    }
    const svgs = scope.querySelectorAll("[data-v-ofill],[data-v-ostroke],[data-v-ostop],[data-v-ost],style[data-v-ocss]");
    for (let i = 0; i < svgs.length; i++) {
      const n = svgs[i];
      if (n.hasAttribute("data-v-ocss")) {
        n.textContent = n.getAttribute("data-v-ocss");
        n.removeAttribute("data-v-ocss");
      }
      for (const [attr, okey] of [["fill", "data-v-ofill"], ["stroke", "data-v-ostroke"], ["stop-color", "data-v-ostop"], ["style", "data-v-ost"]]) {
        if (n.hasAttribute(okey)) {
          n.setAttribute(attr, n.getAttribute(okey));
          n.removeAttribute(okey);
        }
      }
    }
    const svgRoots = scope.querySelectorAll("[data-v-svg]");
    for (let i = 0; i < svgRoots.length; i++) svgRoots[i].removeAttribute("data-v-svg");
    const inlPatched = scope.querySelectorAll("[data-v-obg],[data-v-ofg],[data-v-ofgf],[data-v-oop]");
    for (let i = 0; i < inlPatched.length; i++) {
      const n = inlPatched[i];
      if (n.hasAttribute("data-v-obg")) {
        const ov = n.getAttribute("data-v-obg");
        if (ov) n.style.setProperty("background-color", ov, "important");
        else n.style.removeProperty("background-color");
        n.removeAttribute("data-v-obg");
      }
      if (n.hasAttribute("data-v-ofg")) {
        const ov = n.getAttribute("data-v-ofg");
        if (ov) n.style.setProperty("color", ov, "important");
        else n.style.removeProperty("color");
        n.removeAttribute("data-v-ofg");
      }
      if (n.hasAttribute("data-v-ofgf")) {
        const ovf = n.getAttribute("data-v-ofgf");
        if (ovf) n.style.setProperty("-webkit-text-fill-color", ovf, "important");
        else n.style.removeProperty("-webkit-text-fill-color");
        n.removeAttribute("data-v-ofgf");
      }
      if (n.hasAttribute("data-v-oop")) {
        const ov = n.getAttribute("data-v-oop");
        const ovp = n.getAttribute("data-v-oopp") || "";
        n.style.removeProperty("opacity");
        if (ov) n.style.setProperty("opacity", ov, ovp);
        n.removeAttribute("data-v-oop");
        n.removeAttribute("data-v-oopp");
      }
    }
  }

  function stopEngine() {
    engineActive = false;
    if (syncTimer) { clearTimeout(syncTimer); syncTimer = 0; }
    if (auditTimer) { clearTimeout(auditTimer); auditTimer = 0; }
    if (mutFlushTimer) { clearTimeout(mutFlushTimer); mutFlushTimer = 0; }
    if (scrollTimer) { clearTimeout(scrollTimer); scrollTimer = 0; }
    if (interactTimer) { clearTimeout(interactTimer); interactTimer = 0; }
    if (resizeTimer) { clearTimeout(resizeTimer); resizeTimer = 0; }
    if (auditRaf) { cancelAnimationFrame(auditRaf); auditRaf = 0; }
    auditQueue.length = 0;
    mediaQueue.length = 0;
    bgIconQueue.length = 0;
    pendingInlineEls.clear();
    pendingSubtrees.clear();
    pendingVisibleEls.clear();
    peNoneEls.clear();
    remoteDirty = false;
    if (mutObserver) { mutObserver.disconnect(); mutObserver = null; }
    auditedEls = new WeakSet();
    // The adopted sheets are about to be detached, so every "nothing changed since the last
    // pass" cache is now a lie. Without this reset the next enable() short-circuits in
    // syncStylesheets (same palette + same sheet text) and the page stays light while the
    // root still advertises data-vsp="oled" - the "kapat ac calismiyor" bug.
    lastSyncKey = null;
    lastSheetCount = -1;
    lastInlineScanKey = "";
    localSheetState = new WeakMap();
    guardDirty = true;
    lastGuardKey = "";
    removeAdoptedList(document);
    clearDomMarks(document);
    for (let i = 0; i < shadowRefs.length; i++) {
      const sr = shadowRefs[i].deref();
      if (sr) { removeAdoptedList(sr); clearDomMarks(sr); }
    }
  }

  function disableAll() {
    stopEngine();
    removeEarlyBase();
    forgetEarlyBase();
    const r = document.documentElement;
    if (!r) return;
    r.removeAttribute("data-vsp");
    r.removeAttribute("data-vsp-dim");
    r.removeAttribute("data-vsp-media");
    r.removeAttribute("data-vsp-canvas");
    r.removeAttribute("data-vsp-crisp");
    for (const v of ["--vsp-base", "--vsp-well", "--vsp-elev", "--vsp-bd", "--vsp-fg", "--vsp-muted"]) {
      r.style.removeProperty(v);
    }
  }

  // Re-asserts the mode attributes + palette custom properties on <html>. A sandboxed
  // iframe whose owner page rewrites it via document.open/write/close (Gmail-style message
  // rendering) gets a brand-new <html> element: every data-vsp* attribute and inline custom
  // property is gone, so the attr-scoped core/guard sheets stop matching and the observer
  // (rooted on the old element) goes deaf. One attribute comparison per mutation batch is
  // the whole cost; a mismatch rewrites the same values applySettings wrote.
  function assertRootModeAttrs() {
    if (!engineActive) return false;
    const r = document.documentElement;
    if (!r) return false;
    const mode = effective.mode || tokens.mode || "smart";
    const dim = effective.dimImages === true ? "1" : "0";
    const media = effective.protectMedia ? "1" : "0";
    const canvas = effective.protectCanvas ? "1" : "0";
    if (r.getAttribute("data-vsp") === mode &&
        r.getAttribute("data-vsp-dim") === dim &&
        r.getAttribute("data-vsp-media") === media &&
        r.getAttribute("data-vsp-canvas") === canvas &&
        (!effective.crispFonts || r.getAttribute("data-vsp-crisp") === "1")) {
      return false;
    }
    r.style.setProperty("--vsp-base", tokens.surfaceBase);
    r.style.setProperty("--vsp-well", tokens.surfaceWell);
    r.style.setProperty("--vsp-elev", tokens.surfaceElevated);
    r.style.setProperty("--vsp-bd", tokens.border);
    r.style.setProperty("--vsp-fg", tokens.fgPrimary);
    r.style.setProperty("--vsp-muted", tokens.fgMuted);
    r.setAttribute("data-vsp-dim", dim);
    r.setAttribute("data-vsp-media", media);
    r.setAttribute("data-vsp-canvas", canvas);
    if (effective.crispFonts) r.setAttribute("data-vsp-crisp", "1");
    else r.removeAttribute("data-vsp-crisp");
    r.setAttribute("data-vsp", mode);
    return true;
  }

  function applySettings(settings) {
    const r = document.documentElement;
    if (!r) return;
    const prevKey = tokens.cacheKey;
    effective = { ...E.DEFAULTS.defaults, ...settings };
    tokens = E.computeTokens(effective);
    ensureCoreSheet();
    if (IS_TOP) rememberEarlyBase(tokens.surfaceBase);

    r.style.setProperty("--vsp-base", tokens.surfaceBase);
    r.style.setProperty("--vsp-well", tokens.surfaceWell);
    r.style.setProperty("--vsp-elev", tokens.surfaceElevated);
    r.style.setProperty("--vsp-bd", tokens.border);
    r.style.setProperty("--vsp-fg", tokens.fgPrimary);
    r.style.setProperty("--vsp-muted", tokens.fgMuted);

    r.setAttribute("data-vsp-dim", effective.dimImages === true ? "1" : "0");
    r.setAttribute("data-vsp-media", effective.protectMedia ? "1" : "0");
    r.setAttribute("data-vsp-canvas", effective.protectCanvas ? "1" : "0");
    if (effective.crispFonts) r.setAttribute("data-vsp-crisp", "1");
    else r.removeAttribute("data-vsp-crisp");

    const mode = effective.mode || "smart";
    r.setAttribute("data-vsp", mode);

    if (mode === "smart" || mode === "oled") {
      engineActive = true;
      // The curtain poll must start as soon as the engine owns the page: on heavy hydration
      // sites the audit queue drains a second later, and waiting for it held the curtain far
      // longer than the white plate itself lived.
      startCurtainPoll(0);
      // Attach coreSheet immediately at document_start -> 0 ms white flash!
      if (document.readyState === "loading") {
        applyAdoptedList(document, [coreSheet]);
        // No full compile in this task: the curtain covers the viewport until the first
        // post-DCL sync + audit drain, so compiling every sheet the parser inserts runs
        // the full parse/emit cost several times over during the page's own boot. Keep
        // watching for insertions; runPostLoad compiles once after DOMContentLoaded.
        startObserver();
      } else {
        removeEarlyColors();
        if (prevKey !== tokens.cacheKey) {
          auditedEls = new WeakSet();
          guardDirty = true;
        }
        if (provisionalDark) {
          // Provisional native-dark verdict: the surface reads dark but no explicit
          // declaration backs it, so the rechecks may still flip this to a real
          // theme. Compiling every sheet (and guarding) for a page that is about
          // to be skipped is pure waste behind the held curtain - canvas only,
          // exactly like the loading branch. A flip to light re-runs this path
          // with provisionalDark false and compiles for real.
          applyAdoptedList(document, [coreSheet]);
        } else {
          syncStylesheets();
        }
        startObserver();
      }
    } else {
      stopEngine();
      removeEarlyBase();
      applyAdoptedList(document, [coreSheet]);
    }
  }

  function resolveConfig(raw) {
    const cfg = E.migrateConfig(raw);
    if (cfg.__migrated) {
      const clean = { ...cfg };
      delete clean.__migrated;
      try { chrome.storage.local.set(clean); } catch { /* ignore */ }
    }
    const site = cfg.sites[HOST] || null;
    const eff = { ...cfg.defaults, ...(site || {}) };
    if (!cfg.globalEnabled) return { active: false, reason: "global_off", effective: eff };
    if (site && site.enabled === false) return { active: false, reason: "site_off", effective: eff };
    if (site && site.enabled === true) return { active: true, reason: "site_forced", effective: eff };
    if (cfg.listMode === "whitelist") return { active: false, reason: "not_in_whitelist", effective: eff };
    if (cfg.autoSkipDark && detectedNativeDark) return { active: false, reason: "native_dark", effective: eff };
    return { active: true, reason: "global_on", effective: eff };
  }

  function applyFromConfig(raw) {
    currentConfig = raw;
    let needNativeRecheck = false;
    if (nativeProbePending && !nativeProbeDone && document.readyState !== "loading" && document.body) {
      nativeProbePending = false;
      if (raw && raw.autoSkipDark === true) needNativeRecheck = postLoadNativeProbe();
      else nativeProbeDone = true;
    }
    const res = resolveConfig(raw);
    if (provisionalDark && !res.active && res.reason !== "native_dark") provisionalDark = false;
    lastState = {
      active: res.active,
      reason: res.reason,
      mode: res.effective.mode,
      detectedNativeDark,
      host: HOST
    };
    if (res.active) applySettings(res.effective);
    else disableAll();
    if (needNativeRecheck) scheduleNativeRecheck();

    try { sessionStorage.setItem(FAST_KEY, JSON.stringify({ active: res.active, effective: res.effective })); } catch { /* ignore */ }
    if (IS_TOP) {
      try { chrome.runtime.sendMessage({ type: "REPORT_STATE", state: lastState }, () => void chrome.runtime.lastError); } catch { /* ignore */ }
    }
  }

  function loadConfig() {
    try {
      chrome.storage.local.get(null, (stored) => {
        if (chrome.runtime.lastError) return;
        applyFromConfig(stored && Object.keys(stored).length ? stored : E.DEFAULTS);
      });
    } catch { /* ignore */ }
  }

  // A dark splash/loader at DOMContentLoaded is not proof of a dark site. Payment and
  // dashboard SPAs often boot on a near-black shell and swap to a light app once data
  // lands; the old single probe locked them out permanently (white page, no theme, no
  // retry). Keep the verdict provisional and re-measure the surface a few times.
  let nativeRecheckTimers = [];
  // On a fast page DOMContentLoaded can fire before the async storage reply lands.
  // runPostLoad then has no config to probe with and used to skip the native-dark
  // verdict entirely: the engine stayed on a dark page forever (root-theme watcher
  // only fires on class/data-theme mutations a static dark page never makes).
  // The pending flag hands the probe to the first applyFromConfig that has config.
  let nativeProbePending = false;
  let nativeProbeDone = false;

  // The post-load probe: strip the forced canvas colors, read the real surfaces,
  // and settle detected/provisional. Strong (declared) dark is final at once;
  // vote-only dark stays provisional for the rechecks.
  function postLoadNativeProbe() {
    removeEarlyColors();
    const nativeDark = checkNativeDark();
    nativeProbeDone = true;
    const strong = nativeDark && nativeDarkStrong;
    const provisional = nativeDark && !strong && currentConfig.autoSkipDark === true;
    detectedNativeDark = provisional ? false : nativeDark;
    provisionalDark = provisional;
    return provisional || detectedNativeDark;
  }
  function clearNativeRecheck() {
    for (let i = 0; i < nativeRecheckTimers.length; i++) clearTimeout(nativeRecheckTimers[i]);
    nativeRecheckTimers = [];
  }

  function scheduleNativeRecheck() {
    clearNativeRecheck();
    let darkStreak = 0;
    const probe = () => {
      if (!currentConfig || !currentConfig.autoSkipDark) return;
      // Re-check while the verdict is provisional OR while the site is already skipped as
      // "native dark". Once the user forces the engine on, `lastState.reason` is no longer
      // "native_dark" and the probe stops stripping the live stylesheets.
      if (!provisionalDark && lastState.reason !== "native_dark") return;
      if (!document.body) return;
      if (!checkNativeDark()) {
        // The dark surface at DOMContentLoaded was only a loader: keep the theme on and let
        // the curtain lift on the normal clean tick.
        detectedNativeDark = false;
        provisionalDark = false;
        clearNativeRecheck();
        applyFromConfig(currentConfig);
        return;
      }
      darkStreak++;
      if (lastState.reason === "native_dark") {
        if (darkStreak >= 2 && document.readyState === "complete") clearNativeRecheck();
        return;
      }
      // Two consecutive dark probes: the site really is dark, but only if it has rendered
      // something. An empty shell (no text, media or large box yet) proves nothing: keep the
      // theme on and release the curtain, so a light app that mounts later is themed instead
      // of flashing natively.
      if (darkStreak >= 2) {
        provisionalDark = false;
        if (pageHasVisibleContent()) {
          detectedNativeDark = true;
          applyFromConfig(currentConfig);
        } else {
          detectedNativeDark = false;
          clearNativeRecheck();
        }
      }
    };
    // Settle fast: two consecutive dark probes are reachable at +800 ms, so a
    // vote-only dark site drops the curtain and goes native-no-op within ~1 s
    // instead of holding the forced canvas for ~2 s. A dark splash that swaps
    // to a light app at ~700 ms is still caught by the +800 ms probe (light ->
    // theme on), and later swaps are caught by the remaining probes/watcher.
    const delays = [350, 800, 1500, 2600, 4500];
    for (let i = 0; i < delays.length; i++) nativeRecheckTimers.push(setTimeout(probe, delays[i]));
  }

  function runPostLoad() {
    // Probe native colors behind the curtain: strip the forced canvas colors, never the
    // curtain, and never act on a single dark reading. A payment SPA that boots on a dark
    // splash and swaps to a light app at ~700 ms read as "native dark" here, the engine was
    // disabled, and the user saw the whole light app for ~600 ms before the recheck
    // re-enabled the theme - the "white flash, then dark mode" report.
    if (currentConfig) {
      const needRecheck = postLoadNativeProbe();
      applyFromConfig(currentConfig);
      if (needRecheck) scheduleNativeRecheck();
    } else {
      // Storage has not replied yet on this fast page: hand the probe to the first
      // applyFromConfig (see nativeProbePending above) instead of losing it.
      nativeProbePending = true;
    }
    startRootThemeWatcher();
    if (engineActive) {
      // No upfront seed pass: the audit slice registers visible surfaces itself as it
      // walks, and the mutation flush re-seeds after a wholesale shell swap. The seed's
      // forced-layout walk over the hydrating tree cost ~25-30 ms here for coverage the
      // audit provides moments later (behind the curtain either way).
      startCurtainPoll(0);
      // Hydration replaces the shell at unpredictable times: re-seed a few times instead of
      // trusting the DOM shape that existed at DOMContentLoaded.
      // No timed re-seeds: the audit slice registers visible surfaces itself, the
      // mutation flush re-seeds after a wholesale shell swap, and each extra seed
      // forced a layout over the (dirty, hydrating) tree for ~15-20 ms.
      // Provisional-dark skips the compile just like applySettings does: canvas
      // only behind the curtain until the rechecks settle the verdict.
      if (!provisionalDark) syncStylesheets();
      startObserver();
    }
    // Late CSS-in-JS can mutate rules without any DOM mutation. Check for real rule changes
    // (cheap, cached) and resync only when something actually changed. Never force a full
    // DOM re-audit on a timer: mutations/scroll already cover new sections, and the old
    // unconditional passes were the biggest first-load cost on large catalogs.
    for (const delay of [450, 1300, 3200, 8000]) {
      setTimeout(() => {
        if (!engineActive || !document.body) return;
        if (hasCssInJsChanges()) syncStylesheets();
      }, delay);
    }
  }

  function toggleSite() {
    if (!IS_TOP) return;
    chrome.storage.local.get(null, (stored) => {
      if (chrome.runtime.lastError) return;
      const base = E.migrateConfig(stored && Object.keys(stored).length ? stored : E.DEFAULTS);
      delete base.__migrated;
      const res = resolveConfig(base);
      const sites = { ...base.sites };
      sites[HOST] = { ...(sites[HOST] || {}), enabled: !res.active };
      chrome.storage.local.set({ ...base, sites });
    });
  }

  // ---------- Synchronous 0 ms Pre-Paint Bootstrap ----------

  // Paint the canvas dark in the very first task, before async storage can reply.
  installEarlyBase();

  try {
    const fast = sessionStorage.getItem(FAST_KEY);
    if (fast) {
      const p = JSON.parse(fast);
      if (p && p.active && p.effective) applySettings(p.effective);
    }
  } catch { /* ignore */ }

  loadConfig();

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", () => {
      // One tick later: the native-dark probe (two document-wide recalcs) and the first
      // full compile used to run inside the DCL dispatch itself, inflating the DCL
      // timestamp by ~80 ms and delaying every later DCL listener. The curtain is still
      // up at this point, so nothing flashes in the gap.
      setTimeout(runPostLoad, 0);
    }, { once: true });
    window.addEventListener("load", () => {
      // No second full native-dark probe: the root theme watcher already reacts to class /
      // data-theme changes, and re-reading native colors means tearing every adopted sheet
      // out and forcing a document-wide recalc.
      if (engineActive && hasCssInJsChanges()) {
        auditedEls = new WeakSet();
        scheduleSheetSync();
      }
      kickLightWatch();
    }, { once: true });
  } else {
    runPostLoad();
  }

  // Passive trailing scroll settle (0.00 ms during active 60/144 FPS scrolling!)
  window.addEventListener("scroll", () => {
    if (!engineActive || !document.body) return;
    if (scrollTimer) clearTimeout(scrollTimer);
    scrollTimer = setTimeout(() => {
      scrollTimer = 0;
      if (!engineActive || !document.body) return;
      // Re-queueing the whole body on every scroll made 24k-node pages burn 679 ms / 6 s in
      // hasDirectText + runAuditSlice. Crawl only the offscreen subtrees that became visible.
      if (pendingVisibleEls.size > 0) auditPendingVisible();
      if (surfaceEls.size > 0) startSurfaceWatch();
      kickLightWatch();
    }, 150);
  }, { passive: true, capture: true });

  window.addEventListener("resize", () => {
    if (!engineActive || !document.body) return;
    if (resizeTimer) clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => {
      resizeTimer = 0;
      if (!engineActive || !document.body) return;
      if (pendingVisibleEls.size > 0) auditPendingVisible(true);
      if (surfaceEls.size > 0) startSurfaceWatch();
    }, 220);
  }, { passive: true });

  // Passive localized interaction hook (tabs, accordions, dropdowns — re-checks only clicked neighborhood!)
  function onInteract(ev) {
    if (!engineActive || !document.body) return;
    if (interactTimer) clearTimeout(interactTimer);
    const raw = (ev.composedPath && ev.composedPath()[0]) || ev.target;
    const target = raw && raw.nodeType === 1 ? raw : null;
    interactTimer = setTimeout(() => {
      interactTimer = 0;
      if (!engineActive || !document.body) return;
      if (hasCssInJsChanges()) syncStylesheets();
      if (!target || !target.isConnected) return;

      const local = new Set();
      let cur = target;
      for (let h = 0; h < 4 && cur && cur.nodeType === 1 && cur !== document.documentElement; h++) {
        local.add(cur);
        const par = cur.parentElement;
        if (par && par !== document.documentElement && par.childElementCount <= 24) {
          for (let k = 0; k < par.children.length; k++) local.add(par.children[k]);
        }
        if (cur === document.body) break;
        cur = par;
      }

      // Clear stale marks on just this small interactive cluster, then run one batched Read->Write slice
      for (const n of local) {
        if (!n.isConnected || n instanceof SVGElement || NON_VISUAL.has(n.tagName)) continue;
        auditedEls.delete(n);
        collapsedEls.delete(n);
        if (n.hasAttribute("data-v-fb")) n.removeAttribute("data-v-fb");
        if (n.hasAttribute("data-v-fbb")) n.removeAttribute("data-v-fbb");
        if (n.hasAttribute("data-v-fba")) n.removeAttribute("data-v-fba");
        auditQueue.push(n);
      }
      if (!auditRaf) auditRaf = requestAnimationFrame(runAuditSlice);
    }, 45);
  }

  document.addEventListener("click", onInteract, { passive: true, capture: true });
  document.addEventListener("keyup", (ev) => {
    if (ev.key === "Enter" || ev.key === " " || ev.key === "Escape" || ev.key === "Tab") onInteract(ev);
  }, { passive: true, capture: true });

  if ("navigation" in window && window.navigation && typeof window.navigation.addEventListener === "function") {
    window.navigation.addEventListener("navigatesuccess", () => {
      if (engineActive) {
        auditedEls = new WeakSet();
        scheduleSheetSync(80);
      }
    });
  }

  chrome.storage.onChanged.addListener((_changes, area) => {
    if (area === "local") loadConfig();
  });

  chrome.runtime.onMessage.addListener((msg, _sender, sendResponse) => {
    if (!msg || !msg.type) return;
    if (msg.type === "GET_STATE") {
      if (!IS_TOP) return;
      sendResponse(lastState);
      return true;
    }
    if (msg.type === "APPLY_CONFIG" && msg.config) {
      applyFromConfig(msg.config);
      if (IS_TOP) { sendResponse(lastState); return true; }
      return;
    }
    if (msg.type === "TOGGLE_SITE") {
      if (!IS_TOP) return;
      toggleSite();
      sendResponse({ ok: true });
      return true;
    }
  });
})();

