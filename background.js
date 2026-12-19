// background.js — Vespera v4.4 Off-Thread Service Worker (Strict 6 MB Shared LRU)
"use strict";

importScripts("engine.js");
const E = self.__VesperaEngine;

// Strict byte-bounded LRU cache shared across ALL open tabs
// Stores ONLY compact compiled CSS diffs & tiny rewritten data URIs (never retains raw multi-MB CSS!)
const lru = new Map();
const MAX_ENTRIES = 160;
const MAX_TOTAL_BYTES = 6_000_000;
const MAX_SINGLE_CSS_RAW = 4_500_000;
const MAX_SINGLE_SVG_RAW = 260_000;
const MAX_SINGLE_IMG_RAW = 120_000;
let totalBytes = 0;

// In-flight request deduplication (10 tabs loading same CDN CSS -> 1 fetch + 1 compile!)
const inflight = new Map();

function lruGet(key) {
  const hit = lru.get(key);
  if (hit === undefined) return undefined;
  lru.delete(key);
  lru.set(key, hit);
  return hit.val;
}

function lruSet(key, val, bytes) {
  if (bytes > 1_500_000 || bytes > MAX_TOTAL_BYTES) return;
  const old = lru.get(key);
  if (old) {
    totalBytes -= old.bytes;
    lru.delete(key);
  }
  while (lru.size >= MAX_ENTRIES || (totalBytes + bytes > MAX_TOTAL_BYTES && lru.size > 0)) {
    const oldestKey = lru.keys().next().value;
    const oldest = lru.get(oldestKey);
    totalBytes -= oldest ? oldest.bytes : 0;
    lru.delete(oldestKey);
  }
  lru.set(key, { val, bytes });
  totalBytes += bytes;
}

function dedupe(key, factory) {
  const existing = inflight.get(key);
  if (existing) return existing;
  const p = factory().finally(() => inflight.delete(key));
  inflight.set(key, p);
  return p;
}

// Hard deadline for one fetch attempt (headers + body). A stylesheet/image the browser
// already downloaded for the page itself answers in well under a second; anything still
// trickling after 10 s is a hung origin, and waiting longer only parks the dedupe slot
// (and the content script's inflight marker) forever. Callers already have fallbacks:
// COMPILE_CSS negative-caches for 60 s and the viewport guard themes visible elements,
// SVG/IMG rewrites are cosmetic. A later sync can still succeed after the window.
const FETCH_TIMEOUT_MS = 10000;

// Read a response body chunk by chunk and abort the download the moment the decoded
// bytes cross the limit. A content-length check alone never fires for chunked (or
// lying) responses: res.text()/arrayBuffer() buffered the whole body first
// (measured: an 8 MB chunked stylesheet was downloaded in full before the size check).
async function readLimitedBody(res, maxBytes) {
  if (!res.body || typeof res.body.getReader !== "function") {
    const buf = new Uint8Array(await res.arrayBuffer());
    if (buf.byteLength > maxBytes) throw new Error("TOO_LARGE");
    return buf;
  }
  const reader = res.body.getReader();
  const chunks = [];
  let total = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.byteLength;
      if (total > maxBytes) {
        try { await reader.cancel(); } catch { /* stream already torn down */ }
        throw new Error("TOO_LARGE");
      }
      chunks.push(value);
    }
  } finally {
    try { reader.releaseLock(); } catch { /* ignore */ }
  }
  const out = new Uint8Array(total);
  let off = 0;
  for (let i = 0; i < chunks.length; i++) { out.set(chunks[i], off); off += chunks[i].byteLength; }
  return out;
}

async function fetchLimited(url, accept, maxBytes, credentials, cache) {
  const headers = accept ? { Accept: accept } : undefined;
  const controller = new AbortController();
  const timer = setTimeout(() => { try { controller.abort(); } catch { /* ignore */ } }, FETCH_TIMEOUT_MS);
  try {
    const res = await fetch(url, { credentials, cache, headers, signal: controller.signal });
    if (!res.ok) { const e = new Error("HTTP " + res.status); e.status = res.status; throw e; }
    const len = Number(res.headers.get("content-length") || 0);
    if (len > maxBytes) {
      try { controller.abort(); } catch { /* ignore */ }
      throw new Error("TOO_LARGE");
    }
    const bytes = await readLimitedBody(res, maxBytes);
    return { headers: res.headers, bytes };
  } finally {
    clearTimeout(timer);
  }
}

