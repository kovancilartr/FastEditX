"use client";

import React, { useEffect, useRef, useState } from "react";
import { Music2, Palette, Play, Square, Upload, Volume2 } from "lucide-react";
import { Switch } from "@/components/ui/switch";
import { Slider } from "@/components/ui/slider";
import { Button } from "@/components/ui/button";
import { ColorProfile, MusicTrackItem } from "@/types/fasteditx";
import {
  fetchMusicTracks,
  getMusicStreamUrl,
  uploadMusicTrack,
} from "@/lib/api";

interface MusicAndColorSectionProps {
  open: boolean;
  bgMusicFile: string;
  bgMusicVolume: number;
  bgMusicAutoDuck: boolean;
  colorProfile: ColorProfile;
  onChange: (patch: {
    bgMusicFile?: string;
    bgMusicVolume?: number;
    bgMusicAutoDuck?: boolean;
    colorProfile?: ColorProfile;
  }) => void;
}

export const COLOR_PROFILES: Array<{
  id: ColorProfile;
  label: string;
  hint: string;
  cssFilter: string;
}> = [
  { id: "NATURAL", label: "Doğal", hint: "Orijinal kayıt", cssFilter: "none" },
  {
    id: "CRISP_EDU",
    label: "📐 Net Eğitim",
    hint: "Keskin soru + canlılık",
    cssFilter: "contrast(1.06) brightness(1.02) saturate(1.12)",
  },
  {
    id: "WARM_STUDIO",
    label: "☀️ Sıcak Stüdyo",
    hint: "Doğal cilt & sıcak ton",
    cssFilter: "contrast(1.04) brightness(1.03) saturate(1.16) sepia(0.08)",
  },
  {
    id: "HIGH_CONTRAST",
    label: "⚡ Pop Kontrast",
    hint: "TikTok/Reels canlılığı",
    cssFilter: "contrast(1.12) brightness(1.01) saturate(1.22)",
  },
];

export function getColorProfileCssFilter(profile?: string | null): string {
  return (
    COLOR_PROFILES.find((p) => p.id === profile)?.cssFilter || "none"
  );
}

