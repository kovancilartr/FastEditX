"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  Scissors,
  Gauge,
  Sparkles,
  Volume2,
  MonitorPlay,
  Smartphone,
  SlidersHorizontal,
  MessageSquareOff,
  Captions,
  Image as ImageIcon,
  Upload,
  Trash2,
  Save,
  Check,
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
import { Switch } from "@/components/ui/switch";
import { Separator } from "@/components/ui/separator";
import { ColorProfile, Preset } from "@/types/fasteditx";
import { MusicAndColorSection } from "@/components/settings/MusicAndColorSection";
import {
  createPreset,
  deleteChannelLogo,
  deleteMediaSlot,
  fetchLogoStatus,
  fetchMediaSlotStatus,
  getChannelLogoUrl,
  uploadChannelLogo,
  uploadMediaSlot,
} from "@/lib/api";

export interface EditSettingsState {
  editMode: "CUT" | "SPEED_SILENCE";
  silenceThreshold: number;
  silentSpeed: number;
  useMotionDetection: boolean;
  marginSec: number;
  marginBeforeSec: number;
  marginAfterSec: number;
  minSilenceSec: number;
  denoiseAudio: boolean;
  denoiseEngine: "FFMPEG" | "AI_STUDIO";
  audioProfile: "NATURAL" | "STUDIO_VOICE" | "PODCAST_WARM";
  normalizeAudio: boolean;
  removeFillers: boolean;
  customFillerWords: string;
  outputYoutube: boolean;
  outputTiktok: boolean;
  burnSubtitles: boolean;
  subtitleTheme: "KARAOKE_POP" | "PILL_BOX" | "HORMOZI" | "MINIMAL" | "NEON" | "BOXED";
  subtitlePosition: "TOP" | "CENTER" | "OBS_SAFE" | "BOTTOM";
  useChannelLogo: boolean;
  useIntro: boolean;
  useOutro: boolean;
  bgMusicFile: string;
  bgMusicVolume: number;
  bgMusicAutoDuck: boolean;
  colorProfile: ColorProfile;
  tiktokHeaderText: string;
}

interface SettingsSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  presets: Preset[];
  selectedPresetId: string;
  onSelectPreset: (id: string) => void;
  onPresetCreated?: (preset: Preset) => void;
  settings: EditSettingsState;
  onChange: (patch: Partial<EditSettingsState>) => void;
  hasActiveJob: boolean;
  onApplyToActiveJob?: () => void;
  isApplying?: boolean;
}

