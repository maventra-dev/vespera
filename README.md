<div align="center">

<img src="assets/banner.png" alt="Vespera — Zero-Lag ClearType Dark Mode Engine" width="100%">

<br>

[![Manifest V3](https://img.shields.io/badge/Chrome-Manifest%20V3-2f81f7?style=flat-square&logo=googlechrome&logoColor=white)](https://github.com/maventra-dev/vespera)
[![Release](https://img.shields.io/github/v/release/maventra-dev/vespera?style=flat-square&color=38d39f&label=Release)](https://github.com/maventra-dev/vespera/releases/latest)
[![License: MIT](https://img.shields.io/badge/License-MIT-7ab7ff?style=flat-square)](LICENSE)
[![Zero Telemetry](https://img.shields.io/badge/Privacy-Zero%20Telemetry-4ee1b0?style=flat-square)](#)
[![Idle CPU: 0%](https://img.shields.io/badge/Scroll%20CPU-0%25-8b5cf6?style=flat-square)](#architecture)

**Zero-lag, 100% ClearType-preserving dark mode extension for Chrome, Brave, Edge & Vivaldi.**  
*Engineered for everyday browsing, articles, documentation, and complex web applications — without DOM polling or blurry CSS filters.*

[English](#why-vespera) &middot; [Türkçe](#türkçe-kılavuz) &middot; [Download Latest `.zip`](https://github.com/maventra-dev/vespera/releases/latest)

</div>

---

## Why Vespera?

Most dark mode solutions on Chromium browsers force an uncomfortable compromise:

* **DOM-scanning extensions** attach continuous `MutationObserver` listeners across thousands of page elements, causing noticeable CPU spikes, battery drain, and scroll stutter on large pages.
* **Root CSS `filter: invert(...)` extensions & `chrome://flags/#enable-force-dark`** promote `<html>` into a filtered raster layer — **disabling Windows ClearType sub-pixel font rendering** (making text look soft or blurry) or breaking page contrast.

**Vespera** takes a cleaner approach: it rewrites **CSSOM stylesheet rules & semantic CSS variables once (~3–7 ms)** using `WeakMap` sheet caching, keeps **0% CPU usage during scrolling and interaction**, and avoids root CSS filters so **ClearType sub-pixel text stays 100% native and razor-sharp**.

| Feature | **Vespera v3** | Dynamic DOM Scanners | Root `filter: invert` | Browser Force-Dark Flag |
| :--- | :---: | :---: | :---: | :---: |
| **Scroll & Interaction CPU** | **0%** (No DOM observer) | High (Continuous scan) | Low | 0% |
| **Windows ClearType Sharpness** | **100% Native** | 100% Native | Blurry (Grayscale AA) | Native (Inconsistent contrast) |
| **Live Sliders Without `filter:`** | **Yes (HSL / CSS Vars)** | Partial | No | No |
| **Modern CSS (`oklch`, Variables, `@layer`, `@container`, `@import`)** | **Native Support** | Heavy | Washed Colors | Often Broken |
| **Shadow DOM, `<iframe>`, CSS-in-JS & Inline Styles** | **Universal Guard** | Slow | Inverted Hues | Often Broken |
| **Per-Site Toggle & Auto-Skip Dark** | **Yes (`Alt+Shift+D`)** | Yes | Yes | None (Global only) |

---

## Key Features

* **4 Rendering Modes:**
  * **Natural Slate (`Doğal Koyu`):** Balanced `#13161c` charcoal surfaces, preserved visual hierarchy, accurate accent colors, and 100% ClearType font clarity.
  * **OLED Pitch (`OLED Siyah`):** Deep `#090a0d` true-dark surfaces for OLED screens and low-light environments.
  * **Static Palette (`Sade Palet`):** Instant static dark CSS for minimal pages and documentation.
  * **GPU Invert (`GPU Filtre`):** Hardware-accelerated fallback for canvas-heavy or custom-rendered pages.
* **ClearType-Safe Live Tuning:** Adjust **Surface Tone**, **Text Brightness**, and **Night Warmth** directly in HSL/CSS token space — never attaching a blurry `filter:` to `<html>`.
* **Zero White Flash (`0 ms`):** Synchronous `sessionStorage` pre-paint cache at `document_start` prevents bright white flashes while navigating.
* **Smart Dark Detection:** Automatically detects websites that already use a dark theme (`OTO` badge) and leaves their native design untouched.
* **Bilingual UI (`EN` / `TR`):** Instant language switch inside the popup. Zero tracking, zero analytics, zero external dependencies.

---

## Installation

### Option A — From GitHub Releases (Recommended)
1. Download **`vespera-v3.0.0-chrome-mv3.zip`** (or latest) from [**Releases**](https://github.com/maventra-dev/vespera/releases/latest) and extract it to a folder.
2. Open `chrome://extensions` (or `brave://extensions` / `edge://extensions`).
3. Enable **Developer mode** in the top-right corner.
4. Click **Load unpacked** and select the extracted folder.

### Option B — Clone via Git
```bash
git clone https://github.com/maventra-dev/vespera.git
```
Load the `vespera` directory via `chrome://extensions` &rarr; **Load unpacked**.

> **Keyboard Shortcut:** Press **`Alt + Shift + D`** on any tab to toggle Vespera for that website instantly.

---

## Architecture

```text
vespera/
├── manifest.json     # Manifest V3 (storage + activeTab, zero telemetry)
├── content.js        # Pre-paint cache + O(1) WeakMap CSSOM & color engine
├── background.js     # Cross-origin CSS cache + shortcut & badge service worker
├── popup.html        # Bilingual (TR/EN) control panel
├── popup.css         # Lightweight native dark UI
├── popup.js          # Per-site & global configuration sync
└── icons/            # 16px, 48px, 128px extension icons
```

---

<a id="türkçe-kılavuz"></a>

## Türkçe Kılavuz

**Vespera**, günlük internet kullanımında klasik karanlık mod eklentilerinin neden olduğu **sayfa kasma (yüksek CPU kullanımı)** ve **yazı bulanıklaşması (ClearType kaybı)** sorunlarını çözmek için geliştirilmiş, hafif ve açık kaynaklı bir Chromium (Chrome, Brave, Edge, Vivaldi) eklentisidir.

### Öne Çıkanlar
* **Sıfır Kasma (`0%` Kaydırma CPU'su):** Sayfadaki DOM elemanlarını `MutationObserver` ile sürekli izlemez; yalnızca sayfanın CSS kurallarını açılışta tek seferde (~3–7 ms) dönüştürür ve `WeakMap` önbelleğinde saklar.
* **%100 Windows ClearType Yazı Netliği:** `<html>` köküne CSS `filter:` uygulamadığı için yazılar bulanıklaşmaz. **Zemin Tonu**, **Yazı Parlaklığı** ve **Gece Sıcaklığı** ayarları doğrudan renk matematiği üzerinden çalışır.
* **4 Karartma Modu:** **Doğal Koyu** (Antrasit), **OLED Siyah** (Tam Siyah), **Sade Palet** (Statik CSS) ve **GPU Filtre** (Yedek Mod).
* **Otomatik Koyu Tema Algılama:** Kendi karanlık temasına sahip siteleri otomatik algılayıp atlar (`OTO` rozeti), tasarımı bozmaz ve kaynak tüketmez.
* **Hızlı Kısayol:** Herhangi bir sitede **`Alt + Shift + D`** kısayoluyla anında açıp kapatabilirsiniz.

### Kurulum
1. [**Releases**](https://github.com/maventra-dev/vespera/releases/latest) sayfasından **`vespera-v3.0.0-chrome-mv3.zip`** arşivini indirip bir klasöre çıkarın (veya `git clone` ile indirin).
2. Tarayıcıda `chrome://extensions` sayfasını açın ve sağ üstten **Geliştirici modu**nu etkinleştirin.
3. Sol üstten **Paketsiz öğe yükle (Load unpacked)** butonuna tıklayıp klasörü seçin.

---

## License

Released under the [MIT License](LICENSE).
