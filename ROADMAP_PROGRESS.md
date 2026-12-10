# FastEditX v2 — Geliştirme Yol Haritası & İlerleme Takibi

> **Kullanım:** Yeni oturumda veya kredi yenilendiğinde *"ROADMAP_PROGRESS.md dosyasından kaldığımız yerden devam edelim"* demen yeterli. Her tamamlanan adım `[x]` olarak güncellenir.

**Son Güncelleme:** 2026-12-11
**Aktif Aşama:** v3.0.0 TAMAMLANDI (v2 + v3 Pro NLE & CapCut Paketleri 1–5 Hazır!)

---

## v3.0.0 — Pro NLE & CapCut Paketi (Tamamlandı)
- [x] **Paket 1 — 45+ CapCut/FFmpeg Geçişleri & Klip Arası `+⚡` Pimi:** `transition-builder.service.ts` + `transitionPreview.ts` (`hblur`, `hlwind`, `custom_glitch`, `custom_flash`, `custom_whip`, `reveal*`, `diag*`, `vertblinds` fix) + timeline cut-point transition pill
- [x] **Paket 2 — CapCut Kelime-Kelime Karaoke Altyazı & Matematik Sözlüğü:** `subtitle-ass.service.ts` (`KARAOKE_POP`, `PILL_BOX`, `OBS_SAFE`, Türkçe matematik terim düzeltme, canlı kelime vurgulu önizleme)
- [x] **Paket 3 — A2 Arka Plan Müziği & FFmpeg Auto-Ducking:** 3 hazır telifsiz odak müziği + MP3/WAV yükleme + `sidechaincompress` otomatik ses bastırma (`MusicAndColorSection.tsx`)
- [x] **Paket 4 — Odak Noktalı Zoom + Freeze Frame + Marker (`M`):** `zoomFocus` (`top/middle/center/bottom`), `freezeEndSec` (`tpad+apad`), `M` / `Shift+M` işaretçileri (`markersJson`)
- [x] **Paket 5 — Mini DaVinci Renk & Keskinlik Paneli:** `color-filter.service.ts` (`CRISP_EDU`, `WARM_STUDIO`, `HIGH_CONTRAST`) + canlı monitör CSS önizleme

---

## Aşama 0 — Modüler Mimari Refactoring (Büyük Dosyaları Bölme)
- [x] **0.1 Frontend Hooks:** `useTimelineHistory.ts`, `useNlePlayback.ts`, `useNleShortcuts.ts` oluşturuldu ve `page.tsx`'e bağlandı
- [x] **0.2 Frontend Studio Bileşenleri:** `StudioHeader.tsx`, `QuickMediaShelf.tsx`, `InspectorPanel.tsx`, `FillerWarningsPanel.tsx` çıkarıldı (`page.tsx` 2953 -> ~1800 satır)
- [ ] **0.3 (Opsiyonel İleri Temizlik) Frontend Timeline Alt Bileşenleri:** `NleTimelineDock.tsx` içinden `TimelineToolbar.tsx`, `TimelineRuler.tsx`, `TimelineWaveformCanvas.tsx` ayırma
- [x] **0.4 Backend Video Servisleri:** `audio-filter.service.ts` + `timeline-segment.service.ts` çıkarıldı ve `VideoModule` + `VideoProcessorService`'e bağlandı
- [x] **0.5 Refactor Doğrulama:** `frontend` + `backend` `npx tsc --noEmit` + `detect_fillers.py` `py_compile` sıfır hata

## Aşama 1 — Madde 1 (Undo/Redo) & Madde 5 (Akıllı Hızlandırma)
- [x] **1.1 Undo/Redo (`Cmd+Z` / `Cmd+Shift+Z`):** 50 adımlık `draftSegments` + `chainedClips` geçmişi + Header & Toolbar butonları
- [x] **1.2 Akıllı 3x Hızlandırma (`F` kısayolu):** `KEEP <-> SPEED (3x/4x/2x)` hızlı geçiş + sağ panel `1.5x–6x` hız seçici + *"2 sn+ Yazım Sessizliklerini 3x Hızlandır"* toplu butonu + satır başı `3x` butonu

## Aşama 2 — Madde 2 (Ses Crossfade) & Madde 4 (Eğitmen Stüdyo Sesi)
- [x] **2.1 Mikro Ses Crossfade (De-Click):** `audio-filter.service.ts` içinde her kesim klibine `15ms/18ms` güvenli half-sine `afade` (in/out)
- [x] **2.2 Eğitmen Stüdyo Sesi (`STUDIO_VOICE` / `PODCAST_WARM`):** Highpass 85Hz + afftdn + 240Hz/3.2kHz EQ + broadcast compressor + `-14 LUFS` loudnorm; Prisma + Settings seçimi

## Aşama 3 — Madde 3 ("ııı / eee" & Özel Kelime Uyarıları + Tek Tıkla Kes)
- [x] **3.1 `detect_fillers.py` Geliştirme:** ZCR + RMS ile gerçek "ııı/eee" sesli tereddüt ayrımı + kelime zaman damgaları (`words`) + tekrar kelime tespiti
- [x] **3.2 Backend Uyarı Akışı:** `fillerWarningsJson`, `customFillerWords`, `POST /jobs/:id/scan-fillers` (Whisper cache üzerinden anlık özel kelime tarama)
- [x] **3.3 `FillerWarningsPanel.tsx` & Timeline İşaretçileri:** Sarı uyarı kartları, özelleştirilebilir kelime ekle/sil, `▶ Dinle` / `✂ Kes` / `✓ Yoksay`, toplu *"Tüm 'ııı / Tereddüt' Seslerini Kes"* + Timeline cetvelinde sarı uyarı iğneleri

## Aşama 4 — Madde 8 (9:16 Matematik Kapak / Thumbnail Şablonları)
- [x] **4.1 `thumbnail/mathTemplates.ts`:** 3 hazır 1080x1920 şablon (`🎯 Sınav Bandı`, `📐 Minimal Soru`, `✨ OBS Neon`) + 4 OBS uyumlu renk paleti
- [x] **4.2 `AiThumbnailSeoSheet.tsx` Entegrasyonu:** Dikey 9:16 otomatik başlangıç, videodan kare seçici, tek tık PNG indirme

---

## Tamamlanan Önceki Fazlar (Referans)
- [x] OBS 9:16 Dikey Ayrı Padding (`marginBeforeSec`, `marginAfterSec`, `minSilenceSec`) + FFmpeg 9.1 `-/filter_complex` fix
- [x] `preserveManualSegments` (Tekrar analizde manuel kesimlerin korunması)
- [x] 9:16 TikTok/Reels Intro/Outro birleştirme + Akıllı CRF 19 sıkıştırma (~83MB -> ~12MB)
- [x] Premiere/DaVinci UX Planı Faz 1, 2, 3 (Scrubbing, Zoom, Auto-Scroll, Q/W/X/P/Alt+Space, 9:16 Studio, Metinden Kesme, Hızlı Outro Rafı)