export function MusicAndColorSection({
  open,
  bgMusicFile,
  bgMusicVolume,
  bgMusicAutoDuck,
  colorProfile,
  onChange,
}: MusicAndColorSectionProps) {
  const [tracks, setTracks] = useState<MusicTrackItem[]>([]);
  const [playingFile, setPlayingFile] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) {
      audioRef.current?.pause();
      setPlayingFile(null);
      return;
    }
    fetchMusicTracks()
      .then(setTracks)
      .catch(() => {});
  }, [open]);

  const togglePreview = (filename: string) => {
    if (playingFile === filename) {
      audioRef.current?.pause();
      setPlayingFile(null);
      return;
    }
    audioRef.current?.pause();
    const audio = new Audio(getMusicStreamUrl(filename));
    audio.volume = Math.min(0.6, Math.max(0.15, bgMusicVolume * 2));
    audio.onended = () => setPlayingFile(null);
    audio.play().catch(() => {});
    audioRef.current = audio;
    setPlayingFile(filename);
  };

  return (
    <div className="space-y-4">
      {/* A2 Background Music + Premiere Auto-Ducking */}
      <div className="space-y-2.5">
        <div className="flex items-center justify-between">
          <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
            <Music2 className="w-3.5 h-3.5 text-emerald-400" />
            A2 Arka Plan Müziği &amp; Auto-Ducking
          </label>
          <input
            ref={inputRef}
            type="file"
            accept="audio/mpeg,audio/wav,audio/mp4,audio/ogg,.mp3,.wav,.m4a"
            className="hidden"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (!f) return;
              setUploading(true);
              try {
                const uploaded = await uploadMusicTrack(f);
                const list = await fetchMusicTracks();
                setTracks(list);
                onChange({ bgMusicFile: uploaded.filename });
              } finally {
                setUploading(false);
                e.target.value = "";
              }
            }}
          />
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={uploading}
            onClick={() => inputRef.current?.click()}
            className="h-6 px-2 text-[10px] bg-slate-900 border-slate-700 text-slate-300 hover:bg-slate-800 gap-1"
          >
            <Upload className="w-3 h-3" />
            {uploading ? "..." : "MP3 Yükle"}
          </Button>
        </div>

        <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-800 space-y-2.5">
          <div className="grid grid-cols-1 gap-1.5">
            <button
              type="button"
              onClick={() => onChange({ bgMusicFile: "" })}
              className={`px-2.5 py-1.5 rounded-lg border text-left text-[11px] font-semibold cursor-pointer transition-all ${
                !bgMusicFile
                  ? "border-slate-500 bg-slate-800 text-white"
                  : "border-slate-800 bg-slate-950/60 text-slate-400 hover:border-slate-700"
              }`}
            >
              Müzik Yok (Sadece Konuşma)
            </button>
            {tracks.map((tr) => {
              const active = bgMusicFile === tr.filename;
              const isPlaying = playingFile === tr.filename;
              return (
                <div
                  key={tr.filename}
                  className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg border transition-all ${
                    active
                      ? "border-emerald-500 bg-emerald-500/15 text-emerald-100"
                      : "border-slate-800 bg-slate-950/60 text-slate-300 hover:border-slate-700"
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => onChange({ bgMusicFile: tr.filename })}
                    className="flex-1 text-left text-[11px] font-semibold truncate cursor-pointer"
                  >
                    🎵 {tr.label}
                  </button>
                  <button
                    type="button"
                    onClick={() => togglePreview(tr.filename)}
                    className="p-1 rounded bg-slate-800 hover:bg-emerald-600/40 text-emerald-300 cursor-pointer"
                    title="Dinle / Durdur"
                  >
                    {isPlaying ? (
                      <Square className="w-3 h-3 fill-current" />
                    ) : (
                      <Play className="w-3 h-3 fill-current" />
                    )}
                  </button>
                </div>
              );
            })}
          </div>

          {bgMusicFile && (
            <div className="pt-2 border-t border-slate-800/80 space-y-2.5">
              <div className="space-y-1">
                <div className="flex justify-between text-[11px]">
                  <span className="text-slate-300 font-semibold flex items-center gap-1">
                    <Volume2 className="w-3 h-3 text-emerald-400" />
                    Müzik Ses Seviyesi
                  </span>
                  <span className="font-mono text-emerald-300 font-bold">
                    %{Math.round((bgMusicVolume || 0.14) * 100)}
                  </span>
                </div>
                <Slider
                  value={[Math.round((bgMusicVolume || 0.14) * 100)]}
                  min={4}
                  max={30}
                  step={1}
                  onValueChange={(v) => {
                    const pct = Array.isArray(v) ? v[0] : v;
                    onChange({ bgMusicVolume: Number((pct / 100).toFixed(2)) });
                  }}
                />
              </div>

              <div className="flex items-center justify-between">
                <div>
                  <p className="text-[11px] font-semibold text-slate-200">
                    Akıllı Auto-Ducking (Premiere Tarzı)
                  </p>
                  <p className="text-[10px] text-slate-400">
                    Sen konuşurken müziği otomatik bastırır, aralarda yumuşakça açar
                  </p>
                </div>
                <Switch
                  checked={bgMusicAutoDuck}
                  onCheckedChange={(v) => onChange({ bgMusicAutoDuck: v })}
                />
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Mini DaVinci Color Grading Panel (Paket 5) */}
      <div className="space-y-2">
        <label className="text-[11px] font-bold uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
          <Palette className="w-3.5 h-3.5 text-amber-400" />
          Mini DaVinci Renk &amp; Keskinlik Profili
        </label>
        <div className="grid grid-cols-2 gap-1.5">
          {COLOR_PROFILES.map((cp) => {
            const active = (colorProfile || "NATURAL") === cp.id;
            return (
              <button
                key={cp.id}
                type="button"
                onClick={() => onChange({ colorProfile: cp.id })}
                className={`px-2.5 py-2 rounded-xl border text-left transition-all cursor-pointer ${
                  active
                    ? "border-amber-400 bg-amber-500/15 text-amber-100"
                    : "border-slate-800 bg-slate-900/60 text-slate-400 hover:border-slate-700"
                }`}
              >
                <div className="text-[11px] font-bold">{cp.label}</div>
                <div className="text-[9px] text-slate-400">{cp.hint}</div>
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
