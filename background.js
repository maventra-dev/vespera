// background.js — Vespera Service Worker
"use strict";

const cssCache = new Map();
const MAX_CACHE_ENTRIES = 80;
const MAX_CSS_BYTES = 2_000_000;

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

chrome.commands.onCommand.addListener((command) => {
  if (command !== "toggle-site") return;

  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    const tab = tabs && tabs[0];
    if (!tab || !tab.id) return;
    chrome.tabs.sendMessage(tab.id, { type: "TOGGLE_SITE" }, () => {
      void chrome.runtime.lastError;
    });
  });
});

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (!msg || !msg.type) return;

  if (msg.type === "REPORT_STATE") {
    if (sender && sender.tab && sender.tab.id) {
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
      sendResponse({ ok: true, css: cssCache.get(url) });
      return;
    }

    fetch(url, { credentials: "omit", cache: "force-cache" })
      .then((res) => (res.ok ? res.text() : Promise.reject(new Error("HTTP " + res.status))))
      .then((text) => {
        if (text.length > MAX_CSS_BYTES) {
          sendResponse({ ok: false });
          return;
        }
        if (cssCache.size >= MAX_CACHE_ENTRIES) {
          const firstKey = cssCache.keys().next().value;
          cssCache.delete(firstKey);
        }
        cssCache.set(url, text);
        sendResponse({ ok: true, css: text });
      })
      .catch(() => {
        sendResponse({ ok: false });
      });

    return true;
  }
});
