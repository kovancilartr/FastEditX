"use client";

import React, { useState } from "react";
import {
  Sparkles,
  Volume2,
  ZoomIn,
  Play,
  RotateCcw,
  Layers,
  Wand2,
  BellRing,
} from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import {
  CalloutType,
  SfxEffect,
  TimelineSegment,
  TransitionEffect,
} from "@/types/fasteditx";
import { getSfxUrl } from "@/lib/api";

interface EffectsStudioSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  segment: TimelineSegment | null;
  readOnly?: boolean;
  onUpdateEffect: (
    id: string,
    patch: {
      transition?: TransitionEffect;
      transitionDuration?: number;
      zoom?: number;
      zoomFocus?: "center" | "top" | "middle" | "bottom";
      freezeEndSec?: number;
      sfx?: SfxEffect;
      sfxVolume?: number;
      callout?: CalloutType;
      calloutText?: string;
    },
  ) => void;
  onPreviewTransition: (tr: TransitionEffect, dur: number) => void;
  onApplyTransitionToAll?: (tr: TransitionEffect, dur: number) => void;
  onAutoWhooshTransitions?: () => void;
}

export const TRANSITION_GROUPS: Array<{
  title: string;
  items: Array<{ id: TransitionEffect; label: string }>;
}> = [
  {
    title: "🔥 CapCut Popüler (Hızlı & Dinamik)",
    items: [
      { id: "none", label: "Yok (Keskin)" },
      { id: "hblur", label: "💨 Blur Whip" },
      { id: "custom_whip", label: "⚡ Hızlı Whip-Pan" },
      { id: "custom_flash", label: "📸 Kamera Flaş" },
      { id: "custom_glitch", label: "👾 RGB Glitch" },
      { id: "hlwind", label: "🌪 Rüzgar Sol" },
      { id: "hrwind", label: "🌪 Rüzgar Sağ" },
      { id: "vuwind", label: "🌪 Rüzgar Yukarı" },
      { id: "zoomin", label: "🔍 Zoom Geçişi" },
    ],
  },
  {
    title: "🎬 Klasik & Sinematik",
    items: [
      { id: "fade", label: "Yumuşak Geçiş" },
      { id: "fadefast", label: "Hızlı Karışma" },
      { id: "fadeblack", label: "Siyaha Karart" },
      { id: "fadewhite", label: "Beyaz Flaş" },
      { id: "fadegrays", label: "Gri Sinema" },
      { id: "dissolve", label: "Erime (Dissolve)" },
    ],
  },
  {
    title: "➡️ Kaydırma & Süpürme",
    items: [
      { id: "slideleft", label: "Sola Kaydır" },
      { id: "slideright", label: "Sağa Kaydır" },
      { id: "slideup", label: "Yukarı Kaydır" },
      { id: "slidedown", label: "Aşağı Kaydır" },
      { id: "smoothleft", label: "Akıcı Sol" },
      { id: "smoothright", label: "Akıcı Sağ" },
      { id: "smoothup", label: "Akıcı Yukarı" },
      { id: "wipeleft", label: "Sola Süpür" },
      { id: "wiperight", label: "Sağa Süpür" },
      { id: "wipeup", label: "Yukarı Süpür" },
    ],
  },
  {
    title: "🃏 Kapak & Perde Açılma",
    items: [
      { id: "coverleft", label: "Kapak Sol" },
      { id: "coverright", label: "Kapak Sağ" },
      { id: "coverup", label: "Kapak Yukarı" },
      { id: "revealleft", label: "Açılma Sol" },
      { id: "revealright", label: "Açılma Sağ" },
      { id: "revealup", label: "Açılma Yukarı" },
      { id: "horzopen", label: "Yatay Perde" },
      { id: "vertopen", label: "Dikey Perde" },
    ],
  },
  {
    title: "✨ Geometrik & Diyagonal",
    items: [
      { id: "circleopen", label: "Daire Açılma" },
      { id: "circleclose", label: "Daire Kapanma" },
      { id: "circlecrop", label: "Daire Kırpma" },
      { id: "rectcrop", label: "Kutu Kırpma" },
      { id: "diagtl", label: "Çapraz Sol Üst" },
      { id: "diagtr", label: "Çapraz Sağ Üst" },
      { id: "diagbl", label: "Çapraz Sol Alt" },
      { id: "hlslice", label: "Yatay Dilim" },
      { id: "vuslice", label: "Dikey Dilim" },
      { id: "radial", label: "Radyal Döndür" },
      { id: "pixelize", label: "Pikselleştir" },
      { id: "squeezeh", label: "Yatay Sıkıştır" },
      { id: "squeezev", label: "Dikey Sıkıştır" },
    ],
  },
];

