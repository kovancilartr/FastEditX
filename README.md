# FastEditX Studio

**FastEditX**, eğitim ve soru çözüm videoları (özellikle **OBS 9:16 Dikey TikTok / Instagram Reels / YouTube Shorts** ve **16:9 YouTube**) için geliştirilmiş; sessizlikleri, tereddüt seslerini (*"ııı / eee"*) ve yazım boşluklarını otomatik tespit eden, Premiere Pro & DaVinci Resolve referanslı lokal **NLE (Non-Linear Editor)** stüdyosudur.

---

## Teknoloji Yığını & Modüler Mimari

- **Backend (`backend/`):** NestJS + Prisma (SQLite) + FFmpeg 9.1 + `auto-editor` + Lokal Whisper (`faster-whisper` / `mlx-whisper`)
  - `src/video/audio-filter.service.ts` — Mikro De-Click `afade` + Broadcast Ses Profilleri (`NATURAL`, `STUDIO_VOICE`, `PODCAST_WARM`)
  - `src/video/timeline-segment.service.ts` — Segment normalizasyon, `preserveManualSegments`, dolgu/uyarı eşleştirme
  - `src/video/video-processor.service.ts` — Tek geçişli FFmpeg timeline render, 9:16 & 16:9 export, Intro/Outro birleştirme
  - `scripts/detect_fillers.py` — ZCR + RMS destekli *"ııı / eee"* sesli tereddüt tespiti, kelime zaman damgaları ve Türkçe altyazı
- **Frontend (`frontend/`):** Next.js + React + TailwindCSS + shadcn/ui
  - `src/hooks/` — `useTimelineHistory.ts` (50 adım Undo/Redo), `useNlePlayback.ts` (Canlı önizleme, Audition, Solo Listen), `useNleShortcuts.ts`
  - `src/components/studio/` — `StudioHeader.tsx`, `QuickMediaShelf.tsx`, `InspectorPanel.tsx`, `FillerWarningsPanel.tsx`
  - `src/components/thumbnail/mathTemplates.ts` — 9:16 Matematik Kapak Şablonları
  - `src/components/NleTimelineDock.tsx` — Çok katmanlı NLE timeline (V3/V2/V1/A1)
- **Masaüstü Uygulaması (`desktop/`):** Tauri v2 Native macOS Uygulaması (`FastEditX.app`, derlenmiş `backend/dist` ve `frontend/.next` üzerinde çalışır)

---

## Kurulum & Çalıştırma

### Geliştirme Modu
```bash
./start.sh
# Backend:  http://localhost:4010/api
# Frontend: http://localhost:3020
```

### Masaüstü Uygulaması İçin Derleme (Build)
```bash
cd backend && npx prisma db push && npx prisma generate && npm run build
cd ../frontend && npm run build
```

---

## Hızlı Klavye Kısayolları (Premiere / DaVinci Standardı)

