// popup.js — Vespera Popup Controller
(() => {
  "use strict";

  const SCHEMA_VERSION = 5;
  const DEFAULT_LANG = (navigator.language || "").toLowerCase().startsWith("tr") ? "tr" : "en";

  const I18N = {
    tr: {
      subTitle: "Göz Dostu · %100 ClearType",
      scopeSite: "Sadece bu site",
      scopeGlobal: "Genel varsayılan",
      engineLabel: "Karartma Motoru",
      mSmartTitle: "Doğal Koyu",
      mSmartDesc: "Yumuşak mat · Göz dostu",
      mOledTitle: "OLED Siyah",
      mOledDesc: "Derin zemin · Yumuşak kart",
      mPaletteTitle: "Sade Palet",
      mPaletteDesc: "Statik CSS",
      mFilterTitle: "GPU Filtre",
      mFilterDesc: "WebGL / Yedek",
      bgToneLabel: "Zemin Tonu (Koyu ↔ Açık)",
      fgToneLabel: "Yazı Yumuşaklığı / Parlaklık",
      warmthLabel: "Sıcaklık (Mavi Işık Kalkanı)",
      dimImagesLabel: "Parlak ürün/sayfa görsellerini yumuşat",
      crispFontsLabel: "İnce harf yumuşatma (2K/4K ekranlar)",
      protectMediaLabel: "Görsel ve videoları koru (Filtre)",
      protectCanvasLabel: "Canvas ters çevirmeyi kapat (Filtre)",
      autoSkipLabel: "Zaten koyu siteleri otomatik atla",
      whitelistLabel: "Sadece seçtiğim sitelerde çalış",
      shortcutLabel: "Kısayol:",
      resetBtn: "Sıfırla",
      unsupportedHost: "Desteklenmeyen sekme",
      unsupportedDesc: "Sadece web sayfalarında çalışır",
      offShort: "Kapalı",
      disableOnSite: "Bu Sitede Kapat",
      enableOnSite: "Bu Sitede Aç",
      forceOnSite: "Yine de Zorla",
      needsReload: "Aktif olması için sayfayı yenile (F5)",
      stGlobalOff: "Eklenti genel olarak kapalı",
      stSiteOff: "Bu site için kapatıldı",
      stNotWhitelisted: "Seçili siteler listesinde değil",
      stNativeDark: "Site zaten koyu (otomatik atlandı)",
      stSmart: "Aktif · Doğal Koyu (Göz Dostu)",
      stOled: "Aktif · OLED Siyah (%100 ClearType)",
      stPalette: "Aktif · Sade Palet",
      stFilter: "Aktif · GPU Filtre"
    },
    en: {
      subTitle: "Eye Comfort · 100% ClearType",
      scopeSite: "This site only",
      scopeGlobal: "Global default",
      engineLabel: "Rendering Engine",
      mSmartTitle: "Natural Matte",
      mSmartDesc: "Soft graphite · Eye care",
      mOledTitle: "OLED Pitch",
      mOledDesc: "True dark · Elevated cards",
      mPaletteTitle: "Static Palette",
      mPaletteDesc: "Pure CSS",
      mFilterTitle: "GPU Invert",
      mFilterDesc: "WebGL / Fallback",
      bgToneLabel: "Surface Tone (Dark ↔ Soft)",
      fgToneLabel: "Text Softness / Brightness",
      warmthLabel: "Warmth (Blue-Light Shield)",
      dimImagesLabel: "Soften bright product/page images",
      crispFontsLabel: "Subtle font smoothing (2K/4K HiDPI)",
      protectMediaLabel: "Preserve images & video (Filter)",
      protectCanvasLabel: "Skip canvas inversion (Filter)",
      autoSkipLabel: "Auto-skip natively dark sites",
      whitelistLabel: "Only run on enabled sites",
      shortcutLabel: "Shortcut:",
      resetBtn: "Reset",
      unsupportedHost: "Unsupported tab",
      unsupportedDesc: "Works on http/https pages only",
      offShort: "Off",
      disableOnSite: "Disable on Site",
      enableOnSite: "Enable on Site",
      forceOnSite: "Force Dark",
      needsReload: "Reload page once to activate (F5)",
      stGlobalOff: "Disabled globally",
      stSiteOff: "Disabled for this site",
      stNotWhitelisted: "Not in enabled site list",
      stNativeDark: "Already dark (auto-skipped)",
      stSmart: "Active · Natural Matte (Eye Comfort)",
      stOled: "Active · OLED Pitch (ClearType)",
      stPalette: "Active · Static Palette",
      stFilter: "Active · GPU Invert"
    }
  };

  const DEFAULTS = {
    schemaVersion: SCHEMA_VERSION,
    uiLang: DEFAULT_LANG,
    globalEnabled: true,
    listMode: "all",
    autoSkipDark: true,
    defaults: {
      mode: "smart",
      bgTone: 0,
      fgTone: 79,
      warmth: 5,
      dimImages: true,
      crispFonts: false,
      protectMedia: true,
      protectCanvas: false
    },
    sites: {}
  };

  const els = {
    statusDot: document.getElementById("statusDot"),
    subTitle: document.getElementById("subTitle"),
    langBtn: document.getElementById("langBtn"),
    globalToggle: document.getElementById("globalToggle"),
    siteHost: document.getElementById("siteHost"),
    siteStatus: document.getElementById("siteStatus"),
    siteToggleBtn: document.getElementById("siteToggleBtn"),
    scopeSiteBtn: document.getElementById("scopeSiteBtn"),
    scopeGlobalBtn: document.getElementById("scopeGlobalBtn"),
    engineLabel: document.getElementById("engineLabel"),
    mSmartTitle: document.getElementById("mSmartTitle"),
    mSmartDesc: document.getElementById("mSmartDesc"),
    mOledTitle: document.getElementById("mOledTitle"),
    mOledDesc: document.getElementById("mOledDesc"),
    mPaletteTitle: document.getElementById("mPaletteTitle"),
    mPaletteDesc: document.getElementById("mPaletteDesc"),
    mFilterTitle: document.getElementById("mFilterTitle"),
    mFilterDesc: document.getElementById("mFilterDesc"),
    modeBtns: Array.from(document.querySelectorAll(".mode-btn")),
    slidersPanel: document.getElementById("slidersPanel"),
    bgToneLabel: document.getElementById("bgToneLabel"),
    bgToneRange: document.getElementById("bgToneRange"),
    bgToneVal: document.getElementById("bgToneVal"),
    fgToneLabel: document.getElementById("fgToneLabel"),
    fgToneRange: document.getElementById("fgToneRange"),
    fgToneVal: document.getElementById("fgToneVal"),
    warmthLabel: document.getElementById("warmthLabel"),
    warmthRange: document.getElementById("warmthRange"),
    warmthVal: document.getElementById("warmthVal"),
    dimImagesRow: document.getElementById("dimImagesRow"),
    dimImagesLabel: document.getElementById("dimImagesLabel"),
    dimImagesCheck: document.getElementById("dimImagesCheck"),
    crispFontsRow: document.getElementById("crispFontsRow"),
    crispFontsLabel: document.getElementById("crispFontsLabel"),
    crispFontsCheck: document.getElementById("crispFontsCheck"),
    protectMediaRow: document.getElementById("protectMediaRow"),
    protectMediaLabel: document.getElementById("protectMediaLabel"),
    protectCanvasRow: document.getElementById("protectCanvasRow"),
    protectCanvasLabel: document.getElementById("protectCanvasLabel"),
    protectMediaCheck: document.getElementById("protectMediaCheck"),
    protectCanvasCheck: document.getElementById("protectCanvasCheck"),
    autoSkipLabel: document.getElementById("autoSkipLabel"),
    autoSkipDarkCheck: document.getElementById("autoSkipDarkCheck"),
    whitelistLabel: document.getElementById("whitelistLabel"),
    whitelistModeCheck: document.getElementById("whitelistModeCheck"),
    shortcutLabel: document.getElementById("shortcutLabel"),
    resetBtn: document.getElementById("resetBtn")
  };

  let config = structuredClone(DEFAULTS);
  let activeHost = "";
  let activeTabId = null;
  let tabState = null;
  let needsReload = false;
  let editScope = "site";

  function t() {
    return I18N[config.uiLang === "en" ? "en" : "tr"];
  }

  function isWebUrl(url) {
    return typeof url === "string" && (url.startsWith("http://") || url.startsWith("https://"));
  }

  function getTargetSettings() {
    const base = { ...DEFAULTS.defaults, ...(config.defaults || {}) };
    if (editScope === "site" && activeHost && config.sites && config.sites[activeHost]) {
      return { ...base, ...config.sites[activeHost] };
    }
    return base;
  }

  function computeEffectiveSiteActive() {
    if (!activeHost) return { active: false, reason: "unsupported" };
    if (tabState && typeof tabState.active === "boolean") {
      return { active: tabState.active, reason: tabState.reason };
    }
    if (!config.globalEnabled) return { active: false, reason: "global_off" };
    const siteCfg = (config.sites || {})[activeHost];
    if (siteCfg && siteCfg.enabled === false) return { active: false, reason: "site_off" };
    if (siteCfg && siteCfg.enabled === true) return { active: true, reason: "site_forced" };
    if (config.listMode === "whitelist") return { active: false, reason: "not_in_whitelist" };
    return { active: true, reason: "global_on" };
  }

  function statusTextFor(reason, active, mode) {
    const tr = t();
    if (needsReload) return tr.needsReload;
    switch (reason) {
      case "unsupported": return tr.unsupportedDesc;
      case "global_off": return tr.stGlobalOff;
      case "site_off": return tr.stSiteOff;
      case "not_in_whitelist": return tr.stNotWhitelisted;
      case "native_dark": return tr.stNativeDark;
      default: {
        if (!active) return tr.offShort;
        if (mode === "smart") return tr.stSmart;
        if (mode === "oled") return tr.stOled;
        if (mode === "palette") return tr.stPalette;
        return tr.stFilter;
      }
    }
  }

  function formatSigned(n) {
    return n > 0 ? `+${n}` : String(n);
  }

  function applyTranslations() {
    const tr = t();
    els.langBtn.textContent = (config.uiLang === "en" ? "EN" : "TR");
    els.subTitle.textContent = tr.subTitle;
    els.scopeSiteBtn.textContent = tr.scopeSite;
    els.scopeGlobalBtn.textContent = tr.scopeGlobal;
    els.engineLabel.textContent = tr.engineLabel;
    els.mSmartTitle.textContent = tr.mSmartTitle;
    els.mSmartDesc.textContent = tr.mSmartDesc;
    els.mOledTitle.textContent = tr.mOledTitle;
    els.mOledDesc.textContent = tr.mOledDesc;
    els.mPaletteTitle.textContent = tr.mPaletteTitle;
    els.mPaletteDesc.textContent = tr.mPaletteDesc;
    els.mFilterTitle.textContent = tr.mFilterTitle;
    els.mFilterDesc.textContent = tr.mFilterDesc;
    els.bgToneLabel.textContent = tr.bgToneLabel;
    els.fgToneLabel.textContent = tr.fgToneLabel;
    els.warmthLabel.textContent = tr.warmthLabel;
    els.dimImagesLabel.textContent = tr.dimImagesLabel;
    els.crispFontsLabel.textContent = tr.crispFontsLabel;
    els.protectMediaLabel.textContent = tr.protectMediaLabel;
    els.protectCanvasLabel.textContent = tr.protectCanvasLabel;
    els.autoSkipLabel.textContent = tr.autoSkipLabel;
    els.whitelistLabel.textContent = tr.whitelistLabel;
    els.shortcutLabel.textContent = tr.shortcutLabel;
    els.resetBtn.textContent = tr.resetBtn;
  }

  function render() {
    applyTranslations();
    const tr = t();

    els.globalToggle.checked = Boolean(config.globalEnabled);
    els.autoSkipDarkCheck.checked = Boolean(config.autoSkipDark);
    els.whitelistModeCheck.checked = config.listMode === "whitelist";

    const s = getTargetSettings();

    if (!activeHost) {
      editScope = "global";
      els.scopeSiteBtn.disabled = true;
      els.siteToggleBtn.disabled = true;
      els.siteHost.textContent = tr.unsupportedHost;
      els.siteStatus.textContent = tr.unsupportedDesc;
      els.siteStatus.classList.remove("active");
      els.statusDot.classList.toggle("on", Boolean(config.globalEnabled));
      els.siteToggleBtn.textContent = tr.offShort;
      els.siteToggleBtn.classList.add("off");
    } else {
      els.scopeSiteBtn.disabled = false;
      els.siteToggleBtn.disabled = !config.globalEnabled;
      els.siteHost.textContent = activeHost;

      const st = computeEffectiveSiteActive();
      els.siteStatus.textContent = statusTextFor(st.reason, st.active, s.mode);
      els.siteStatus.classList.toggle("active", st.active && !needsReload);
      els.statusDot.classList.toggle("on", st.active && !needsReload);

      if (st.active) {
        els.siteToggleBtn.textContent = tr.disableOnSite;
        els.siteToggleBtn.classList.remove("off");
      } else {
        els.siteToggleBtn.textContent = st.reason === "native_dark" ? tr.forceOnSite : tr.enableOnSite;
        els.siteToggleBtn.classList.add("off");
      }
    }

    els.scopeSiteBtn.classList.toggle("active", editScope === "site");
    els.scopeGlobalBtn.classList.toggle("active", editScope === "global");

    for (const btn of els.modeBtns) {
      btn.classList.toggle("active", btn.dataset.mode === s.mode);
    }

    const isFilterMode = s.mode === "filter";
    els.slidersPanel.style.display = isFilterMode ? "none" : "flex";
    els.dimImagesRow.style.display = isFilterMode ? "none" : "flex";
    els.crispFontsRow.style.display = isFilterMode ? "none" : "flex";
    els.protectMediaRow.style.display = isFilterMode ? "flex" : "none";
    els.protectCanvasRow.style.display = isFilterMode ? "flex" : "none";

    els.bgToneRange.value = String(s.bgTone);
    els.bgToneVal.textContent = formatSigned(s.bgTone);

    els.fgToneRange.value = String(s.fgTone);
    els.fgToneVal.textContent = `${s.fgTone}%`;

    els.warmthRange.value = String(s.warmth);
    els.warmthVal.textContent = `${s.warmth}%`;

    els.dimImagesCheck.checked = s.dimImages !== false;
    els.crispFontsCheck.checked = Boolean(s.crispFonts);
    els.protectMediaCheck.checked = Boolean(s.protectMedia);
    els.protectCanvasCheck.checked = Boolean(s.protectCanvas);
  }

  function pushConfigToTab() {
    if (!activeTabId || !activeHost) return;
    chrome.tabs.sendMessage(activeTabId, { type: "APPLY_CONFIG", config }, (res) => {
      if (chrome.runtime.lastError || !res) {
        needsReload = true;
        tabState = null;
      } else {
        needsReload = false;
        tabState = res;
      }
      render();
    });
  }

  function persist(partial) {
    config = { ...config, ...partial, schemaVersion: SCHEMA_VERSION };
    chrome.storage.local.set({ ...partial, schemaVersion: SCHEMA_VERSION });
    pushConfigToTab();
    render();
  }

  function updateVisualPatch(patch) {
    if (editScope === "site" && activeHost) {
      const sites = { ...(config.sites || {}) };
      const prev = sites[activeHost] ? { ...sites[activeHost] } : {};
      sites[activeHost] = { ...prev, ...patch };
      persist({ sites });
    } else {
      const defaults = { ...DEFAULTS.defaults, ...(config.defaults || {}), ...patch };
      persist({ defaults });
    }
  }

  function refreshTabState() {
    if (!activeTabId || !activeHost) return;
    chrome.tabs.sendMessage(activeTabId, { type: "GET_STATE" }, { frameId: 0 }, (res) => {
      if (chrome.runtime.lastError || !res) {
        needsReload = true;
        tabState = null;
      } else {
        needsReload = false;
        tabState = res;
      }
      render();
    });
  }

  els.langBtn.addEventListener("click", () => {
    const nextLang = config.uiLang === "en" ? "tr" : "en";
    config = { ...config, uiLang: nextLang };
    chrome.storage.local.set({ uiLang: nextLang });
    render();
  });

  els.globalToggle.addEventListener("change", () => {
    persist({ globalEnabled: els.globalToggle.checked });
  });

  els.siteToggleBtn.addEventListener("click", () => {
    if (!activeHost) return;
    const st = computeEffectiveSiteActive();
    const sites = { ...(config.sites || {}) };
    const prev = sites[activeHost] ? { ...sites[activeHost] } : {};
    prev.enabled = !st.active;
    sites[activeHost] = prev;
    persist({ sites });
  });

  els.scopeSiteBtn.addEventListener("click", () => {
    if (!activeHost) return;
    editScope = "site";
    render();
  });

  els.scopeGlobalBtn.addEventListener("click", () => {
    editScope = "global";
    render();
  });

  for (const btn of els.modeBtns) {
    btn.addEventListener("click", () => {
      updateVisualPatch({ mode: btn.dataset.mode });
    });
  }

  els.bgToneRange.addEventListener("input", () => {
    const val = Number(els.bgToneRange.value);
    els.bgToneVal.textContent = formatSigned(val);
    updateVisualPatch({ bgTone: val });
  });

  els.fgToneRange.addEventListener("input", () => {
    const val = Number(els.fgToneRange.value);
    els.fgToneVal.textContent = `${val}%`;
    updateVisualPatch({ fgTone: val });
  });

  els.warmthRange.addEventListener("input", () => {
    const val = Number(els.warmthRange.value);
    els.warmthVal.textContent = `${val}%`;
    updateVisualPatch({ warmth: val });
  });

  els.dimImagesCheck.addEventListener("change", () => {
    updateVisualPatch({ dimImages: els.dimImagesCheck.checked });
  });

  els.crispFontsCheck.addEventListener("change", () => {
    updateVisualPatch({ crispFonts: els.crispFontsCheck.checked });
  });

  els.protectMediaCheck.addEventListener("change", () => {
    updateVisualPatch({ protectMedia: els.protectMediaCheck.checked });
  });

  els.protectCanvasCheck.addEventListener("change", () => {
    updateVisualPatch({ protectCanvas: els.protectCanvasCheck.checked });
  });

  els.autoSkipDarkCheck.addEventListener("change", () => {
    persist({ autoSkipDark: els.autoSkipDarkCheck.checked });
  });

  els.whitelistModeCheck.addEventListener("change", () => {
    persist({ listMode: els.whitelistModeCheck.checked ? "whitelist" : "all" });
  });

  els.resetBtn.addEventListener("click", () => {
    if (editScope === "site" && activeHost) {
      const sites = { ...(config.sites || {}) };
      delete sites[activeHost];
      persist({ sites });
    } else {
      persist({ defaults: { ...DEFAULTS.defaults } });
    }
  });

  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    const tab = tabs && tabs[0];
    if (tab && isWebUrl(tab.url)) {
      activeTabId = tab.id;
      try {
        activeHost = new URL(tab.url).hostname;
      } catch {
        activeHost = "";
      }
    }

    chrome.storage.local.get(null, (stored) => {
      const raw = stored && Object.keys(stored).length ? stored : DEFAULTS;
      if ((raw.schemaVersion || 1) < SCHEMA_VERSION) {
        // Migrate to v4 eye-comfort defaults while preserving manual per-site enabled/disabled toggles
        const cleanedSites = {};
        for (const [host, s] of Object.entries(raw.sites || {})) {
          if (!s || typeof s !== "object") continue;
          if (typeof s.enabled === "boolean") {
            cleanedSites[host] = { enabled: s.enabled };
          }
        }
        config = {
          ...DEFAULTS,
          uiLang: raw.uiLang || DEFAULT_LANG,
          globalEnabled: raw.globalEnabled ?? true,
          listMode: raw.listMode || "all",
          autoSkipDark: raw.autoSkipDark ?? true,
          schemaVersion: SCHEMA_VERSION,
          defaults: { ...DEFAULTS.defaults },
          sites: cleanedSites
        };
        chrome.storage.local.set(config);
      } else {
        config = {
          ...DEFAULTS,
          ...raw,
          uiLang: raw.uiLang || DEFAULT_LANG,
          defaults: { ...DEFAULTS.defaults, ...(raw.defaults || {}) },
          sites: raw.sites || {}
        };
      }
      render();
      refreshTabState();
    });
  });
})();