export const SFX_ITEMS: Array<{
  id: SfxEffect;
  label: string;
  desc: string;
}> = [
  { id: "none", label: "Ses Efekti Yok", desc: "Blok girişinde ekstra ses çalmaz" },
  { id: "whoosh", label: "Whoosh (Geçiş)", desc: "Kaydırma ve zoom geçişleri için ideal" },
  { id: "pop", label: "Pop (Baloncuk)", desc: "Vurgu ve ekrana bilgi çıkışları için" },
  { id: "ding", label: "Ding (Zil / +1 Net)", desc: "Doğru şık ve kritik formül vurgusu" },
  { id: "click", label: "Click (Keskin Tık)", desc: "Adım adım madde ve işlem geçişi" },
  { id: "alert", label: "Uyarı (ÖSYM Tuzağı)", desc: "Dikkat çekici çift tonlu uyarı" },
  { id: "riser", label: "Riser (Gerilim)", desc: "Önemli soru veya çözüm öncesi yükseliş" },
];

export function getTransitionLabel(tr?: TransitionEffect): string {
  if (!tr || tr === "none") return "Yok";
  for (const g of TRANSITION_GROUPS) {
    const found = g.items.find((i) => i.id === tr);
    if (found) return found.label;
  }
  return tr;
}

export const CALLOUT_ITEMS: Array<{
  id: CalloutType;
  label: string;
  defaultText: string;
  badgeClass: string;
  desc: string;
}> = [
  {
    id: "none",
    label: "Bant Yok",
    defaultText: "",
    badgeClass: "bg-slate-800 text-slate-300",
    desc: "Ekrana ekstra bilgi bandı basmaz",
  },
  {
    id: "subscribe",
    label: "🔔 Abone Ol & Beğen",
    defaultText: "ABONE OL & BEGEN",
    badgeClass: "bg-rose-600 text-white",
    desc: "YouTube tarzı kırmızı abone ol hatırlatması",
  },
  {
    id: "trap",
    label: "⚠️ ÖSYM Tuzağı!",
    defaultText: "OSYM TUZAGINA DIKKAT!",
    badgeClass: "bg-amber-600 text-white",
    desc: "Öğrencilerin en çok hata yaptığı kritik nokta",
  },
  {
    id: "plus1net",
    label: "⚡ +1 Net Kuralı",
    defaultText: "+1 NET GARANTI KURAL",
    badgeClass: "bg-blue-600 text-white",
    desc: "Sınavda kesin çıkan formül / kural vurgusu",
  },
  {
    id: "tip",
    label: "💡 Pratik İpucu",
    defaultText: "PRATIK COZUM IPUCU",
    badgeClass: "bg-emerald-600 text-white",
    desc: "Zaman kazandıran pratik çözüm notu",
  },
];

export function getCalloutLabel(c?: CalloutType): string {
  if (!c || c === "none") return "";
  return CALLOUT_ITEMS.find((i) => i.id === c)?.label || c;
}

export function getSfxLabel(sfx?: SfxEffect): string {
  if (!sfx || sfx === "none") return "";
  return SFX_ITEMS.find((i) => i.id === sfx)?.label.split(" ")[0] || sfx;
}

