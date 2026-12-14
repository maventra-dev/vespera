<div align="center">

<img src="assets/banner.png" alt="Vespera — Zero-Lag ClearType Dark Mode Engine" width="100%">

<br>

[![Manifest V3](https://img.shields.io/badge/Chrome-Manifest%20V3-3b82f6?style=flat-square&logo=googlechrome&logoColor=white)](https://github.com/maventra-dev/vespera)
[![Release](https://img.shields.io/github/v/release/maventra-dev/vespera?style=flat-square&color=38d39f&label=Release)](https://github.com/maventra-dev/vespera/releases/latest)
[![License: MIT](https://img.shields.io/badge/License-MIT-82b4ff?style=flat-square)](LICENSE)
[![Zero Telemetry](https://img.shields.io/badge/Privacy-Zero%20Telemetry-4ee1b0?style=flat-square)](#)
[![Scroll CPU: 0%](https://img.shields.io/badge/Scroll%20CPU-0%25-8b5cf6?style=flat-square)](#architecture)

**Clean-sheet v4.4: off-thread OKLCH dark mode with 100% native ClearType sharpness, zero scroll stutter, and ultra-low RAM.**<br>
*Built for Chrome, Brave, Edge & Vivaldi — zero legacy bloat, zero DOM `<style>` injection, zero forced layout recalculations.*

[English](#whats-new-in-v44) &middot; [Türkçe](#türkçe-kılavuz) &middot; [Download Latest `.zip`](https://github.com/maventra-dev/vespera/releases/latest)

</div>

---

## What's New in v4.4 — Final Polish & Site Compatibility

* **Photo softening is now opt-in:** the per-image `brightness()` layer is off by default, so image-heavy catalogs (1000+ product shots) scroll at native 60–140 FPS. Anti-glare dimming remains one checkbox away for anyone who wants it, and existing v4.3 profiles migrate their tuned sliders intact with softening switched off once.
* **No inherited text-fill contamination:** guard rules now only own `color`, and inline escalation happens only when the page itself uses `!important`. White labels on red/blue brand pills stay pure white (4.8:1 / 5.2:1) instead of inheriting gray (`2.88:1`).
* **Late text-fill rescue:** when a chat widget writes `-webkit-text-fill-color` after paint (inline, no `!important`), the style mutation is caught and escalated to readable ink with an exact restore on toggle-off.
* **Saturated brand badges:** light tinted labels on mid-dark saturated surfaces (salmon “IDIOM” on a red card, 2.6:1) are lifted to pure white instead of being left borderline.
* **SVG rewrites survive re-renders:** every icon we recolor is re-verified on later passes; when Vue/React writes its own `fill` back, the stale original is dropped and the fresh value is mapped instead of freezing an invisible color.
* **Scoped opacity variables:** Bootstrap 5.3 `rgba(var(--bs-link-color-rgb), var(--bs-link-opacity, 1))` no longer imports utility-class opacities such as `.link-opacity-10` from unrelated rules — the bug that faded every announcement link to 10% is gone.
* **Live contrast rescue:** text and icon carriers are re-verified on every audit pass, with three late rescue passes for CSS-in-JS / SPA themes that arrive after first paint. Guard rules now live in an `@layer`, so a site's layered `!important` colors can no longer repaint dark ink.
* **Background & mask icons:** SVG icons painted via `mask-image`, inline `background-image`, `::before/::after` or CDN URLs are recolored (Trendyol & Hepsiburada headers included); `<img>` logos keep their artwork.
* **`url()` parsing fixed:** data-URI SVGs embed apostrophes (`xmlns='…'`), which the old character-class matcher truncated — so *every* inline SVG icon silently escaped recoloring. URLs are now delimited by their closing quote, quoted and unquoted forms both.
* **CSS wordmark logos:** large `mask + background-image` logos (up to 360 px) and white-plate background PNGs are toned to the surrounding surface; pure light-ink logos are detected and left untouched so they never get erased.
* **Imagery is never damaged:** white-plate tone flips now require a 40 px+ horizontal wordmark or an explicit logo container, and skip favicons — channel avatars, emoji sprites and product shots are rejected outright.
* **Embedded frames:** notification / chat modal iframes that start hidden and are revealed later are themed instead of staying white, and sub-frames no longer auto-skip themselves from an unreliable 0×0 skeleton probe.
* **Inline SVG icons:** the checkbox heuristic no longer fires on icon geometry — a 21×20 white send-arrow is not a checkbox, so white ink stays white. Icons we rewrote are re-verified after framework re-renders, and inline `-webkit-text-fill-color: … !important` is now escalated and overridden.
* **Decorative SVG backdrops:** neutral white / pale plates inside CSS background SVGs are re-toned to dark surfaces, including viewport-sized page backdrops.
* **White-plate raster logos:** opaque PNG/WebP wordmarks with dark ink are tonally inverted (hue-preserving) instead of showing as white rectangles.

---

## What's New in v4.0

Rewritten completely from scratch for speed, perceptual color consistency, and tiny memory footprint:

* **Off-Thread CSS, SVG & Logo Compilation (`background.js`):** Cross-origin stylesheets are lexed and compiled into compact diffs in the Service Worker thread (~2–5 ms) using a single-pass `O(N)` parser, cached in a strict **6 MB LRU shared across all tabs** (never retaining raw multi-MB CSS!).
* **Perceptual Oklab / OKLCH Color Math (`engine.js`):** Replaces broken HSL curves with exact OKLCH lightness & chroma (zero `<canvas>` probe readbacks). Eliminates brown/teal off-white tinting, blue-shifted Tailwind `slate` text, muddy mid-tones, and milky white gradient fades. Supports `#hex`, `rgb`, `hsl`, `hwb`, `oklch`, `oklab`, `lab`, `lch`, `color(srgb|display-p3)`, `color-mix()`, `var()` alpha expressions, and all 148 CSS named colors.
* **Modular `adoptedStyleSheets` (Zero DOM Pollution):** Injects per-sheet compact `CSSStyleSheet` instances via `document.adoptedStyleSheets` — zero `<style>` elements added to `<html>`, zero React/Next.js/Nuxt hydration warnings, and incremental updates when new sheets load.
* **Usage-Graph CSS Variable Engine:** Automatically infers whether any `--custom-property` (even obfuscated names like `--x99` or bare RGB/HSL triplets) acts as `bg`, `fg`, `border`, or `conflict`, preserving scoped brand themes and buttons (`#ff6000`, `#5d3ebc`).
* **Zero-Thrash Read → Write Viewport Safety Net:** Strict two-phase `7.5 ms`-budgeted subtree-pruned audit replaces full-DOM `IntersectionObserver` tracking. **0 forced synchronous style recalculations** and **0.00 ms CPU during active scrolling**.
* **Off-Thread Transparent-Cutout Logo & Icon Rescue:** Uses `createImageBitmap` + `OffscreenCanvas` in the Service Worker to selectively lighten only dark neutral pixels inside transparent PNG/WebP wordmarks and icons while keeping brand colors, App Store badges, and product photos 100% untouched.

---

## Installation

### Option A — From GitHub Releases
1. Download **`vespera-v4.4.0-chrome-mv3.zip`** from [**Releases**](https://github.com/maventra-dev/vespera/releases/latest) and extract it.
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
├── manifest.json     # Manifest V3 (v4.4.0, storage + activeTab, zero telemetry)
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

**Vespera v4.4**, önceki sürümlerin tüm yama yükünden arındırılarak **sıfırdan** yazılmış; sayfaları yavaşlatmayan, kaydırma sırasında kasmayan, düşük RAM tüketen ve Windows ClearType yazı netliğini %100 koruyan karanlık mod eklentisidir.

### v4.4 — Nihai Cila ve Site Uyumluluğu
* **Görsel yumuşatma artık isteğe bağlı:** görsel başına `brightness()` katmanı varsayılan olarak kapalı; 1000+ ürün fotoğraflı kataloglar artık doğal 60–140 FPS'te kayıyor. Göz yorgunluğu için yumuşatma isteyenler için tek kutucuk yeterli; mevcut v4.3 profilleri ayarladıkları kaydırıcıları koruyup yumuşatmayı bir kez kapatacak şekilde taşınıyor.
* **Devralınan `text-fill` kirlenmesi yok:** koruma kuralları artık yalnızca `color` sahibi; satır içi yükseltme yalnızca sayfa kendi `!important` değerini kullandığında çalışıyor. Kırmızı/mavi marka düğmelerindeki beyaz etiketler griye dönmek yerine saf beyaz kalıyor (4.8:1 / 5.2:1).
* **Geç gelen `text-fill` kurtarma:** bir sohbet bileşeni boyamadan sonra satır içi `-webkit-text-fill-color` yazarsa stil değişikliği yakalanıyor ve kapatınca birebir geri alınan okunur bir renge yükseltiliyor.
* **Doygun marka rozetleri:** koyu-orta doygun zeminlerdeki açık tonlu etiketler (kırmızı karttaki somon “IDIOM”, 2.6:1) sınırda bırakılmak yerine saf beyaza yükseltiliyor.
* **SVG yeniden yazımları render sonrası korunuyor:** renklendirdiğimiz her ikon sonraki turlarda yeniden doğrulanıyor; Vue/React kendi `fill` değerini geri yazdığında bayat orijinal atılıp taze değer eşleniyor, görünmez renkte donmuyor.
* **Kapsamlı `opacity` değişkenleri:** Bootstrap 5.3'ün `--bs-link-opacity` gibi yardımcı sınıf değişkenleri artık sayfa geneline uygulanmıyor; duyuru bağlantılarının %10 opaklıkta kaybolmasına yol açan hata giderildi.
* **Canlı kontrast kurtarma:** Metin ve ikon taşıyıcıları her denetim turunda yeniden doğrulanıyor, geç gelen CSS-in-JS / SPA temaları için üç ek tarama çalışıyor. Koruma kuralları `@layer` içinde olduğundan sitenin katmanlı `!important` renkleri artık ezemiyor.
* **Arka plan ve mask ikonları:** `mask-image`, satır içi `background-image`, `::before/::after` ve CDN üzerinden gelen SVG ikonları yeniden renklendiriliyor (Trendyol ve Hepsiburada başlıkları dahil); `<img>` logoları özgün görselini koruyor.
* **`url()` ayrıştırma düzeltmesi:** data-URI SVG'lerin içinde kesme işareti (`xmlns='…'`) geçtiği için eski karakter-sınıfı eşleşmesi URL'yi kesiyordu ve **tüm** satır içi SVG ikonları sessizce atlanıyordu. URL'ler artık kapanış tırnağına göre sınırlandırılıyor; tırnaklı ve tırnaksız biçimlerin ikisi de çalışıyor.
* **CSS kelime logoları:** `mask + background-image` ile çizilen büyük logolar (360 px'e kadar) ve beyaz zeminli arka plan PNG'leri çevredeki yüzey tonuna oturtuluyor; yalnızca açık renkli logolar tespit edilip dokunulmuyor, böylece asla silinmiyorlar.
* **Görsellere asla zarar verilmez:** beyaz plaka ton çevirme artık en az 40 px genişliğinde yatay bir kelime logosu ya da açık bir logo kabı gerektiriyor, favicon'lar atlanıyor — kanal avatarları, emoji sprite'ları ve ürün fotoğrafları doğrudan reddediliyor.
* **Gömülü çerçeveler:** gizli başlayıp sonra gösterilen bildirim / sohbet modal iframe'leri beyaz kalmak yerine temalanıyor; alt çerçeveler artık güvenilmez 0×0 iskelet ölçümüyle kendilerini atlamıyor.
* **Satır içi SVG ikonları:** checkbox sezgiseli artık ikon geometrisinde tetiklenmiyor — 21×20'lik beyaz gönder oku checkbox değildir, beyaz mürekkep beyaz kalır. Yeniden yazdığımız ikonlar framework yeniden render'ından sonra tekrar doğrulanıyor; satır içi `-webkit-text-fill-color: … !important` artık yükseltilip eziliyor.
* **Dekoratif SVG zeminler:** CSS arka planlarındaki beyaz/açık plakalar koyu yüzeylere çevriliyor; tam ekran SVG sayfa zeminleri de dahil.
* **Beyaz zeminli PNG/WebP logolar:** Koyu mürekkepli opak kelime logoları beyaz dikdörtgen olarak kalmak yerine tonu korunarak ters çevriliyor.

### Öne Çıkanlar
* **Arka Planda (Off-Thread) Derleme:** Harici CSS dosyaları, SVG ikonlar ve şeffaf PNG/WebP logolar sekme ana iş parçacığını kilitlemeden Service Worker içinde derlenir ve **tüm sekmeler arasında paylaşılan 6 MB LRU önbellekte** saklanır.
* **Gerçek OKLCH Renk Matematiği:** Tüm sitelerde tek tip, göz yormayan mat antrasit zeminler (`#1a1d22`), ayrışan kart katmanları (`#272b32`) ve halelenme yapmayan yumuşak metinler (`#cbd0d8`) üretir; marka renklerini ve ürün fotoğraflarını bozmaz.
* **Sıfır Kaydırma Kasması:** `15.000` düğümlü `IntersectionObserver` yerine alt-ağaç budamalı, iki fazlı (`Oku → Yaz`) ve kare başına en fazla `7.5 ms` bütçeli denetim kullanır; aktif kaydırmada **0 ms** işlemci harcar.
* **DOM Kirliliği Yok (`adoptedStyleSheets`):** Sayfaya `<style>` etiketi eklemediği için React/Next.js/Nuxt hydration çakışması yapmaz ve yalnızca değişen stil dosyasını günceller.
* **Hızlı Kısayol:** **`Alt + Shift + D`** ile istediğiniz sitede anında açıp kapatabilirsiniz.

---

## License

Released under the [MIT License](LICENSE).