async function fetchResponse(url, accept, maxBytes) {
  try {
    return await fetchLimited(url, accept, maxBytes, "omit", "force-cache");
  } catch (err) {
    if (err && err.message === "TOO_LARGE") throw err;
    // No credential retry on timeout either: cookies do not un-hang a trickling origin,
    // and a retry would double the occupied-slot time to 20 s. Fail fast to the callers'
    // existing fallbacks; the 60 s negative cache bounds any retry storm.
    if (err && err.name === "AbortError") throw err;
    // A credential retry only helps auth-gated answers (401/403) or a bare network TypeError.
    // A 404/410/5xx answer will not change with cookies; retrying it doubled every dead fetch.
    if (err && err.status && err.status !== 401 && err.status !== 403) throw err;
  }
  return await fetchLimited(url, accept, maxBytes, "include", "default");
}

function bufferToBase64(buf) {
  const bytes = new Uint8Array(buf);
  let bin = "";
  for (let i = 0; i < bytes.length; i += 8192) {
    bin += String.fromCharCode(...bytes.subarray(i, i + 8192));
  }
  return btoa(bin);
}

async function handleCompileCss(msg) {
  const { url, settings, osPrefersDark, extVars, extRoles, varHash } = msg;
  const tokens = E.computeTokens(settings);
  const cacheKey = `css|${url}|${tokens.cacheKey}|${osPrefersDark ? 1 : 0}|${varHash || "0"}`;
  const cached = lruGet(cacheKey);
  if (cached) {
    // Negative entry: a stylesheet that failed recently. Serve the failure without re-fetching;
    // content.js retries on every sync otherwise (measured: 2 fetches per message, unbounded).
    if (cached.__neg) {
      if (Date.now() - cached.t < 60000) return { ok: false };
    } else {
      return { ok: true, ...cached };
    }
  }

  return dedupe(cacheKey, async () => {
    try {
      const { bytes } = await fetchResponse(url, "text/css,*/*;q=0.1", MAX_SINGLE_CSS_RAW);
      const rawCss = new TextDecoder().decode(bytes);
      if (!rawCss || rawCss.length * 2 > MAX_SINGLE_CSS_RAW) {
        return { ok: false };
      }
      const compiled = E.compileCssText(rawCss, url, settings, Boolean(osPrefersDark), extVars || null, extRoles || null);
      // Estimate memory bytes of compact result (rawCss is freed immediately after return!)
      const estBytes = (compiled.css.length * 2) + (compiled.usedVars.length * 40) + (compiled.svgUrls.length * 160) + 512;
      lruSet(cacheKey, compiled, estBytes);
      return { ok: true, ...compiled };
    } catch {
      lruSet(cacheKey, { __neg: true, t: Date.now() }, 64);
      return { ok: false };
    }
  });
}

async function handleRewriteSvg(msg) {
  const { url, settings } = msg;
  const asBg = Boolean(msg.asBg);
  const protectLight = Boolean(msg.protectLight);
  const tokens = E.computeTokens(settings);
  const cacheKey = `svg|${url}|${tokens.fgHex}|${tokens.wellHex}|${asBg ? 1 : 0}|${protectLight ? 1 : 0}`;
  const cached = lruGet(cacheKey);
  if (cached !== undefined) return { ok: true, dataUri: cached };

  return dedupe(cacheKey, async () => {
    const { bytes } = await fetchResponse(url, "image/svg+xml,text/xml,*/*;q=0.1", MAX_SINGLE_SVG_RAW);
    const xml = new TextDecoder().decode(bytes);
    if (!xml || xml.length * 2 > MAX_SINGLE_SVG_RAW) {
      lruSet(cacheKey, null, 64);
      return { ok: true, dataUri: null };
    }
    const dataUri = E.rewriteSvgXml(xml, tokens, asBg, protectLight);
    lruSet(cacheKey, dataUri, dataUri ? dataUri.length * 2 : 64);
    return { ok: true, dataUri };
  });
}

