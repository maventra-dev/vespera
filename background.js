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

  if ((msg.type === "FETCH_CSS" || msg.type === "FETCH_SVG") && typeof msg.url === "string") {
    const url = msg.url;
    if (!url.startsWith("http://") && !url.startsWith("https://")) {
      sendResponse({ ok: false });
      return;
    }

    const isSvg = msg.type === "FETCH_SVG";
    const maxBytes = isSvg ? 130_000 : MAX_SINGLE_BYTES;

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