| Kısayol | İşlev |
|---|---|
| `Space` | Oynat / Duraklat |
| `Alt + Space` | Seçili kesilen (`CUT`) bölgeyi atlamadan **Solo Dinle** |
| `P` | **Geçişi Test Et (Audition Cut):** Kesimden `1.2 sn` önce başlar, kesimi atlayıp `1.2 sn` sonra durur |
| `Q` / `W` | **Ripple Trim:** İmlecin solunu (`Q`) veya sağını (`W`) tek tuşla kes |
| `X` veya Çift Tık | İmlecin altındaki bloğu anında `Koru ↔ Kes` değiştir (`MANUAL` olarak korunur) |
| `F` | **Akıllı Yazım Hızlandırma:** `3x → 4x → 2x → Normal` döngüsü |
| `S` | İmleçten böl |
| `←` / `→` | `0.05 sn` hassas geri/ileri (`Shift` ile `1 sn`) |
| `↑` / `↓` | Önceki / sonraki kesim sınırına zıpla |
| `J` / `K` / `L` | Shuttle geri / durdur / hızlı ileri (`1x–3x`) |
| `Cmd/Ctrl + Z` | **Geri Al** (50 adımlık geçmiş — segment + Intro/Outro dahil) |
| `Cmd/Ctrl + Shift + Z` | **İleri Al** |
| `\` · `+` / `-` | Timeline'ı ekrana sığdır · İmleç merkezli zoom (`1x–40x`) |
| `M` / `Shift + M` | Timeline'a **İşaretçi (Marker)** ekle / sonraki işaretçiye zıpla (sağ tık: sil) |

---

## Güncelleme Notları (Changelog)

### v3.0.0 — 2026-12-11 (Pro NLE & CapCut Paketi)
- **45+ CapCut / FFmpeg 9.1 Geçiş Paketi & Klip Arası Hızlı Geçiş İkonu (`+⚡`):**
  - Yeni `TransitionBuilderService` ile FFmpeg 9.1'deki yerleşik geçişler (`hblur` Blur Whip, `hlwind/hrwind/vuwind`, `reveal*`, `cover*`, `diag*`, `hlslice/vuslice`, `horzopen/vertopen`, `circlecrop/rectcrop`) + özel matematiksel shader ifadeleri (**RGB Glitch**, **Kamera Flaş**, **Hızlı Whip-Pan**) eklendi; eski `vertblinds` uyumsuzluğu düzeltildi.
  - Timeline'da V1 kliplerinin birleşim çizgisine CapCut tarzı tıklanabilir **`+⚡` / `⚡` geçiş pimi** ve modüler `transitionPreview.ts` canlı animasyon önizlemesi eklendi.
- **CapCut Kelime-Kelime Animasyonlu Altyazı & Türkçe Matematik Sözlüğü:**
  - Yeni `SubtitleAssService` ile Whisper çıktılarındaki matematik terimleri (`logaritma`, `türev`, `integral`, `karekök`, `x²`, `x³`, `TYT`, `AYT`, `ÖSYM`, `Pisagor`, `Öklid`) otomatik düzeltilir.
  - **`🔥 CapCut Pop`**, **`💊 Pill Kutu`** temaları, **`OBS Güvenli`** konumlandırması (kamera ve TikTok arayüzü üstünde temiz bant) ve monitörde canlı kelime-kelime vurgulu önizleme eklendi.
- **A2 Arka Plan Müziği & Premiere Auto-Ducking (`sidechaincompress`):**
  - 3 hazır telifsiz odak müziği (`Lo-Fi Study Odak`, `Huzurlu Piyano`, `Modern Ders Nabzı`) + özel MP3/WAV yükleme (`GET/POST /api/presets/music`), ses seviyesi (`%4–%30`) ve konuşma anında müziği otomatik bastıran FFmpeg `sidechaincompress` **Auto-Ducking** eklendi.
- **Odak Noktalı Zoom + Cevap Karesi Dondurma (Freeze Frame) + İşaretçiler (`M` Tuşu):**
  - Zoom efektine **`Üst Soru / Çözüm / Merkez / Kamera`** odak noktası ve bloğun sonunda cevabı donduran **`❄️ Freeze Frame` (`+1.0s / +1.5s / +2.5s`)** (`tpad` + `apad`) eklendi.
  - Timeline cetveline **`M`** tuşuyla renkli işaretçiler ekleme, **`Shift+M`** ile gezinme ve kalıcı veritabanı kaydı (`PUT /api/jobs/:id/markers`) eklendi.
- **Mini DaVinci Renk & Keskinlik Paneli (`ColorFilterService`):**
  - `Doğal`, `📐 Net Eğitim`, `☀️ Sıcak Stüdyo` ve `⚡ Pop Kontrast` profilleri hem monitörde anlık CSS filtre önizlemesiyle hem render'da FFmpeg `eq + unsharp` ile uygulanır.

### v2.0.0 — 2026-12-10
#### Modüler Mimari Refactoring
- Frontend `page.tsx` monoliti (`2.953` satır → `~1.800` satır) ayrı hook'lara (`useTimelineHistory`, `useNlePlayback`, `useNleShortcuts`) ve stüdyo bileşenlerine (`StudioHeader`, `QuickMediaShelf`, `InspectorPanel`, `FillerWarningsPanel`) bölündü.
- Backend `VideoProcessorService` içinden `AudioFilterService` ve `TimelineSegmentService` uzman servisleri ayrıştırıldı.

#### Yeni Kurgu, Ses & Yapay Zeka Özellikleri
- **50 Adımlık Geri Al / İleri Al (`Cmd+Z` / `Cmd+Shift+Z`):** Segment düzenlemeleri ve Intro/Outro ekleme-çıkarma işlemleri için tam geçmiş + üst barda adım sayaçlı Undo/Redo butonları.
- **Mikro Ses Yumuşatma (De-Click Crossfade):** Her kesim klibinin giriş/çıkışına `15ms / 18ms` half-sine `afade` eklenerek kesim noktalarındaki "çıt/tık" sesleri ortadan kaldırıldı.
- **Eğitmen Stüdyo Sesi (Broadcast Voice Preset):** Ayarlara 3 ses profili eklendi: `Doğal`, `🎙 Eğitmen` (`highpass 85Hz`, `afftdn`, `240Hz` çamur temizliği, `3.2kHz` konuşma netliği EQ, broadcast kompresör, `-14 LUFS`) ve `🎧 Podcast`.
- **"ııı / eee" & Özel Kelime Uyarı Sistemi + Tek Tıkla Kes:**
  - `detect_fillers.py` içine ZCR (sıfır-geçiş oranı) + RMS analizi eklenerek nefes/kalem seslerinden gerçek *"ııı / eee"* sesli tereddütleri ayrıştırıldı.
  - Sağ panelde yeni **`Uyarı`** sekmesi (`FillerWarningsPanel`) ve timeline cetvelinde tıklanabilir **sarı uyarı iğneleri** eklendi.
  - Özelleştirilebilir uyarı kelime listesi (`ııı, eee, şey, hani, yani, işte` + özel kelimeler), Whisper önbelleği üzerinden anlık tarama (`POST /jobs/:id/scan-fillers`), satır başı `▶ Dinle / ✂ Kes / ✓ Yoksay` ve toplu *"Tüm 'ııı / Tereddüt' Seslerini Kes"* aksiyonu.
- **Akıllı Yazım Hızlandırma (`F` Kısayolu):** Tahtada/tablette denklem yazarken sessiz anları kesmek yerine `3x` akıcı hızlandırma + *"2 sn+ Yazım Sessizliklerini 3x Hızlandır"* toplu butonu.
- **9:16 Matematik Kapak Şablonları:** Kapak Stüdyosu'na dikey videolar için otomatik 9:16 modu ve 3 yeni şablon eklendi: **`🎯 Sınav Bandı`**, **`📐 Minimal Soru`** ve OBS renk temalarıyla uyumlu **`✨ OBS Neon`**.

### v1.5.0 — 2026-12-10
- **Premiere / DaVinci NLE UX Yükseltmesi (3 Faz):** Canlı playhead scrubbing, tıklanan tam saniyeye gitme, imleç merkezli `40x` zoom, oynatma sırasında otomatik sayfa kaydırma (Auto-Scroll), sürüklenebilir timeline yüksekliği, V1 içi ses dalga formu, `Q/W/X/P/Alt+Space` kısayolları, 9:16 sol Hızlı Intro/Outro rafı, metinden video kesme (`Altyazı → ✂ Kes`) ve üst bar kazanç özeti.
- **OBS 9:16 Dikey Video Motoru:** Ayrı `marginBeforeSec` / `marginAfterSec` / `minSilenceSec` parametreleri, FFmpeg 9.1 `-/filter_complex` uyumluluğu, yeniden analizde manuel kesimlerin korunması (`preserveManualSegments`), 9:16 Intro/Outro birleştirme ve `libx264 -crf 19 -preset veryfast` akıllı sıkıştırma (`~83 MB → ~12 MB`, SSIM `0.998+`).