// Completely off-thread raster wordmark/icon rescue via createImageBitmap + OffscreenCanvas (0 ms tab lag!)
async function handleRewriteImg(msg) {
  const { url, settings } = msg;
  const bgIcon = msg.mode === "bgIcon"; // CSS background / <img>-background icon (1:1, never resampled)
  const tokens = E.computeTokens(settings);
  const cacheKey = `${bgIcon ? "bgi" : "img"}|${url}|${tokens.fgHex}`;
  const cached = lruGet(cacheKey);
  if (cached !== undefined) return { ok: true, dataUri: cached };

  return dedupe(cacheKey, async () => {
    const { headers, bytes } = await fetchResponse(url, "image/*,*/*;q=0.1", MAX_SINGLE_IMG_RAW);
    const mime = (headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    if (!bytes || bytes.byteLength === 0 || bytes.byteLength > MAX_SINGLE_IMG_RAW) {
      lruSet(cacheKey, null, 64);
      return { ok: true, dataUri: null };
    }

    // Extensionless SVG URL served as image/svg+xml
    if (mime === "image/svg+xml" || /\.svg(?:$|[?#])/i.test(url)) {
      const xml = new TextDecoder().decode(bytes);
      const dataUri = E.rewriteSvgXml(xml, tokens);
      lruSet(cacheKey, dataUri, dataUri ? dataUri.length * 2 : 64);
      return { ok: true, dataUri };
    }

    // Fast skip JPEG (cannot have alpha transparency -> never a cutout logo/icon!)
    if (mime === "image/jpeg" || mime === "image/jpg") {
      lruSet(cacheKey, null, 64);
      return { ok: true, dataUri: null };
    }

    if (typeof createImageBitmap !== "function" || typeof OffscreenCanvas !== "function") {
      return { ok: false };
    }

    const blob = new Blob([bytes], { type: mime || "image/png" });
    let bmp;
    try {
      bmp = await createImageBitmap(blob);
    } catch {
      lruSet(cacheKey, null, 64);
      return { ok: true, dataUri: null };
    }

    try {
      if (bgIcon) {
        // Background icons keep their exact pixel box (background-position/size must not shift).
        // Sprites, tiles and anything photo-sized are rejected outright.
        if (bmp.width < 8 || bmp.height < 8 || bmp.width > 128 || bmp.height > 128) {
          lruSet(cacheKey, null, 64);
          return { ok: true, dataUri: null };
        }
        const canvas = new OffscreenCanvas(bmp.width, bmp.height);
        const ctx = canvas.getContext("2d", { willReadFrequently: true });
        ctx.drawImage(bmp, 0, 0);
        const imgData = ctx.getImageData(0, 0, bmp.width, bmp.height);
        if (!E.rewriteDarkIconRgbaPixels(imgData.data, bmp.width, bmp.height, tokens)) {
          lruSet(cacheKey, null, 64);
          return { ok: true, dataUri: null };
        }
        ctx.putImageData(imgData, 0, 0);
        const outBlob = await canvas.convertToBlob({ type: "image/png" });
        const outBuf = await outBlob.arrayBuffer();
        const dataUri = `data:image/png;base64,${bufferToBase64(outBuf)}`;
        lruSet(cacheKey, dataUri, dataUri.length * 2);
        return { ok: true, dataUri };
      }
      const w = E.clamp(bmp.width, 10, 320);
      const h = E.clamp(bmp.height, 10, 96);
      // Skip large photos decoded from small img boxes
      if (bmp.width > 900 || bmp.height > 400) {
        lruSet(cacheKey, null, 64);
        return { ok: true, dataUri: null };
      }
      const canvas = new OffscreenCanvas(w, h);
      const ctx = canvas.getContext("2d", { willReadFrequently: true });
      ctx.drawImage(bmp, 0, 0, w, h);
      const imgData = ctx.getImageData(0, 0, w, h);
      const changed = E.rewriteCutoutRgbaPixels(imgData.data, w, h, tokens);
      if (!changed) {
        if (E.isOpaqueWhitePlate(imgData.data, w, h)) {
          lruSet(cacheKey, "!inv", 16);
          return { ok: true, dataUri: "!inv" };
        }
        lruSet(cacheKey, null, 64);
        return { ok: true, dataUri: null };
      }
      ctx.putImageData(imgData, 0, 0);
      const outBlob = await canvas.convertToBlob({ type: "image/png" });
      const outBuf = await outBlob.arrayBuffer();
      const dataUri = `data:image/png;base64,${bufferToBase64(outBuf)}`;
      lruSet(cacheKey, dataUri, dataUri.length * 2);
      return { ok: true, dataUri };
    } finally {
      bmp.close();
    }
  });
}

function updateBadge(tabId, state) {
  if (!tabId) return;
  let text = "";
  let color = "#3b82f6";
  if (!state || !state.active) {
    if (state && state.reason === "native_dark") {
      text = "OTO";
      color = "#3b4252";
    } else if (state && (state.reason === "site_off" || state.reason === "global_off")) {
      text = "KAP";
      color = "#4b5263";
    }
  }
  chrome.action.setBadgeText({ tabId, text }, () => void chrome.runtime.lastError);
  if (text) {
    chrome.action.setBadgeBackgroundColor({ tabId, color }, () => void chrome.runtime.lastError);
  }
}

chrome.commands.onCommand.addListener((command) => {
  if (command !== "toggle-site") return;
  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    const tab = tabs && tabs[0];
    if (!tab || !tab.id) return;
    chrome.tabs.sendMessage(tab.id, { type: "TOGGLE_SITE" }, { frameId: 0 }, () => {
      void chrome.runtime.lastError;
    });
  });
});

// Tabs that were already open when the extension was installed/updated (or reloaded during
// development) never got the content script. They stayed paper-white until a manual refresh,
// which is exactly the "sometimes a page opens like this" report. Ping the frame; only inject
// when nothing answers, and content.js has its own per-frame boot guard against double runs.
function reinjectOpenTabs() {
  chrome.tabs.query({ url: ["http://*/*", "https://*/*"] }, (tabs) => {
    if (chrome.runtime.lastError || !tabs) return;
    for (const tab of tabs) {
      if (!tab.id || tab.discarded || tab.status === "unloaded") continue;
      const tabId = tab.id;
      try {
        chrome.tabs.sendMessage(tabId, { type: "GET_STATE" }, { frameId: 0 }, (resp) => {
          void chrome.runtime.lastError;
          if (resp) return;
          chrome.scripting.executeScript({
            target: { tabId, allFrames: true },
            files: ["engine.js", "content.js"]
          }, () => void chrome.runtime.lastError);
        });
      } catch { /* tab vanished */ }
    }
  });
}

// Decorative background textures: a semi-transparent white pattern (bg-saydam-beyaz.png)
// painted over a dark surface reads as a milky gray band. Sample the bitmap 16x16 and
// report coverage + mean luminance so content.js can drop the pure white veils.
async function handleImageStats(msg) {
  const cacheKey = "istat:" + msg.url;
  const hit = lruGet(cacheKey);
  if (hit !== undefined) return hit;
  try {
    // Same bounded, timed read as fetchResponse: a chunked/no-length body is aborted at
    // the limit instead of being buffered whole by res.blob() (measured: 4 MB pulled down
    // before the size check ran).
    const { headers, bytes } = await fetchLimited(msg.url, null, 1_500_000, "omit", "force-cache");
    const blob = new Blob([bytes], { type: headers.get("content-type") || "" });
    const bmp = await createImageBitmap(blob);
    const bw = bmp.width || 0, bh = bmp.height || 0;
    const S = 16;
    const cv = new OffscreenCanvas(S, S);
    const c2d = cv.getContext("2d", { willReadFrequently: true });
    c2d.drawImage(bmp, 0, 0, S, S);
    if (bmp.close) bmp.close();
    const d = c2d.getImageData(0, 0, S, S).data;
    let sr = 0, sg = 0, sb = 0, sa = 0;
    const n = d.length / 4;
    for (let i = 0; i < d.length; i += 4) {
      const al = d[i + 3] / 255;
      sr += d[i] * al; sg += d[i + 1] * al; sb += d[i + 2] * al; sa += al;
    }
    const cov = sa / n;
    const out = cov < 0.01
      ? { ok: true, cov: 0, lum: 1, w: bw, h: bh }
      : { ok: true, cov: +cov.toFixed(3), lum: +(((0.2126 * sr + 0.7152 * sg + 0.0722 * sb) / sa) / 255).toFixed(3), w: bw, h: bh };
    lruSet(cacheKey, out, 96);
    return out;
  } catch (err) {
    return err && err.message === "TOO_LARGE" ? { ok: false, tooLarge: true } : { ok: false };
  }
}

chrome.runtime.onInstalled.addListener(() => {
  setTimeout(reinjectOpenTabs, 900);
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || !msg.type) return;

  if (msg.type === "REPORT_STATE") {
    if (sender && sender.tab && sender.tab.id && (!sender.frameId || sender.frameId === 0)) {
      updateBadge(sender.tab.id, msg.state);
    }
    sendResponse({ ok: true });
    return;
  }

  if (typeof msg.url !== "string" || !/^https?:\/\//i.test(msg.url)) return;

  if (msg.type === "COMPILE_CSS") {
    handleCompileCss(msg).then(sendResponse).catch(() => sendResponse({ ok: false }));
    return true;
  }
  if (msg.type === "REWRITE_SVG") {
    handleRewriteSvg(msg).then(sendResponse).catch(() => sendResponse({ ok: false }));
    return true;
  }
  if (msg.type === "REWRITE_IMG") {
    handleRewriteImg(msg).then(sendResponse).catch(() => sendResponse({ ok: false }));
    return true;
  }
  if (msg.type === "IMAGE_STATS") {
    handleImageStats(msg).then(sendResponse).catch(() => sendResponse({ ok: false }));
    return true;
  }
});