export function SettingsSheet({
  open,
  onOpenChange,
  presets,
  selectedPresetId,
  onSelectPreset,
  onPresetCreated,
  settings,
  onChange,
  hasActiveJob,
  onApplyToActiveJob,
  isApplying = false,
}: SettingsSheetProps) {
  const [hasLogo, setHasLogo] = useState(false);
  const [hasIntro, setHasIntro] = useState(false);
  const [hasOutro, setHasOutro] = useState(false);
  const [uploadingSlot, setUploadingSlot] = useState<"intro" | "outro" | null>(null);
  const [logoVersion, setLogoVersion] = useState(1);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [showSavePreset, setShowSavePreset] = useState(false);
  const [newPresetName, setNewPresetName] = useState("");
  const [presetSaved, setPresetSaved] = useState(false);
  const logoInputRef = useRef<HTMLInputElement>(null);
  const introInputRef = useRef<HTMLInputElement>(null);
  const outroInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    fetchLogoStatus()
      .then((res) => setHasLogo(res.exists))
      .catch(() => {});
    fetchMediaSlotStatus()
      .then((res) => {
        setHasIntro(res.hasIntro);
        setHasOutro(res.hasOutro);
      })
      .catch(() => {});
  }, [open]);

  const handleSaveNewPreset = async () => {
    if (!newPresetName.trim()) return;
    try {
      const created = await createPreset({
        name: newPresetName.trim(),
        editMode: settings.editMode,
        silenceThreshold: settings.silenceThreshold,
        silentSpeed: settings.silentSpeed,
        useMotionDetection: settings.useMotionDetection,
        marginSec: settings.marginSec,
        marginBeforeSec: settings.marginBeforeSec,
        marginAfterSec: settings.marginAfterSec,
        minSilenceSec: settings.minSilenceSec,
        denoiseAudio: settings.denoiseAudio,
        denoiseEngine: settings.denoiseEngine,
        normalizeAudio: settings.normalizeAudio,
        removeFillers: settings.removeFillers,
        outputYoutube: settings.outputYoutube,
        outputTiktok: settings.outputTiktok,
        burnSubtitles: settings.burnSubtitles,
        subtitleTheme: settings.subtitleTheme,
        subtitlePosition: settings.subtitlePosition,
        useChannelLogo: settings.useChannelLogo,
        useIntro: settings.useIntro,
        useOutro: settings.useOutro,
        tiktokHeaderText: settings.tiktokHeaderText || null,
      });
      onPresetCreated?.(created);
      setNewPresetName("");
      setShowSavePreset(false);
      setPresetSaved(true);
      setTimeout(() => setPresetSaved(false), 2000);
    } catch {
      // ignore
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="bg-[#0f141c] border-l border-slate-800 text-slate-100 w-[380px] sm:w-[430px] flex flex-col p-0">
        <SheetHeader className="px-6 py-5 border-b border-slate-800">
          <SheetTitle className="text-white flex items-center gap-2 text-base">
            <SlidersHorizontal className="w-4 h-4 text-cyan-400" />
            Kurgu &amp; Çıktı Ayarları
          </SheetTitle>
          <SheetDescription className="text-slate-400 text-xs">
            Sessizlik eşiği, dolgu temizliği, kanal logosu ve platform çıktıları.
          </SheetDescription>
        </SheetHeader>

        <div className="flex-1 overflow-y-auto px-6 py-5 space-y-5">
          {/* Preset Selector + Save Custom Preset */}
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Hazır Şablon
              </label>
              <button
                type="button"
                onClick={() => setShowSavePreset((v) => !v)}
                className="text-[11px] font-bold text-cyan-400 hover:text-cyan-300 flex items-center gap-1 cursor-pointer"
              >
                {presetSaved ? (
                  <>
                    <Check className="w-3 h-3 text-emerald-400" />
                    Kaydedildi
                  </>
                ) : (
                  <>
                    <Save className="w-3 h-3" />
                    Şablon Kaydet
                  </>
                )}
              </button>
            </div>

            {presets.length > 0 && (
              <select
                value={selectedPresetId}
                onChange={(e) => onSelectPreset(e.target.value)}
                className="w-full bg-slate-900 border border-slate-700 text-xs rounded-xl px-3 py-2.5 text-slate-100 focus:outline-none focus:ring-2 focus:ring-cyan-500"
              >
                {presets.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            )}

            {showSavePreset && (
              <div className="flex gap-1.5 pt-1">
                <input
                  type="text"
                  value={newPresetName}
                  onChange={(e) => setNewPresetName(e.target.value)}
                  placeholder="Şablon adı (ör: TYT Hızlı TikTok)"
                  className="flex-1 bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-white focus:outline-none focus:ring-1 focus:ring-cyan-500"
                />
                <Button
                  type="button"
                  size="sm"
                  onClick={handleSaveNewPreset}
                  className="h-8 px-3 text-xs bg-cyan-600 hover:bg-cyan-500 text-white font-bold"
                >
                  Kaydet
                </Button>
              </div>
            )}
          </div>

          {/* Mode */}
          <div className="space-y-2">
            <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Sessizlik Modu
            </label>
            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                onClick={() => onChange({ editMode: "SPEED_SILENCE" })}
                className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                  settings.editMode === "SPEED_SILENCE"
                    ? "border-cyan-500 bg-cyan-500/10 text-white"
                    : "border-slate-800 bg-slate-900/60 text-slate-400 hover:border-slate-700"
                }`}
              >
                <div className="flex items-center gap-1.5 text-xs font-bold">
                  <Gauge className="w-4 h-4 text-cyan-400" />
                  Yazarken Hızlandır
                </div>
                <p className="text-[10px] text-slate-400 mt-1">
                  Sessiz anları {settings.silentSpeed}x hızlandırır
                </p>
              </button>

              <button
                type="button"
                onClick={() => onChange({ editMode: "CUT" })}
                className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                  settings.editMode === "CUT"
                    ? "border-rose-500 bg-rose-500/10 text-white"
                    : "border-slate-800 bg-slate-900/60 text-slate-400 hover:border-slate-700"
                }`}
              >
                <div className="flex items-center gap-1.5 text-xs font-bold">
                  <Scissors className="w-4 h-4 text-rose-400" />
                  Sessizliği Kes
                </div>
                <p className="text-[10px] text-slate-400 mt-1">
                  Boşlukları tamamen siler
                </p>
              </button>
            </div>
          </div>

          {/* Sliders + One-Click Smart Cut Profiles */}
          <div className="space-y-4 bg-slate-900/70 p-4 rounded-xl border border-slate-800">
            <div className="space-y-1.5">
              <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Hızlı Kesim Profili (Önerilen)
              </span>
              <div className="grid grid-cols-2 gap-1.5">
                {[
                  {
                    label: "OBS Dikey Kes",
                    sub: "9:16 · 0.15/0.25s",
                    threshold: 0.025,
                    before: 0.15,
                    after: 0.25,
                    minSil: 0.4,
                    extra: {
                      editMode: "CUT" as const,
                      useMotionDetection: false,
                      outputYoutube: false,
                      outputTiktok: true,
                    },
                  },
                  {
                    label: "Doğal Akış",
                    sub: "%1.5 · 0.20/0.35s",
                    threshold: 0.015,
                    before: 0.2,
                    after: 0.35,
                    minSil: 0.45,
                    extra: {},
                  },
                  {
                    label: "Dengeli",
                    sub: "%2 · 0.15/0.25s",
                    threshold: 0.02,
                    before: 0.15,
                    after: 0.25,
                    minSil: 0.35,
                    extra: {},
                  },
                  {
                    label: "Hızlı TikTok",
                    sub: "%3 · 0.10/0.18s",
                    threshold: 0.03,
                    before: 0.1,
                    after: 0.18,
                    minSil: 0.3,
                    extra: {},
                  },
                ].map((prof) => {
                  const isActive =
                    Math.abs((settings.silenceThreshold || 0.02) - prof.threshold) < 0.002 &&
                    Math.abs((settings.marginBeforeSec ?? 0.15) - prof.before) < 0.02 &&
                    Math.abs((settings.marginAfterSec ?? 0.25) - prof.after) < 0.02;
                  return (
                    <button
                      key={prof.label}
                      type="button"
                      onClick={() =>
                        onChange({
                          silenceThreshold: prof.threshold,
                          marginSec: Number(((prof.before + prof.after) / 2).toFixed(2)),
                          marginBeforeSec: prof.before,
                          marginAfterSec: prof.after,
                          minSilenceSec: prof.minSil,
                          ...prof.extra,
                        })
                      }
                      className={`px-2 py-1.5 rounded-lg border text-center transition-all cursor-pointer ${
                        isActive
                          ? "border-emerald-500 bg-emerald-500/15 text-emerald-200"
                          : "border-slate-700/80 bg-slate-950/60 text-slate-300 hover:border-slate-600"
                      }`}
                    >
                      <div className="text-[11px] font-bold leading-tight">
                        {prof.label}
                      </div>
                      <div className="text-[9px] text-slate-400 mt-0.5">
                        {prof.sub}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="space-y-2">
              <div className="flex justify-between text-xs">
                <span className="text-slate-300">Ses Eşiği (Hassasiyet)</span>
                <span className="font-bold text-amber-400">
                  %{Number(((settings.silenceThreshold || 0.02) * 100).toFixed(1))}
                </span>
              </div>
              <Slider
                value={[Number(((settings.silenceThreshold || 0.02) * 100).toFixed(1))]}
                min={1}
                max={10}
                step={0.5}
                onValueChange={(v) => {
                  const pct = Array.isArray(v) ? v[0] : v;
                  onChange({ silenceThreshold: Number((pct / 100).toFixed(3)) });
                }}
              />
              <p className="text-[10px] text-slate-500">
                %1.5–%2 kısık kelimeleri korur; %3+ sadece yüksek sesli kayıtlarda önerilir.
              </p>
            </div>

            {settings.editMode === "SPEED_SILENCE" && (
              <div className="space-y-2">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-300">Sessiz Kısım Hızı</span>
                  <span className="font-bold text-cyan-400">
                    {settings.silentSpeed}x
                  </span>
                </div>
                <Slider
                  value={[settings.silentSpeed]}
                  min={2}
                  max={8}
                  step={0.5}
                  onValueChange={(v) =>
                    onChange({ silentSpeed: Array.isArray(v) ? v[0] : v })
                  }
                />
              </div>
            )}

            <div className="space-y-3 rounded-lg border border-slate-800 bg-slate-950/50 p-2.5">
              <div className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-300">Kelime Öncesi Pay (Başlangıç)</span>
                  <span className="font-bold text-emerald-400">
                    {(settings.marginBeforeSec ?? 0.15).toFixed(2)} sn
                  </span>
                </div>
                <Slider
                  value={[settings.marginBeforeSec ?? 0.15]}
                  min={0.05}
                  max={0.5}
                  step={0.01}
                  onValueChange={(v) => {
                    const val = Array.isArray(v) ? v[0] : v;
                    onChange({
                      marginBeforeSec: Number(val.toFixed(2)),
                      marginSec: Number(((val + (settings.marginAfterSec ?? 0.25)) / 2).toFixed(2)),
                    });
                  }}
                />
                <p className="text-[10px] text-slate-500">
                  Sessizlikten sonraki ilk kelimenin başlangıcı kesilmesin diye bırakılan pay.
                </p>
              </div>

              <div className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-300">Cümle Sonrası Pay (Bitiş)</span>
                  <span className="font-bold text-indigo-400">
                    {(settings.marginAfterSec ?? 0.25).toFixed(2)} sn
                  </span>
                </div>
                <Slider
                  value={[settings.marginAfterSec ?? 0.25]}
                  min={0.05}
                  max={0.6}
                  step={0.01}
                  onValueChange={(v) => {
                    const val = Array.isArray(v) ? v[0] : v;
                    onChange({
                      marginAfterSec: Number(val.toFixed(2)),
                      marginSec: Number((((settings.marginBeforeSec ?? 0.15) + val) / 2).toFixed(2)),
                    });
                  }}
                />
                <p className="text-[10px] text-slate-500">
                  Son cümlenin son hecesi ve nefesi doğal bitsin diye bırakılan pay.
                </p>
              </div>

              <div className="space-y-1.5">
                <div className="flex justify-between text-xs">
                  <span className="text-slate-300">Min. Sessizlik Süresi</span>
                  <span className="font-bold text-sky-400">
                    {(settings.minSilenceSec ?? 0.4).toFixed(2)} sn
                  </span>
                </div>
                <Slider
                  value={[settings.minSilenceSec ?? 0.4]}
                  min={0.15}
                  max={1.5}
                  step={0.05}
                  onValueChange={(v) => {
                    const val = Array.isArray(v) ? v[0] : v;
                    onChange({ minSilenceSec: Number(val.toFixed(2)) });
                  }}
                />
                <p className="text-[10px] text-slate-500">
                  Bundan daha kısa duraksamalar kesilmez (doğal konuşma ritmi korunur).
                </p>
              </div>
            </div>
          </div>

          <Separator className="bg-slate-800" />

          {/* AI & Audio Switches */}
          <div className="space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs text-slate-200">
                <Sparkles className="w-4 h-4 text-amber-400" />
                <div>
                  <p className="font-semibold">Kalem/Tahta Hareketini Koru</p>
                  <p className="text-[10px] text-slate-400">
                    Yüz kamerası yoksa açılabilir
                  </p>
                </div>
              </div>
              <Switch
                checked={settings.useMotionDetection}
                onCheckedChange={(v) => onChange({ useMotionDetection: v })}
              />
            </div>

            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2 text-xs text-slate-200">
                  <Volume2 className="w-4 h-4 text-emerald-400" />
                  <div>
                    <p className="font-semibold">Dip Gürültü &amp; Ses Dengeleme</p>
                    <p className="text-[10px] text-slate-400">
                      YouTube/TikTok standardı (-14 LUFS)
                    </p>
                  </div>
                </div>
                <Switch
                  checked={settings.denoiseAudio && settings.normalizeAudio}
                  onCheckedChange={(v) =>
                    onChange({ denoiseAudio: v, normalizeAudio: v })
                  }
                />
              </div>

              {settings.denoiseAudio && (
                <div className="grid grid-cols-2 gap-1.5 pl-6">
                  <button
                    type="button"
                    onClick={() => onChange({ denoiseEngine: "FFMPEG" })}
                    className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold transition-all cursor-pointer ${
                      settings.denoiseEngine !== "AI_STUDIO"
                        ? "border-emerald-500 bg-emerald-500/15 text-emerald-200"
                        : "border-slate-800 bg-slate-900/60 text-slate-400 hover:border-slate-700"
                    }`}
                  >
                    Standart (Hızlı)
                  </button>
                  <button
                    type="button"
                    onClick={() => onChange({ denoiseEngine: "AI_STUDIO" })}
                    className={`px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold transition-all cursor-pointer ${
                      settings.denoiseEngine === "AI_STUDIO"
                        ? "border-amber-500 bg-amber-500/15 text-amber-200"
                        : "border-slate-800 bg-slate-900/60 text-slate-400 hover:border-slate-700"
                    }`}
                  >
                    ✨ AI Stüdyo EQ
                  </button>
                </div>
              )}

              {/* Broadcast Voice Profile Selector (Madde 4) */}
              <div className="pt-2 space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-semibold text-slate-300">
                    Ses Tonu Profili (Broadcast EQ + Kompresör)
                  </span>
                  <span className="text-[10px] text-cyan-400 font-mono">
                    -14 LUFS
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-1.5">
                  {(
                    [
                      { id: "NATURAL", label: "Doğal", hint: "Hafif temizlik" },
                      {
                        id: "STUDIO_VOICE",
                        label: "🎙 Eğitmen",
                        hint: "Net & dengeli",
                      },
                      {
                        id: "PODCAST_WARM",
                        label: "🎧 Podcast",
                        hint: "Sıcak & tok",
                      },
                    ] as const
                  ).map((p) => {
                    const active = (settings.audioProfile || "NATURAL") === p.id;
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => onChange({ audioProfile: p.id })}
                        className={`px-2 py-1.5 rounded-lg border text-left transition-all cursor-pointer ${
                          active
                            ? "border-cyan-500 bg-cyan-500/15 text-cyan-100"
                            : "border-slate-800 bg-slate-900/60 text-slate-400 hover:border-slate-700"
                        }`}
                      >
                        <div className="text-[11px] font-bold">{p.label}</div>
                        <div className="text-[9px] text-slate-400">{p.hint}</div>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-xs text-slate-200">
                <MessageSquareOff className="w-4 h-4 text-violet-400" />
                <div>
                  <p className="font-semibold">
                    Dolgu Kelimeleri (&quot;ııı / eee&quot;) Sil
                  </p>
                  <p className="text-[10px] text-slate-400">
                    Lokal Whisper AI ile tereddüt seslerini yakalar
                  </p>
                </div>
              </div>
              <Switch
                checked={settings.removeFillers}
                onCheckedChange={(v) => onChange({ removeFillers: v })}
              />
            </div>
          </div>

          <Separator className="bg-slate-800" />

          {/* Channel Branding Logo */}
          <div className="space-y-2.5">
            <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
              <ImageIcon className="w-3.5 h-3.5 text-cyan-400" />
              Kanal Markalaması (Köşe Logosu)
            </label>

            <input
              ref={logoInputRef}
              type="file"
              accept="image/png,image/webp,image/jpeg"
              className="hidden"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                setUploadingLogo(true);
                try {
                  await uploadChannelLogo(f);
                  setHasLogo(true);
                  setLogoVersion((v) => v + 1);
                  onChange({ useChannelLogo: true });
                } finally {
                  setUploadingLogo(false);
                  e.target.value = "";
                }
              }}
            />

            <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-800 space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                {hasLogo ? (
                  <div className="flex items-center gap-2.5 min-w-0">
                    <img
                      src={getChannelLogoUrl(logoVersion)}
                      alt="Kanal Logosu"
                      className="w-10 h-10 object-contain rounded-lg bg-slate-950 border border-slate-700 p-1"
                    />
                    <div className="text-xs">
                      <p className="font-semibold text-white">Logo Hazır</p>
                      <p className="text-[10px] text-slate-400">
                        Videolara köşe filigranı basar
                      </p>
                    </div>
                  </div>
                ) : (
                  <span className="text-xs text-slate-400">
                    PNG kanal logonu yükle
                  </span>
                )}

                <div className="flex items-center gap-1.5 shrink-0">
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={uploadingLogo}
                    onClick={() => logoInputRef.current?.click()}
                    className="h-7 px-2.5 text-[11px] bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700 gap-1"
                  >
                    <Upload className="w-3 h-3" />
                    {hasLogo ? "Değiştir" : "Yükle"}
                  </Button>
                  {hasLogo && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={async () => {
                        await deleteChannelLogo();
                        setHasLogo(false);
                        onChange({ useChannelLogo: false });
                      }}
                      className="h-7 w-7 text-slate-400 hover:text-rose-400 hover:bg-rose-500/10"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </Button>
                  )}
                </div>
              </div>

              {hasLogo && (
                <div className="flex items-center justify-between pt-2 border-t border-slate-800/80">
                  <span className="text-xs font-semibold text-slate-200">
                    Çıktılara Kanal Logomu Ekle
                  </span>
                  <Switch
                    checked={settings.useChannelLogo}
                    onCheckedChange={(v) => onChange({ useChannelLogo: v })}
                  />
                </div>
              )}
            </div>
          </div>

          {/* Automatic Intro & Outro (YouTube 16:9) */}
          <div className="space-y-2.5">
            <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Otomatik Intro &amp; Outro (YouTube 16:9)
            </label>

            <input
              ref={introInputRef}
              type="file"
              accept="video/mp4,video/quicktime,video/webm"
              className="hidden"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                setUploadingSlot("intro");
                try {
                  const res = await uploadMediaSlot("intro", f);
                  setHasIntro(res.hasIntro);
                  onChange({ useIntro: true });
                } finally {
                  setUploadingSlot(null);
                  e.target.value = "";
                }
              }}
            />
            <input
              ref={outroInputRef}
              type="file"
              accept="video/mp4,video/quicktime,video/webm"
              className="hidden"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                setUploadingSlot("outro");
                try {
                  const res = await uploadMediaSlot("outro", f);
                  setHasOutro(res.hasOutro);
                  onChange({ useOutro: true });
                } finally {
                  setUploadingSlot(null);
                  e.target.value = "";
                }
              }}
            />

            <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-800 space-y-2.5">
              {/* Intro row */}
              <div className="flex items-center justify-between gap-2">
                <div className="text-xs">
                  <p className="font-semibold text-slate-200">
                    Giriş Videosu (Intro)
                  </p>
                  <p className="text-[10px] text-slate-400">
                    {hasIntro ? "Yüklü — başa eklenir" : "2–3 sn MP4 intro yükle"}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={uploadingSlot === "intro"}
                    onClick={() => introInputRef.current?.click()}
                    className="h-7 px-2 text-[10px] bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700"
                  >
                    {uploadingSlot === "intro" ? "..." : hasIntro ? "Değiştir" : "Yükle"}
                  </Button>
                  {hasIntro && (
                    <>
                      <Switch
                        checked={settings.useIntro}
                        onCheckedChange={(v) => onChange({ useIntro: v })}
                      />
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        onClick={async () => {
                          await deleteMediaSlot("intro");
                          setHasIntro(false);
                          onChange({ useIntro: false });
                        }}
                        className="h-7 w-7 text-slate-400 hover:text-rose-400"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    </>
                  )}
                </div>
              </div>

              {/* Outro row */}
              <div className="flex items-center justify-between gap-2 pt-2 border-t border-slate-800/80">
                <div className="text-xs">
                  <p className="font-semibold text-slate-200">
                    Bitiş Videosu (Outro)
                  </p>
                  <p className="text-[10px] text-slate-400">
                    {hasOutro ? "Yüklü — sona eklenir" : "Abone Ol / Bitiş MP4 yükle"}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={uploadingSlot === "outro"}
                    onClick={() => outroInputRef.current?.click()}
                    className="h-7 px-2 text-[10px] bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700"
                  >
                    {uploadingSlot === "outro" ? "..." : hasOutro ? "Değiştir" : "Yükle"}
                  </Button>
                  {hasOutro && (
                    <>
                      <Switch
                        checked={settings.useOutro}
                        onCheckedChange={(v) => onChange({ useOutro: v })}
                      />
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        onClick={async () => {
                          await deleteMediaSlot("outro");
                          setHasOutro(false);
                          onChange({ useOutro: false });
                        }}
                        className="h-7 w-7 text-slate-400 hover:text-rose-400"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </Button>
                    </>
                  )}
                </div>
              </div>
            </div>
          </div>

          <Separator className="bg-slate-800" />

          {/* Paket 3 (A2 Background Music + Auto-Ducking) & Paket 5 (Mini DaVinci Color Grading) */}
          <MusicAndColorSection
            open={open}
            bgMusicFile={settings.bgMusicFile || ""}
            bgMusicVolume={settings.bgMusicVolume ?? 0.14}
            bgMusicAutoDuck={settings.bgMusicAutoDuck ?? true}
            colorProfile={settings.colorProfile || "NATURAL"}
            onChange={(patch) => onChange(patch)}
          />

          <Separator className="bg-slate-800" />

          {/* Outputs */}
          <div className="space-y-3">
            <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
              Çıktı Formatları
            </label>

            <div className="flex items-center justify-between p-3 rounded-xl bg-slate-900/70 border border-slate-800">
              <div className="flex items-center gap-2 text-xs font-semibold">
                <MonitorPlay className="w-4 h-4 text-rose-400" />
                YouTube (16:9 Yatay)
              </div>
              <Switch
                checked={settings.outputYoutube}
                onCheckedChange={(v) => onChange({ outputYoutube: v })}
              />
            </div>

            <div className="flex items-center justify-between p-3 rounded-xl bg-slate-900/70 border border-slate-800">
              <div className="flex items-center gap-2 text-xs font-semibold">
                <Smartphone className="w-4 h-4 text-cyan-400" />
                TikTok / Shorts (9:16 Dikey)
              </div>
              <Switch
                checked={settings.outputTiktok}
                onCheckedChange={(v) => onChange({ outputTiktok: v })}
              />
            </div>

            {settings.outputTiktok && (
              <div className="space-y-2.5 pl-1">
                <div className="flex items-center justify-between p-2.5 rounded-xl bg-slate-900/50 border border-slate-800/80">
                  <div className="flex items-center gap-2 text-xs text-slate-200">
                    <Captions className="w-4 h-4 text-amber-400" />
                    <div>
                      <p className="font-semibold">
                        Otomatik Türkçe Altyazı (Karaoke)
                      </p>
                      <p className="text-[10px] text-slate-400">
                        Kelime vurgulu TikTok altyazısı gömer
                      </p>
                    </div>
                  </div>
                  <Switch
                    checked={settings.burnSubtitles}
                    onCheckedChange={(v) => onChange({ burnSubtitles: v })}
                  />
                </div>
                {settings.burnSubtitles && (
                  <div className="p-2.5 rounded-xl bg-slate-900/60 border border-slate-800 space-y-2.5">
                    <div className="space-y-1.5">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Altyazı Stil Teması
                      </span>
                      <div className="grid grid-cols-2 gap-1.5">
                        {(
                          [
                            { id: "KARAOKE_POP", label: "🔥 CapCut Pop", dot: "bg-amber-300" },
                            { id: "PILL_BOX", label: "💊 Pill Kutu", dot: "bg-cyan-400" },
                            { id: "HORMOZI", label: "Hormozi Sarı", dot: "bg-amber-400" },
                            { id: "MINIMAL", label: "Minimal Beyaz", dot: "bg-sky-400" },
                            { id: "NEON", label: "Neon Mor", dot: "bg-fuchsia-400" },
                            { id: "BOXED", label: "Eğitim Kutulu", dot: "bg-emerald-400" },
                          ] as const
                        ).map((t) => (
                          <button
                            key={t.id}
                            type="button"
                            onClick={() => onChange({ subtitleTheme: t.id })}
                            className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border text-[11px] font-semibold cursor-pointer transition-all ${
                              settings.subtitleTheme === t.id
                                ? "border-cyan-500 bg-cyan-500/15 text-white"
                                : "border-slate-800 bg-slate-950/60 text-slate-400 hover:border-slate-700"
                            }`}
                          >
                            <span className={`w-2 h-2 rounded-full ${t.dot}`} />
                            {t.label}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                        Konum
                      </span>
                      <div className="flex gap-1">
                        {(
                          [
                            { id: "TOP", label: "Üst" },
                            { id: "CENTER", label: "Orta" },
                            { id: "OBS_SAFE", label: "OBS Güvenli" },
                            { id: "BOTTOM", label: "Alt" },
                          ] as const
                        ).map((pos) => (
                          <button
                            key={pos.id}
                            type="button"
                            onClick={() => onChange({ subtitlePosition: pos.id })}
                            className={`px-2.5 py-1 rounded-md text-[10px] font-bold cursor-pointer ${
                              settings.subtitlePosition === pos.id
                                ? "bg-cyan-500 text-slate-950"
                                : "bg-slate-800 text-slate-400 hover:text-white"
                            }`}
                          >
                            {pos.label}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                <input
                  type="text"
                  value={settings.tiktokHeaderText}
                  onChange={(e) =>
                    onChange({ tiktokHeaderText: e.target.value })
                  }
                  placeholder="TikTok üst başlık (opsiyonel, ör: TYT Matematik)"
                  className="w-full bg-slate-900 border border-slate-800 rounded-xl px-3.5 py-2.5 text-xs text-white placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-cyan-500"
                />
              </div>
            )}
          </div>
        </div>

        {/* Footer */}
        <div className="p-4 border-t border-slate-800 bg-[#0b0f14] flex gap-2">
          {hasActiveJob && onApplyToActiveJob ? (
            <Button
              type="button"
              onClick={onApplyToActiveJob}
              disabled={isApplying}
              className="w-full bg-gradient-to-r from-indigo-500 to-cyan-500 hover:from-indigo-400 hover:to-cyan-400 text-white font-bold text-xs"
            >
              {isApplying
                ? "Uygulanıyor..."
                : "Ayarları Uygula & Yeniden Analiz Et"}
            </Button>
          ) : (
            <Button
              type="button"
              onClick={() => onOpenChange(false)}
              className="w-full bg-slate-800 hover:bg-slate-700 text-white text-xs font-bold"
            >
              Tamam
            </Button>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
