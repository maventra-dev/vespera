<div align="center">

<img src="assets/banner-v4.4.0.png" alt="Vespera — Zero-Lag ClearType Dark Mode Engine" width="100%">

<br>

[![Manifest V3](https://img.shields.io/badge/Chrome-Manifest%20V3-3b82f6?style=flat-square&logo=googlechrome&logoColor=white)](https://github.com/maventra-dev/vespera)
[![License: MIT](https://img.shields.io/badge/License-MIT-82b4ff?style=flat-square)](LICENSE)
[![Zero Telemetry](https://img.shields.io/badge/Privacy-Zero%20Telemetry-4ee1b0?style=flat-square)](#)

**Off-thread OKLCH dark mode with native ClearType sharpness and near-zero overhead.**<br>
*Built for Chrome, Brave, Edge & Vivaldi — no DOM `<style>` injection, no forced layout recalculations.*

[English](#features) &middot; [Türkçe](#türkçe) &middot; [Download Latest `.zip`](https://github.com/maventra-dev/vespera/releases/latest)

</div>

---

## Features

* **Off-thread compilation:** cross-origin CSS, SVG icons and transparent PNG/WebP wordmarks are processed in the Service Worker with a shared **6 MB LRU** — the page thread keeps rendering.
* **OKLCH color math:** perceptual lightness/chroma instead of HSL curves. Supports `#hex`, `rgb`, `hsl`, `hwb`, `oklch`, `oklab`, `lab`, `lch`, `color(srgb|display-p3)`, `color-mix()`, `var()` and all CSS named colors.
* **Zero DOM pollution:** per-sheet `adoptedStyleSheets` instead of injected `<style>` nodes, so React/Next.js/Nuxt hydration never conflicts.
* **Usage-graph variables:** infers whether a custom property acts as background, foreground, border or brand color — even when names are obfuscated (`--x99`) or stored as bare RGB/HSL triplets.
* **Read → write viewport audit:** subtree-pruned passes with a strict per-frame budget replace the full-DOM `IntersectionObserver`. Late CSS-in-JS and SPA theme swaps are re-checked without forced synchronous reflows.
* **Icons & logos:** `mask-image`, inline `background-image`, `::before/::after` and data-URI SVG icons are recolored. `<img>` wordmarks, avatars, favicons, emoji sprites and product photos are never inverted or repainted.
* **Forms, frames and shadow DOM:** inputs, placeholders, contenteditable areas, open shadow roots and iframes (including late notification/chat modals) follow the same dark surface.
* **Text contrast safety:** guard rules live in `@layer` and win against page `!important` without leaking inherited ink. Inline `-webkit-text-fill-color` — including values written after paint — is rescued and restored exactly when the extension is toggled off.
* **Controls:** per-site enable/disable, engine and tone sliders, optional photo softening (off by default for scroll performance), and **`Alt + Shift + D`** for an instant toggle.

---

## Installation

### From a release
1. Download **`vespera-v4.5.7-chrome-mv3.zip`** from [**Releases**](https://github.com/maventra-dev/vespera/releases/latest) and extract it.
2. Open `chrome://extensions` (`brave://extensions` / `edge://extensions`).
3. Enable **Developer mode**, click **Load unpacked** and select the extracted folder.

### From source
```bash
git clone https://github.com/maventra-dev/vespera.git
```
Load the cloned directory via `chrome://extensions` &rarr; **Load unpacked**. After updating an unpacked copy, press **Reload** on the extension card and refresh open tabs once.

---

## Architecture

```text
vespera/
├── manifest.json     # Manifest V3 (storage + activeTab + scripting, zero telemetry)
├── engine.js         # Pure-JS OKLCH color math + O(N) CSS diff compiler + SVG/raster rewriter
├── background.js     # Service Worker (6 MB shared LRU, CSS/SVG/OffscreenCanvas pipelines)
├── content.js        # adoptedStyleSheets manager + read->write viewport guard
├── popup.html        # Bilingual (TR/EN) control panel
├── popup.css         # Dark slate UI
├── popup.js          # Per-site and global configuration sync
└── icons/            # 16 px, 48 px, 128 px icons
```

---

<a id="türkçe"></a>

## Türkçe

**Vespera**, sayfaları yavaşlatmadan koyu tema uygulayan; kaydırma sırasında kasmayan, düşük RAM tüketen ve Windows ClearType yazı netliğini koruyan bir Manifest V3 eklentisidir.

### Özellikler

* **Arka planda derleme:** Harici CSS, SVG ikonlar ve şeffaf PNG/WebP logolar Service Worker içinde işlenir; tüm sekmelerle paylaşılan **6 MB LRU** önbellek kullanılır.
* **OKLCH renk matematiği:** HSL eğrileri yerine algısal açıklık/kroma. `#hex`, `rgb`, `hsl`, `hwb`, `oklch`, `oklab`, `lab`, `lch`, `color(srgb|display-p3)`, `color-mix()`, `var()` ve tüm CSS renk adlarını destekler.
* **DOM kirliliği yok:** `<style>` etiketi yerine `adoptedStyleSheets` kullanır; React/Next.js/Nuxt hydration çakışması yapmaz.
* **Değişken grafiği:** Özel değişkenlerin zemin, metin, kenarlık veya marka rengi olduğunu isimleri gizlenmiş olsa bile (`--x99`) çıkarır.
* **Oku → Yaz denetimi:** Tam DOM `IntersectionObserver` yerine alt-ağaç budamalı, kare bütçeli turlar çalışır. Geç gelen CSS-in-JS / SPA temaları yeniden kontrol edilir, zorunlu yeniden hesaplama tetiklenmez.
* **İkonlar ve logolar:** `mask-image`, satır içi `background-image`, `::before/::after` ve data-URI SVG ikonları renklendirilir. `<img>` kelime logoları, avatarlar, favicon’lar, emoji sprite’ları ve ürün fotoğrafları asla ters çevrilmez veya boyanmaz.
* **Formlar, çerçeveler ve shadow DOM:** Input’lar, placeholder’lar, contenteditable alanları, açık shadow root’lar ve geç açılan bildirim/sohbet iframe’leri aynı koyu yüzeye uyar.
* **Metin kontrastı:** Koruma kuralları `@layer` içinde çalışır, sayfanın `!important` renklerini kalıtım sızdırmadan yener. Boyamadan sonra yazılan `-webkit-text-fill-color` dahil okunur renge çevrilir; eklenti kapatıldığında birebir geri alınır.
* **Kontroller:** Site bazında açma/kapama, motor ve ton kaydırıcıları, isteğe bağlı görsel yumuşatma (performans için varsayılan kapalı) ve **`Alt + Shift + D`** ile anlık geçiş.

### Kurulum
1. **`vespera-v4.5.7-chrome-mv3.zip`** dosyasını [**Releases**](https://github.com/maventra-dev/vespera/releases/latest) sayfasından indirip çıkarın.
2. `chrome://extensions` (`brave://extensions` / `edge://extensions`) sayfasını açın.
3. **Geliştirici modu**nu açın, **Paketlenmemiş öğe yükle** ile çıkarılan klasörü seçin.

Kaynak koddan kurulum için depoyu klonlayıp aynı ekrandan yükleyebilirsiniz. Güncelleme sonrası eklenti kartındaki **Yenile** düğmesine basıp açık sekmeleri bir kez yenileyin.

---

## License

Released under the [MIT License](LICENSE).
