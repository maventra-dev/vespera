// background.js — Vespera Service Worker (Low-Memory LRU)
"use strict";

const cssCache = new Map(); // url -> { css, bytes }
const MAX_CACHE_ENTRIES = 35;
const MAX_CSS_BYTES = 5_000_000;
const MAX_TOTAL_CACHE_BYTES = 10_000_000; // Strict ~10 MB total RAM ceiling across all tabs
let totalCachedBytes = 0;

function cacheStylesheet(url, text) {
  const bytes = text.length * 2;
  if (bytes > MAX_CSS_BYTES || bytes > MAX_TOTAL_CACHE_BYTES) return;

  if (cssCache.has(url)) {
    totalCachedBytes -= cssCache.get(url).bytes;
    cssCache.delete(url);
  }

  while (cssCache.size >= MAX_CACHE_ENTRIES || (totalCachedBytes + bytes > MAX_TOTAL_CACHE_BYTES && cssCache.size > 0)) {
    const oldestKey = cssCache.keys().next().value;
    const oldest = cssCache.get(oldestKey);
    totalCachedBytes -= oldest ? oldest.bytes : 0;
    cssCache.delete(oldestKey);
  }

  cssCache.set(url, { css: text, bytes });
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

async function fetchStylesheetText(url) {
  const headers = { Accept: "text/css,*/*;q=0.1" };
  try {
    const res = await fetch(url, { credentials: "omit", cache: "force-cache", headers });
    if (res.ok) return await res.text();
  } catch {
    // Retry below with credentials included for cookie/CDN-gated assets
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

  if (msg.type === "FETCH_CSS" && typeof msg.url === "string") {
    const url = msg.url;
    if (!url.startsWith("http://") && !url.startsWith("https://")) {
      sendResponse({ ok: false });
      return;
    }

    if (cssCache.has(url)) {
      const hit = cssCache.get(url);
      // Refresh LRU order
      cssCache.delete(url);
      cssCache.set(url, hit);
      sendResponse({ ok: true, css: hit.css });
      return;
    }

    fetchStylesheetText(url)
      .then((text) => {
        if (typeof text !== "string" || text.length * 2 > MAX_CSS_BYTES) {
          sendResponse({ ok: false });
          return;
        }
        cacheStylesheet(url, text);
        sendResponse({ ok: true, css: text });
      })
      .catch(() => {
        sendResponse({ ok: false });
      });

    return true;
  }
});
