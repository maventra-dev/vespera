// popup.js - Vespera v4.4.8 Popup Controller
(() => {
  "use strict";

  const E = globalThis.__VesperaEngine;
  const DEFAULT_LANG = (navigator.language || "").toLowerCase().startsWith("tr") ? "tr" : "en";

  const I18N = {
    tr: {
      subTitle: "OKLCH · %100 ClearType",
      scopeSite: "Sadece bu site",
      scopeGlobal: "Genel varsayılan",
      engineLabel: "Karartma Motoru",
      mSmartTitle: "Doğal Koyu",
      mSmartDesc: "OKLCH mat · Göz dostu",
      mOledTitle: "OLED Siyah",
      mOledDesc: "Derin zemin · Katmanlı kart",
      mPaletteTitle: "Sade Palet",
      mPaletteDesc: "Statik CSS",
      mFilterTitle: "GPU Filtre",
      mFilterDesc: "WebGL / Yedek",
      bgToneLabel: "Zemin Tonu (Koyu ↔ Açık)",
      fgToneLabel: "Yazı Parlaklığı",
      warmthLabel: "Sıcaklık (Mavi Işık)",
      dimImagesLabel: "Parlak görselleri yumuşat",
      crispFontsLabel: "İnce font yumuşatma (2K/4K)",
      protectMediaLabel: "Görsel ve videoları koru (Filtre)",
      protectCanvasLabel: "Canvas ters çevirmeyi kapat (Filtre)",
      autoSkipLabel: "Zaten koyu siteleri otomatik atla",
      whitelistLabel: "Sadece seçili sitelerde çalış",
      shortcutLabel: "Kısayol:",
      resetBtn: "Sıfırla",
      globalToggleLabel: "Genel olarak aç/kapat",
      langBtnLabel: "Dili değiştir (English)",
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
      stSmart: "Aktif · Doğal Koyu (OKLCH)",
      stOled: "Aktif · OLED Siyah (OKLCH)",
      stPalette: "Aktif · Sade Palet",
      stFilter: "Aktif · GPU Filtre"
    },
    en: {
      subTitle: "OKLCH · 100% ClearType",
      scopeSite: "This site only",
      scopeGlobal: "Global default",
      engineLabel: "Rendering Engine",
      mSmartTitle: "Natural Matte",
      mSmartDesc: "OKLCH slate · Eye care",
      mOledTitle: "OLED Pitch",
      mOledDesc: "Deep dark · Layered cards",
      mPaletteTitle: "Static Palette",
      mPaletteDesc: "Pure CSS",
      mFilterTitle: "GPU Invert",
      mFilterDesc: "WebGL / Fallback",
      bgToneLabel: "Surface Tone (Dark ↔ Soft)",
      fgToneLabel: "Text Brightness",
      warmthLabel: "Warmth (Blue Light)",
      dimImagesLabel: "Soften bright images",
      crispFontsLabel: "Subtle font smoothing (2K/4K)",
      protectMediaLabel: "Preserve images & video (Filter)",
      protectCanvasLabel: "Skip canvas inversion (Filter)",
      autoSkipLabel: "Auto-skip natively dark sites",
      whitelistLabel: "Only run on enabled sites",
      shortcutLabel: "Shortcut:",
      resetBtn: "Reset",
      globalToggleLabel: "Enable globally",
      langBtnLabel: "Switch language (Türkçe)",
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
      stSmart: "Active · Natural Matte (OKLCH)",
      stOled: "Active · OLED Pitch (OKLCH)",
      stPalette: "Active · Static Palette",
      stFilter: "Active · GPU Invert"
    }
  };

  const $ = (id) => document.getElementById(id);
  const modeBtns = Array.from(document.querySelectorAll(".mode-btn"));

  let config = { ...E.migrateConfig(null), uiLang: DEFAULT_LANG };
  let activeHost = "";
  let activeTabId = null;
  let tabState = null;
  let needsReload = false;
  let editScope = "site";
  let liveTimer = 0;
  let pendingCommit = null;

  const setText = (el, v) => { if (el && el.textContent !== v) el.textContent = v; };

  const t = () => I18N[config.uiLang === "en" ? "en" : "tr"];
  const isWeb = (u) => typeof u === "string" && /^https?:\/\//i.test(u);

  function targetSettings() {
    const base = { ...E.DEFAULTS.defaults, ...(config.defaults || {}) };
    if (editScope === "site" && activeHost && config.sites[activeHost]) {
      return { ...base, ...config.sites[activeHost] };
    }
    return base;
  }

  function siteActiveInfo() {
    if (!activeHost) return { active: false, reason: "unsupported" };
    if (tabState && typeof tabState.active === "boolean") {
      return { active: tabState.active, reason: tabState.reason };
    }
    if (!config.globalEnabled) return { active: false, reason: "global_off" };
    const s = config.sites[activeHost];
    if (s && s.enabled === false) return { active: false, reason: "site_off" };
    if (s && s.enabled === true) return { active: true, reason: "site_forced" };
    if (config.listMode === "whitelist") return { active: false, reason: "not_in_whitelist" };
    return { active: true, reason: "global_on" };
  }

  function statusText(reason, active, mode) {
    const tr = t();
    if (needsReload) return tr.needsReload;
    if (reason === "unsupported") return tr.unsupportedDesc;
    if (reason === "global_off") return tr.stGlobalOff;
    if (reason === "site_off") return tr.stSiteOff;
    if (reason === "not_in_whitelist") return tr.stNotWhitelisted;
    if (reason === "native_dark") return tr.stNativeDark;
    if (!active) return tr.offShort;
    if (mode === "smart") return tr.stSmart;
    if (mode === "oled") return tr.stOled;
    if (mode === "palette") return tr.stPalette;
    return tr.stFilter;
  }

  function render() {
    const tr = t();
    document.documentElement.lang = config.uiLang === "en" ? "en" : "tr";
    setText($("langBtn"), config.uiLang === "en" ? "EN" : "TR");
    $("langBtn").setAttribute("aria-label", tr.langBtnLabel);
    $("globalToggle").setAttribute("aria-label", tr.globalToggleLabel);
    setText($("subTitle"), tr.subTitle);
    setText($("scopeSiteBtn"), tr.scopeSite);
    setText($("scopeGlobalBtn"), tr.scopeGlobal);
    setText($("engineLabel"), tr.engineLabel);
    setText($("mSmartTitle"), tr.mSmartTitle);
    setText($("mSmartDesc"), tr.mSmartDesc);
    setText($("mOledTitle"), tr.mOledTitle);
    setText($("mOledDesc"), tr.mOledDesc);
    setText($("mPaletteTitle"), tr.mPaletteTitle);
    setText($("mPaletteDesc"), tr.mPaletteDesc);
    setText($("mFilterTitle"), tr.mFilterTitle);
    setText($("mFilterDesc"), tr.mFilterDesc);
    setText($("bgToneLabel"), tr.bgToneLabel);
    setText($("fgToneLabel"), tr.fgToneLabel);
    setText($("warmthLabel"), tr.warmthLabel);
    setText($("dimImagesLabel"), tr.dimImagesLabel);
    setText($("crispFontsLabel"), tr.crispFontsLabel);
    setText($("protectMediaLabel"), tr.protectMediaLabel);
    setText($("protectCanvasLabel"), tr.protectCanvasLabel);
    setText($("autoSkipLabel"), tr.autoSkipLabel);
    setText($("whitelistLabel"), tr.whitelistLabel);
    setText($("shortcutLabel"), tr.shortcutLabel);
    setText($("resetBtn"), tr.resetBtn);

    $("globalToggle").checked = Boolean(config.globalEnabled);
    $("autoSkipDarkCheck").checked = Boolean(config.autoSkipDark);
    $("whitelistModeCheck").checked = config.listMode === "whitelist";

    if (!activeHost && editScope === "site") editScope = "global";
    $("scopeSiteBtn").disabled = !activeHost;
    $("scopeSiteBtn").classList.toggle("active", editScope === "site");
    $("scopeSiteBtn").setAttribute("aria-pressed", String(editScope === "site"));
    $("scopeGlobalBtn").classList.toggle("active", editScope === "global");
    $("scopeGlobalBtn").setAttribute("aria-pressed", String(editScope === "global"));

    const info = siteActiveInfo();
    const s = targetSettings();
    const effMode = (activeHost && config.sites[activeHost] && config.sites[activeHost].mode) || config.defaults.mode;

    $("statusDot").classList.toggle("on", Boolean(info.active));
    setText($("siteHost"), activeHost || tr.unsupportedHost);
    setText($("siteStatus"), statusText(info.reason, info.active, effMode));
    $("siteStatus").classList.toggle("active", Boolean(info.active && !needsReload));

    const btn = $("siteToggleBtn");
    btn.disabled = !activeHost || !config.globalEnabled;
    if (!activeHost) {
      setText(btn, tr.offShort);
      btn.classList.add("off");
    } else if (info.active) {
      setText(btn, tr.disableOnSite);
      btn.classList.add("off");
    } else {
      setText(btn, info.reason === "native_dark" ? tr.forceOnSite : tr.enableOnSite);
      btn.classList.remove("off");
    }

    for (const mb of modeBtns) {
      mb.classList.toggle("active", mb.dataset.mode === s.mode);
      mb.setAttribute("aria-pressed", String(mb.dataset.mode === s.mode));
    }

    const bgT = Number(s.bgTone ?? 0);
    const fgT = Number(s.fgTone ?? 82);
    const wm = Number(s.warmth ?? 6);
    $("bgToneRange").value = bgT;
    setText($("bgToneVal"), bgT > 0 ? `+${bgT}` : String(bgT));
    $("fgToneRange").value = fgT;
    setText($("fgToneVal"), `${fgT}%`);
    $("warmthRange").value = wm;
    setText($("warmthVal"), `${wm}%`);

    const isFilter = s.mode === "filter";
    const isSmart = s.mode === "smart" || s.mode === "oled";
    $("slidersPanel").style.display = isFilter ? "none" : "flex";
    $("dimImagesRow").hidden = !isSmart;
    $("crispFontsRow").hidden = isFilter;
    $("protectMediaRow").hidden = !isFilter;
    $("protectCanvasRow").hidden = !isFilter;

    $("dimImagesCheck").checked = s.dimImages === true;
    $("crispFontsCheck").checked = Boolean(s.crispFonts);
    $("protectMediaCheck").checked = s.protectMedia !== false;
    $("protectCanvasCheck").checked = Boolean(s.protectCanvas);
  }

  function pushToTab() {
    if (!activeTabId) return;
    chrome.tabs.sendMessage(activeTabId, { type: "APPLY_CONFIG", config }, { frameId: 0 }, (res) => {
      if (chrome.runtime.lastError) {
        needsReload = true;
      } else if (res) {
        needsReload = false;
        tabState = res;
      }
      render();
    });
  }

  function persist(patch, debounceMs = 0) {
    config = { ...config, ...patch, schemaVersion: E.SCHEMA_VERSION };
    delete config.__migrated;
    render();
    const commit = () => {
      if (pendingCommit === commit) pendingCommit = null;
      if (liveTimer) { clearTimeout(liveTimer); liveTimer = 0; }
      chrome.storage.local.set(config, () => { void chrome.runtime.lastError; });
      pushToTab();
    };
    if (liveTimer) clearTimeout(liveTimer);
    pendingCommit = commit;
    if (debounceMs > 0) liveTimer = setTimeout(commit, debounceMs);
    else commit();
  }

  // Popup kapanırsa debounced slider yazımı kaybolmasın
  window.addEventListener("pagehide", () => { if (pendingCommit) pendingCommit(); });

  function patchVisual(patch, debounceMs = 0) {
    if (editScope === "site" && activeHost) {
      const sites = { ...config.sites };
      sites[activeHost] = { ...(sites[activeHost] || {}), ...patch };
      persist({ sites }, debounceMs);
    } else {
      persist({ defaults: { ...config.defaults, ...patch } }, debounceMs);
    }
  }

  $("langBtn").addEventListener("click", () => {
    persist({ uiLang: config.uiLang === "en" ? "tr" : "en" });
  });
  $("globalToggle").addEventListener("change", () => {
    persist({ globalEnabled: $("globalToggle").checked });
  });
  $("siteToggleBtn").addEventListener("click", () => {
    if (!activeHost) return;
    const info = siteActiveInfo();
    const sites = { ...config.sites };
    sites[activeHost] = { ...(sites[activeHost] || {}), enabled: !info.active };
    persist({ sites });
  });
  $("scopeSiteBtn").addEventListener("click", () => {
    if (activeHost) { editScope = "site"; render(); }
  });
  $("scopeGlobalBtn").addEventListener("click", () => {
    editScope = "global"; render();
  });
  for (const mb of modeBtns) {
    mb.addEventListener("click", () => patchVisual({ mode: mb.dataset.mode }));
  }

  $("bgToneRange").addEventListener("input", () => patchVisual({ bgTone: Number($("bgToneRange").value) }, 65));
  $("fgToneRange").addEventListener("input", () => patchVisual({ fgTone: Number($("fgToneRange").value) }, 65));
  $("warmthRange").addEventListener("input", () => patchVisual({ warmth: Number($("warmthRange").value) }, 65));
  // Sürükleme bitince beklemeden yaz (popup hemen kapanırsa kayıp olmasın)
  $("bgToneRange").addEventListener("change", () => patchVisual({ bgTone: Number($("bgToneRange").value) }));
  $("fgToneRange").addEventListener("change", () => patchVisual({ fgTone: Number($("fgToneRange").value) }));
  $("warmthRange").addEventListener("change", () => patchVisual({ warmth: Number($("warmthRange").value) }));
  $("dimImagesCheck").addEventListener("change", () => patchVisual({ dimImages: $("dimImagesCheck").checked }));
  $("crispFontsCheck").addEventListener("change", () => patchVisual({ crispFonts: $("crispFontsCheck").checked }));
  $("protectMediaCheck").addEventListener("change", () => patchVisual({ protectMedia: $("protectMediaCheck").checked }));
  $("protectCanvasCheck").addEventListener("change", () => patchVisual({ protectCanvas: $("protectCanvasCheck").checked }));
  $("autoSkipDarkCheck").addEventListener("change", () => persist({ autoSkipDark: $("autoSkipDarkCheck").checked }));
  $("whitelistModeCheck").addEventListener("change", () => persist({ listMode: $("whitelistModeCheck").checked ? "whitelist" : "all" }));
  $("resetBtn").addEventListener("click", () => {
    if (editScope === "site" && activeHost) {
      const sites = { ...config.sites };
      delete sites[activeHost];
      persist({ sites });
    } else {
      persist({ defaults: { ...E.DEFAULTS.defaults } });
    }
  });

  chrome.tabs.query({ active: true, currentWindow: true }, (tabs) => {
    const tab = tabs && tabs[0];
    if (tab && isWeb(tab.url)) {
      activeTabId = tab.id;
      try { activeHost = new URL(tab.url).hostname; } catch { activeHost = ""; }
    }
    chrome.storage.local.get(null, (stored) => {
      const migrated = E.migrateConfig(stored && Object.keys(stored).length ? stored : null);
      config = { ...migrated, uiLang: migrated.uiLang || DEFAULT_LANG };
      if (migrated.__migrated) {
        delete config.__migrated;
        chrome.storage.local.set(config);
      }
      render();
      if (activeTabId) {
        chrome.tabs.sendMessage(activeTabId, { type: "GET_STATE" }, { frameId: 0 }, (res) => {
          if (chrome.runtime.lastError) needsReload = true;
          else if (res) { needsReload = false; tabState = res; }
          render();
        });
      }
    });
  });
})();




