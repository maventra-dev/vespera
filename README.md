<div align="center">

<img src="assets/banner.png" alt="Vespera — Zero-Lag ClearType Dark Mode Engine" width="100%">

<br>

[![Manifest V3](https://img.shields.io/badge/Chrome-Manifest%20V3-3b82f6?style=flat-square&logo=googlechrome&logoColor=white)](https://github.com/maventra-dev/vespera)
[![Release](https://img.shields.io/github/v/release/maventra-dev/vespera?style=flat-square&color=38d39f&label=Release)](https://github.com/maventra-dev/vespera/releases/latest)
[![License: MIT](https://img.shields.io/badge/License-MIT-82b4ff?style=flat-square)](LICENSE)
[![Zero Telemetry](https://img.shields.io/badge/Privacy-Zero%20Telemetry-4ee1b0?style=flat-square)](#)
[![Scroll CPU: 0%](https://img.shields.io/badge/Scroll%20CPU-0%25-8b5cf6?style=flat-square)](#architecture)

**Clean-sheet v4.0: off-thread OKLCH dark mode with 100% native ClearType sharpness, zero scroll stutter, and ultra-low RAM.**  
*Built for Chrome, Brave, Edge & Vivaldi — zero legacy bloat, zero DOM `<style>` injection, zero forced layout recalculations.*

[English](#whats-new-in-v40) &middot; [Türkçe](#türkçe-kılavuz) &middot; [Download Latest `.zip`](https://github.com/maventra-dev/vespera/releases/latest)

</div>

---

## What's New in v4.0

Rewritten completely from scratch for speed, perceptual color consistency, and tiny memory footprint:

* **Off-Thread CSS, SVG & Logo Compilation (`background.js`):** Cross-origin stylesheets are lexed and compiled into compact diffs in the Service Worker thread (~2–5 ms) using a single-pass `O(N)` parser, cached in a strict **6 MB LRU shared across all tabs** (never retaining raw multi-MB CSS!).
* **Perceptual Oklab / OKLCH Color Math (`engine.js`):** Replaces broken HSL curves with exact OKLCH lightness & chroma (zero `<canvas>` probe readbacks). Eliminates brown/teal off-white tinting, blue-shifted Tailwind `slate` text, muddy mid-tones, and milky white gradient fades. Supports `#hex`, `rgb`, `hsl`, `hwb`, `oklch`, `oklab`, `lab`, `lch`, `color(srgb|display-p3)`, `color-mix()`, `var()` alpha expressions, and all 148 CSS named colors.
* **Modular `adoptedStyleSheets` (Zero DOM Pollution):** Injects per-sheet compact `CSSStyleSheet` instances via `document.adoptedStyleSheets` — zero `<style>` elements added to `<html>`, zero React/Next.js/Nuxt hydration warnings, and incremental updates when new sheets load.
* **Usage-Graph CSS Variable Engine:** Automatically infers whether any `--custom-property` (even obfuscated names like `--x99` or bare RGB/HSL triplets) acts as `bg`, `fg`, `border`, or `conflict`, preserving scoped brand themes and buttons (`#ff6000`, `#5d3ebc`).
* **Zero-Thrash Read → Write Viewport Safety Net:** Strict two-phase `3.8 ms`-budgeted subtree-pruned audit replaces full-DOM `IntersectionObserver` tracking. **0 forced synchronous style recalculations** and **0.00 ms CPU during active scrolling**.
* **Off-Thread Transparent-Cutout Logo & Icon Rescue:** Uses `createImageBitmap` + `OffscreenCanvas` in the Service Worker to selectively lighten only dark neutral pixels inside transparent PNG/WebP wordmarks and icons while keeping brand colors, App Store badges, and product photos 100% untouched.

---

## Installation

### Option A — From GitHub Releases
1. Download **`vespera-v4.1.0-chrome-mv3.zip`** from [**Releases**](https://github.com/maventra-dev/vespera/releases/latest) and extract it.
2. Open `chrome://extensions` (`brave://extensions` / `edge://extensions`).
3. Enable **Developer mode** and click **Load unpacked**.

### Option B — Clone via Git
```bash
git clone https://github.com/maventra-dev/vespera.git
```
Load the cloned directory via `chrome://extensions` &rarr; **Load unpacked**.

> **Shortcut:** Press **`Alt + Shift + D`** on any tab to toggle Vespera instantly.

---

## Architecture

```text
vespera/
├── manifest.json     # Manifest V3 (v4.0.0, storage + activeTab, zero telemetry)
├── engine.js         # Shared pure-JS OKLCH color math + O(N) CSS diff compiler + SVG/RGBA rewriter
├── background.js     # Off-thread Service Worker (6 MB shared LRU, CSS/SVG/OffscreenCanvas pipelines)
├── content.js        # Modular adoptedStyleSheets manager + strict Read->Write viewport guard
├── popup.html        # Bilingual (TR/EN) control panel
├── popup.css         # OKLCH matte slate UI
├── popup.js          # Per-site & global configuration sync
└── icons/            # 16px, 48px, 128px icons
```

---

<a id="türkçe-kılavuz"></a>

## Türkçe Kılavuz

**Vespera v4.0**, önceki sürümlerin tüm yama yükünden arındırılarak **sıfırdan** yazılmış; sayfaları yavaşlatmayan, kaydırma sırasında kasmayan, düşük RAM tüketen ve Windows ClearType yazı netliğini %100 koruyan karanlık mod eklentisidir.

### Öne Çıkanlar
* **Arka Planda (Off-Thread) Derleme:** Harici CSS dosyaları, SVG ikonlar ve şeffaf PNG/WebP logolar sekme ana iş parçacığını kilitlemeden Service Worker içinde derlenir ve **tüm sekmeler arasında paylaşılan 6 MB LRU önbellekte** saklanır.
* **Gerçek OKLCH Renk Matematiği:** Tüm sitelerde tek tip, göz yormayan mat antrasit zeminler (`#1a1d22`), ayrışan kart katmanları (`#272b32`) ve halelenme yapmayan yumuşak metinler (`#cbd0d8`) üretir; marka renklerini ve ürün fotoğraflarını bozmaz.
* **Sıfır Kaydırma Kasması:** `15.000` düğümlü `IntersectionObserver` yerine alt-ağaç budamalı, iki fazlı (`Oku → Yaz`) ve kare başına en fazla `3.8 ms` bütçeli denetim kullanır; aktif kaydırmada **0 ms** işlemci harcar.
* **DOM Kirliliği Yok (`adoptedStyleSheets`):** Sayfaya `<style>` etiketi eklemediği için React/Next.js/Nuxt hydration çakışması yapmaz ve yalnızca değişen stil dosyasını günceller.
* **Hızlı Kısayol:** **`Alt + Shift + D`** ile istediğiniz sitede anında açıp kapatabilirsiniz.

---

## License

Released under the [MIT License](LICENSE).