export function EffectsStudioSheet({
  open,
  onOpenChange,
  segment,
  readOnly = false,
  onUpdateEffect,
  onPreviewTransition,
  onApplyTransitionToAll,
  onAutoWhooshTransitions,
}: EffectsStudioSheetProps) {
  const [tab, setTab] = useState<"transitions" | "zoom" | "sfx" | "callouts">(
    "transitions",
  );

  const playSfxPreview = (id: SfxEffect, vol = 0.55) => {
    if (id === "none") return;
    try {
      const audio = new Audio(getSfxUrl(id));
      audio.volume = Math.min(1, Math.max(0.1, vol));
      audio.play().catch(() => {});
    } catch {
      // ignore
    }
  };

  if (!segment) return null;

  const curTr = segment.transition || "none";
  const curDur = segment.transitionDuration || 0.8;
  const curZoom = segment.zoom || 1;
  const curSfx = segment.sfx || "none";
  const curVol = segment.sfxVolume ?? 0.45;
  const curCallout = segment.callout || "none";
  const curCalloutText = segment.calloutText || "";

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="bg-[#0f141c] border-l border-slate-800 text-slate-100 w-[420px] sm:w-[480px] max-w-[95vw] flex flex-col p-0">
        <SheetHeader className="px-6 py-4 border-b border-slate-800">
          <SheetTitle className="text-white flex items-center gap-2 text-base">
            <Sparkles className="w-4 h-4 text-fuchsia-400" />
            Efekt &amp; Ses (SFX) Stüdyosu
          </SheetTitle>
          <SheetDescription className="text-slate-400 text-xs">
            Seçili bloğa 18 geçiş efekti, vurgu zoom ve %100 telifsiz ses efektleri uygula.
          </SheetDescription>
        </SheetHeader>

        {/* Tabs */}
        <div className="px-6 pt-3 pb-2 border-b border-slate-800/80 grid grid-cols-4 gap-1 bg-[#0b0f14]">
          <button
            type="button"
            onClick={() => setTab("transitions")}
            className={`py-2 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer transition-colors ${
              tab === "transitions"
                ? "bg-fuchsia-600 text-white"
                : "bg-slate-900 text-slate-400 hover:text-white"
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            Geçiş
          </button>
          <button
            type="button"
            onClick={() => setTab("zoom")}
            className={`py-2 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer transition-colors ${
              tab === "zoom"
                ? "bg-indigo-600 text-white"
                : "bg-slate-900 text-slate-400 hover:text-white"
            }`}
          >
            <ZoomIn className="w-3.5 h-3.5" />
            Zoom
          </button>
          <button
            type="button"
            onClick={() => setTab("sfx")}
            className={`py-2 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer transition-colors ${
              tab === "sfx"
                ? "bg-cyan-600 text-white"
                : "bg-slate-900 text-slate-400 hover:text-white"
            }`}
          >
            <Volume2 className="w-3.5 h-3.5" />
            SFX
          </button>
          <button
            type="button"
            onClick={() => setTab("callouts")}
            className={`py-2 rounded-lg text-[11px] font-bold flex items-center justify-center gap-1 cursor-pointer transition-colors ${
              tab === "callouts"
                ? "bg-amber-500 text-slate-950"
                : "bg-slate-900 text-slate-400 hover:text-white"
            }`}
          >
            <BellRing className="w-3.5 h-3.5" />
            Bant
          </button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
          {tab === "transitions" && (
            <>
              {/* Transition Duration */}
              {curTr !== "none" && (
                <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-800 space-y-2">
                  <div className="flex justify-between text-xs">
                    <span className="text-slate-300 font-semibold">Geçiş Süresi</span>
                    <span className="font-mono font-bold text-fuchsia-400">
                      {curDur} sn
                    </span>
                  </div>
                  <div className="grid grid-cols-5 gap-1.5">
                    {[0.3, 0.5, 0.8, 1.0, 1.2].map((dur) => (
                      <button
                        key={dur}
                        type="button"
                        disabled={readOnly}
                        onClick={() => {
                          onUpdateEffect(segment.id, { transitionDuration: dur });
                          onPreviewTransition(curTr, dur);
                        }}
                        className={`py-1.5 rounded-lg text-[11px] font-mono font-bold cursor-pointer transition-colors ${
                          Math.abs(curDur - dur) < 0.05
                            ? "bg-fuchsia-500 text-white"
                            : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                        }`}
                      >
                        {dur}s
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {TRANSITION_GROUPS.map((group) => (
                <div key={group.title} className="space-y-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    {group.title}
                  </span>
                  <div className="grid grid-cols-2 gap-1.5">
                    {group.items.map((item) => {
                      const active = curTr === item.id;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          disabled={readOnly}
                          onClick={() => {
                            onUpdateEffect(segment.id, {
                              transition: item.id,
                              transitionDuration: curDur,
                            });
                            if (item.id !== "none") {
                              onPreviewTransition(item.id, curDur);
                            }
                          }}
                          className={`px-3 py-2 rounded-xl border text-left text-xs font-semibold cursor-pointer transition-all disabled:opacity-40 ${
                            active
                              ? "border-fuchsia-500 bg-fuchsia-500/20 text-white"
                              : "border-slate-800 bg-slate-900/60 text-slate-300 hover:border-slate-700 hover:text-white"
                          }`}
                        >
                          {item.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              ))}

              {curTr !== "none" && onApplyTransitionToAll && !readOnly && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => onApplyTransitionToAll(curTr, curDur)}
                  className="w-full h-9 text-xs font-bold bg-fuchsia-500/10 border-fuchsia-500/40 text-fuchsia-300 hover:bg-fuchsia-500/20"
                >
                  <Wand2 className="w-3.5 h-3.5 mr-1.5" />
                  Bu Geçişi Tüm Bloklara Uygula
                </Button>
              )}
            </>
          )}

          {tab === "zoom" && (
            <div className="space-y-3">
              <p className="text-xs text-slate-400">
                Önemli formül veya kural anlatırken ekrana yakınlaşma (Punch-In Zoom) uygula:
              </p>
              <div className="grid grid-cols-1 gap-2">
                {[
                  { val: 1, label: "1.0x — Normal (Zoom Yok)", desc: "Standart kadraj" },
                  { val: 1.15, label: "1.15x — Hafif Vurgu", desc: "Doğal ve göz yormayan yakınlaşma" },
                  { val: 1.25, label: "1.25x — Orta Vurgu", desc: "YouTube soru çözümlerinde en popüler" },
                  { val: 1.35, label: "1.35x — Güçlü Vurgu", desc: "Kritik işlem / formül vurgusu" },
                  { val: 1.5, label: "1.50x — Dramatik Zoom", desc: "Maksimum dikkat çekici yakınlaşma" },
                ].map((z) => {
                  const active = Math.abs(curZoom - z.val) < 0.02;
                  return (
                    <button
                      key={z.val}
                      type="button"
                      disabled={readOnly}
                      onClick={() => onUpdateEffect(segment.id, { zoom: z.val })}
                      className={`p-3 rounded-xl border text-left transition-all cursor-pointer disabled:opacity-40 ${
                        active
                          ? "border-indigo-500 bg-indigo-500/20 text-white"
                          : "border-slate-800 bg-slate-900/60 text-slate-300 hover:border-slate-700"
                      }`}
                    >
                      <div className="text-xs font-bold">{z.label}</div>
                      <div className="text-[10px] text-slate-400 mt-0.5">
                        {z.desc}
                      </div>
                    </button>
                  );
                })}
              </div>

              {/* Focus Point Selector (Paket 4) */}
              {curZoom > 1.02 && (
                <div className="p-3 rounded-xl bg-slate-900/70 border border-indigo-500/30 space-y-2">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-indigo-300">
                    Zoom Odak Noktası (Nereye Yaklaşsın?)
                  </span>
                  <div className="grid grid-cols-4 gap-1.5">
                    {(
                      [
                        { id: "top", label: "Üst Soru" },
                        { id: "middle", label: "Çözüm" },
                        { id: "center", label: "Merkez" },
                        { id: "bottom", label: "Kamera" },
                      ] as const
                    ).map((f) => {
                      const active = (segment.zoomFocus || "center") === f.id;
                      return (
                        <button
                          key={f.id}
                          type="button"
                          disabled={readOnly}
                          onClick={() =>
                            onUpdateEffect(segment.id, { zoomFocus: f.id })
                          }
                          className={`py-1.5 rounded-lg text-[10px] font-bold cursor-pointer transition-colors ${
                            active
                              ? "bg-indigo-500 text-white"
                              : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                          }`}
                        >
                          {f.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Freeze Frame at Segment End (Paket 4) */}
              <div className="p-3 rounded-xl bg-slate-900/70 border border-cyan-500/30 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[10px] font-bold uppercase tracking-wider text-cyan-300">
                    ❄️ Cevap Karesini Dondur (Freeze Frame)
                  </span>
                  <span className="text-[10px] font-mono text-cyan-200 font-bold">
                    {segment.freezeEndSec ? `+${segment.freezeEndSec}s` : "Kapalı"}
                  </span>
                </div>
                <p className="text-[10px] text-slate-400">
                  Bloğun son karesini dondurur — öğrenciler çözümü/cevabı rahatça ekran görüntüsü alabilir.
                </p>
                <div className="grid grid-cols-4 gap-1.5">
                  {[0, 1.0, 1.5, 2.5].map((sec) => {
                    const active = Math.abs((segment.freezeEndSec || 0) - sec) < 0.05;
                    return (
                      <button
                        key={sec}
                        type="button"
                        disabled={readOnly}
                        onClick={() =>
                          onUpdateEffect(segment.id, { freezeEndSec: sec })
                        }
                        className={`py-1.5 rounded-lg text-[10px] font-mono font-bold cursor-pointer transition-colors ${
                          active
                            ? "bg-cyan-500 text-slate-950"
                            : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                        }`}
                      >
                        {sec === 0 ? "Kapalı" : `+${sec}s`}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          )}

          {tab === "sfx" && (
            <div className="space-y-3">
              {/* Volume slider */}
              <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-800 space-y-2">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-300 font-semibold">
                    Ses Efekti Seviyesi
                  </span>
                  <span className="font-mono font-bold text-cyan-400">
                    %{Math.round(curVol * 100)}
                  </span>
                </div>
                <Slider
                  value={[Math.round(curVol * 100)]}
                  min={15}
                  max={100}
                  step={5}
                  disabled={readOnly}
                  onValueChange={(v) => {
                    const pct = Array.isArray(v) ? v[0] : v;
                    onUpdateEffect(segment.id, {
                      sfxVolume: Number((pct / 100).toFixed(2)),
                    });
                  }}
                />
              </div>

              <div className="space-y-2">
                {SFX_ITEMS.map((item) => {
                  const active = curSfx === item.id;
                  return (
                    <div
                      key={item.id}
                      onClick={() => {
                        if (readOnly) return;
                        onUpdateEffect(segment.id, {
                          sfx: item.id,
                          sfxVolume: curVol,
                        });
                        playSfxPreview(item.id, curVol);
                      }}
                      className={`p-3 rounded-xl border flex items-center justify-between gap-3 cursor-pointer transition-all ${
                        active
                          ? "border-cyan-500 bg-cyan-500/15 text-white"
                          : "border-slate-800 bg-slate-900/60 text-slate-300 hover:border-slate-700"
                      }`}
                    >
                      <div className="min-w-0">
                        <p className="text-xs font-bold">{item.label}</p>
                        <p className="text-[10px] text-slate-400 mt-0.5">
                          {item.desc}
                        </p>
                      </div>
                      {item.id !== "none" && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            playSfxPreview(item.id, curVol);
                          }}
                          className="h-8 px-2.5 rounded-lg bg-slate-800 hover:bg-cyan-600 text-slate-200 hover:text-white text-[10px] font-bold flex items-center gap-1 shrink-0 cursor-pointer"
                        >
                          <Play className="w-3 h-3" />
                          Dinle
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              {onAutoWhooshTransitions && !readOnly && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={onAutoWhooshTransitions}
                  className="w-full h-9 text-xs font-bold bg-cyan-500/10 border-cyan-500/40 text-cyan-300 hover:bg-cyan-500/20"
                >
                  <Volume2 className="w-3.5 h-3.5 mr-1.5" />
                  Geçişli Tüm Bloklara Otomatik Whoosh Ekle
                </Button>
              )}
            </div>
          )}

          {tab === "callouts" && (
            <div className="space-y-3">
              <p className="text-xs text-slate-400">
                Bu bloğun girişinde sol alt köşede 4.5 saniye boyunca görünecek şık bilgi/abone ol bandı seç:
              </p>

              <div className="space-y-2">
                {CALLOUT_ITEMS.map((item) => {
                  const active = curCallout === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      disabled={readOnly}
                      onClick={() =>
                        onUpdateEffect(segment.id, {
                          callout: item.id,
                          calloutText:
                            item.id === "none"
                              ? ""
                              : curCalloutText || item.defaultText,
                        })
                      }
                      className={`w-full p-3 rounded-xl border text-left transition-all cursor-pointer disabled:opacity-40 ${
                        active
                          ? "border-amber-400 bg-amber-500/15 text-white"
                          : "border-slate-800 bg-slate-900/60 text-slate-300 hover:border-slate-700"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="text-xs font-bold">{item.label}</span>
                        {item.id !== "none" && (
                          <span
                            className={`px-2 py-0.5 rounded text-[9px] font-black ${item.badgeClass}`}
                          >
                            ÖNİZLEME
                          </span>
                        )}
                      </div>
                      <p className="text-[10px] text-slate-400 mt-0.5">
                        {item.desc}
                      </p>
                    </button>
                  );
                })}
              </div>

              {curCallout !== "none" && (
                <div className="space-y-1.5 p-3 rounded-xl bg-slate-900/70 border border-slate-800">
                  <label className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                    Bant Yazısı (İstersen Özelleştir)
                  </label>
                  <input
                    type="text"
                    disabled={readOnly}
                    value={curCalloutText}
                    onChange={(e) =>
                      onUpdateEffect(segment.id, { calloutText: e.target.value })
                    }
                    placeholder="örn: ABONE OL & BEGEN"
                    className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-xs font-bold text-white focus:outline-none focus:ring-1 focus:ring-amber-400"
                  />
                </div>
              )}
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-slate-800 bg-[#0b0f14] flex items-center gap-2">
          <Button
            type="button"
            variant="outline"
            disabled={readOnly}
            onClick={() =>
              onUpdateEffect(segment.id, {
                transition: "none",
                zoom: 1,
                sfx: "none",
                callout: "none",
                calloutText: "",
              })
            }
            className="h-9 px-3 text-xs font-bold bg-slate-900 border-slate-700 text-slate-300 hover:text-rose-300 gap-1"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            Sıfırla
          </Button>
          <Button
            type="button"
            onClick={() => onOpenChange(false)}
            className="flex-1 h-9 text-xs font-bold bg-slate-800 hover:bg-slate-700 text-white"
          >
            Tamam
          </Button>
        </div>
      </SheetContent>
    </Sheet>
  );
}
