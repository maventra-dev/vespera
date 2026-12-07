// background.js — Vespera Service Worker (Ultra-Low Memory LRU)
"use strict";

const assetCache = new Map(); // url -> { text, bytes }
const MAX_CACHE_ENTRIES = 45;
const MAX_SINGLE_BYTES = 5_000_000;
const MAX_TOTAL_CACHE_BYTES = 8_000_000; // Strict ~8 MB total RAM ceiling
let totalCachedBytes = 0;

function putCache(url, text) {
  const bytes = text.length * 2;
  if (bytes > MAX_SINGLE_BYTES || bytes > MAX_TOTAL_CACHE_BYTES) return;

  if (assetCache.has(url)) {
    totalCachedBytes -= assetCache.get(url).bytes;
    assetCache.delete(url);
  }

  while (assetCache.size >= MAX_CACHE_ENTRIES || (totalCachedBytes + bytes > MAX_TOTAL_CACHE_BYTES && assetCache.size > 0)) {
    const oldestKey = assetCache.keys().next().value;
    const oldest = assetCache.get(oldestKey);
    totalCachedBytes -= oldest ? oldest.bytes : 0;
    assetCache.delete(oldestKey);
  }

  assetCache.set(url, { text, bytes });
  totalCachedBytes += bytes;
}

function updateBadge(tabId, state) {
  if (!tabId) return;
  let text = "";
  let color = "#2f81f7";

  if (!state || !state.active) {
    if (state && state.reason === "native_dark") {
      text = "OTO";
      color = "#3b4354";
    } else if (state && (state.reason === "site_off" || state.reason === "global_off")) {
      text = "KAP";
      color = "#4b5366";
    }
  }

  chrome.action.setBadgeText({ tabId, text }, () => void chrome.runtime.lastError);
  if (text) {
    chrome.action.setBadgeBackgroundColor({ tabId, color }, () => void chrome.runtime.lastError);
  }
}

async function fetchTextAsset(url, isSvg) {
  const headers = {
    Accept: isSvg ? "image/svg+xml,text/xml,*/*;q=0.1" : "text/css,*/*;q=0.1"
  };
  try {
    const res = await fetch(url, { credentials: "omit", cache: "force-cache", headers });
    if (res.ok) return await res.text();
  } catch {
    // Fallback with credentials for cookie-gated CDN assets
  }
  const retryRes = await fetch(url, { credentials: "include", cache: "default", headers });
  if (!retryRes.ok) throw new Error("HTTP " + retryRes.status);
  return await retryRes.text();
}

async function fetchBinaryAsDataUri(url, maxBytes) {
  const tryFetch = async (creds, cacheMode) => {
    const res = await fetch(url, { credentials: creds, cache: cacheMode });
    if (!res.ok) throw new Error("HTTP " + res.status);
    const lenHdr = Number(res.headers.get("content-length") || 0);
    if (lenHdr > maxBytes) throw new Error("TOO_LARGE");
    const mimeRaw = (res.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
    const buf = await res.arrayBuffer();
    if (!buf || buf.byteLength === 0 || buf.byteLength > maxBytes) throw new Error("TOO_LARGE");
    const mime = mimeRaw && mimeRaw.startsWith("image/")
      ? mimeRaw
      : (/\.svg(?:$|[?#])/i.test(url) ? "image/svg+xml" : /\.webp(?:$|[?#])/i.test(url) ? "image/webp" : "image/png");
    const bytes = new Uint8Array(buf);
    let bin = "";
    for (let i = 0; i < bytes.length; i += 8192) {
      bin += String.fromCharCode(...bytes.subarray(i, i + 8192));
    }
    return `data:${mime};base64,${btoa(bin)}`;
  };

  try {
    return await tryFetch("omit", "force-cache");
  } catch (err) {
    if (err && err.message === "TOO_LARGE") throw err;
  }
  return await tryFetch("include", "default");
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

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || !msg.type) return;

  if (msg.type === "REPORT_STATE") {
    if (sender && sender.tab && sender.tab.id && (!sender.frameId || sender.frameId === 0)) {
      updateBadge(sender.tab.id, msg.state);
    }
    sendResponse({ ok: true });
    return;
  }

  if (msg.type === "FETCH_IMG" && typeof msg.url === "string") {
    const url = msg.url;
    if (!url.startsWith("http://") && !url.startsWith("https://")) {
      sendResponse({ ok: false });
      return;
    }
    const cacheKey = `img|${url}`;
    if (assetCache.has(cacheKey)) {
      const hit = assetCache.get(cacheKey);
      assetCache.delete(cacheKey);
      assetCache.set(cacheKey, hit);
      sendResponse({ ok: true, dataUri: hit.text });
      return;
    }
    fetchBinaryAsDataUri(url, 115_000)
      .then((dataUri) => {
        putCache(cacheKey, dataUri);
        sendResponse({ ok: true, dataUri });
      })
      .catch(() => {
        sendResponse({ ok: false });
      });
    return true;
  }

  if ((msg.type === "FETCH_CSS" || msg.type === "FETCH_SVG") && typeof msg.url === "string") {
    const url = msg.url;
    if (!url.startsWith("http://") && !url.startsWith("https://")) {
      sendResponse({ ok: false });
      return;
    }

    const isSvg = msg.type === "FETCH_SVG";
    const maxBytes = isSvg ? 260_000 : MAX_SINGLE_BYTES;

    if (assetCache.has(url)) {
      const hit = assetCache.get(url);
      assetCache.delete(url);
      assetCache.set(url, hit);
      sendResponse({ ok: true, css: hit.text, text: hit.text });
      return;
    }

    fetchTextAsset(url, isSvg)
      .then((text) => {
        if (typeof text !== "string" || text.length * 2 > maxBytes) {
          sendResponse({ ok: false });
          return;
        }
        putCache(url, text);
        sendResponse({ ok: true, css: text, text });
      })
      .catch(() => {
        sendResponse({ ok: false });
      });

    return true;
  }
});
