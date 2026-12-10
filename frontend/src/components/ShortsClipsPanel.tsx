"use client";

import React, { useState } from "react";
import {
  Sparkles,
  Plus,
  Trash2,
  Download,
  Play,
  Loader2,
  Smartphone,
  CheckCircle2,
  Scissors,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { ShortClip } from "@/types/fasteditx";
import {
  detectQuestionShorts,
  getShortDownloadUrl,
  renderQuestionShorts,
  saveQuestionShorts,
} from "@/lib/api";
import { fmtTimecode } from "@/components/NleTimelineDock";

interface ShortsClipsPanelProps {
  jobId: string;
  durationSec: number;
  currentTime: number;
  clips: ShortClip[];
  onChangeClips: (clips: ShortClip[]) => void;
  onSeek: (sec: number) => void;
  onRenderingChange?: (rendering: boolean) => void;
}

export function ShortsClipsPanel({
  jobId,
  durationSec,
  currentTime,
  clips,
  onChangeClips,
  onSeek,
  onRenderingChange,
}: ShortsClipsPanelProps) {
  const [detecting, setDetecting] = useState(false);
  const [rendering, setRendering] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const persistClips = (next: ShortClip[]) => {
    onChangeClips(next);
    void saveQuestionShorts(jobId, next).catch(() => {});
  };

  const handleAutoDetect = async () => {
    setDetecting(true);
    setStatusMsg(null);
    try {
      const detected = await detectQuestionShorts(jobId);
      onChangeClips(detected);
      setStatusMsg(`${detected.length} soru aralığı bulundu.`);
    } catch (err) {
      setStatusMsg((err as Error).message || "Tespit başarısız");
    } finally {
      setDetecting(false);
    }
  };

  const handleAddAtPlayhead = () => {
    const start = Number(Math.max(0, currentTime).toFixed(1));
    const end = Number(Math.min(durationSec || start + 60, start + 60).toFixed(1));
    const next: ShortClip[] = [
      ...clips,
      {
        id: `short_${Date.now().toString(36)}`,
        title: `${clips.length + 1}. Soru`,
        startSec: start,
        endSec: Math.max(start + 5, end),
        enabled: true,
      },
    ].sort((a, b) => a.startSec - b.startSec);
    persistClips(next);
  };

  const handleUpdateClip = (id: string, patch: Partial<ShortClip>) => {
    const next = clips.map((c) => (c.id === id ? { ...c, ...patch } : c));
    persistClips(next);
  };

  const handleDeleteClip = (id: string) => {
    persistClips(clips.filter((c) => c.id !== id));
  };

  const handleRenderAll = async () => {
    const enabledCount = clips.filter((c) => c.enabled).length;
    if (enabledCount === 0) return;
    setRendering(true);
    onRenderingChange?.(true);
    setStatusMsg(`${enabledCount} soru 9:16 Shorts olarak üretiliyor...`);
    try {
      const updated = await renderQuestionShorts(jobId, clips);
      onChangeClips(updated);
      setStatusMsg(`${enabledCount} adet 9:16 Shorts klibi hazır!`);
    } catch (err) {
      setStatusMsg((err as Error).message || "Shorts üretilemedi");
    } finally {
      setRendering(false);
      onRenderingChange?.(false);
    }
  };

  const enabledCount = clips.filter((c) => c.enabled).length;

  return (
    <div className="p-2.5 space-y-2.5">
      {/* Top Action Buttons */}
      <div className="grid grid-cols-2 gap-1.5">
        <Button
          type="button"
          size="sm"
          disabled={detecting || rendering}
          onClick={handleAutoDetect}
          className="h-8 text-[11px] font-bold bg-indigo-600 hover:bg-indigo-500 text-white gap-1"
        >
          {detecting ? (
            <Loader2 className="w-3 h-3 animate-spin" />
          ) : (
            <Sparkles className="w-3 h-3" />
          )}
          {detecting ? "Taranıyor..." : "Soruları Bul"}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          disabled={rendering}
          onClick={handleAddAtPlayhead}
          className="h-8 text-[11px] font-bold bg-slate-900 border-slate-700 text-slate-200 hover:bg-slate-800 gap-1"
          title="Playhead'in bulunduğu saniyeden yeni soru klibi ekle"
        >
          <Plus className="w-3 h-3 text-cyan-400" />
          Buradan Ekle
        </Button>
      </div>

      {statusMsg && (
        <p className="text-[10px] text-cyan-300 bg-cyan-500/10 border border-cyan-500/20 rounded-lg px-2.5 py-1.5">
          {statusMsg}
        </p>
      )}

      {/* Clips List */}
      {clips.length === 0 ? (
        <div className="text-center py-7 px-3 space-y-1.5">
          <Smartphone className="w-6 h-6 text-slate-600 mx-auto" />
          <p className="text-xs font-semibold text-slate-400">
            Henüz soru klibi yok
          </p>
          <p className="text-[10px] text-slate-500 leading-relaxed">
            &quot;Soruları Bul&quot; ile her sorunun aralığını otomatik tespit et
            veya playhead&apos;den manuel ekle.
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {clips.map((clip) => {
            const len = Math.max(0, clip.endSec - clip.startSec);
            const hasOutput = Boolean(clip.outputPath);
            return (
              <div
                key={clip.id}
                className={`p-2 rounded-lg border space-y-1.5 transition-colors ${
                  clip.enabled
                    ? "border-slate-700 bg-slate-900/70"
                    : "border-slate-800/60 bg-slate-950/40 opacity-55"
                }`}
              >
                <div className="flex items-center gap-1.5">
                  <input
                    type="checkbox"
                    checked={clip.enabled}
                    onChange={(e) =>
                      handleUpdateClip(clip.id, { enabled: e.target.checked })
                    }
                    className="accent-cyan-500 cursor-pointer"
                  />
                  <input
                    type="text"
                    value={clip.title}
                    onChange={(e) =>
                      handleUpdateClip(clip.id, { title: e.target.value })
                    }
                    className="flex-1 min-w-0 bg-slate-950 border border-slate-800 rounded px-2 py-0.5 text-[11px] font-bold text-white focus:outline-none focus:ring-1 focus:ring-cyan-500"
                  />
                  <button
                    type="button"
                    onClick={() => onSeek(clip.startSec)}
                    className="p-1 rounded text-slate-400 hover:text-cyan-400 hover:bg-slate-800 cursor-pointer"
                    title="Bu sorunun başlangıcına git"
                  >
                    <Play className="w-3 h-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteClip(clip.id)}
                    className="p-1 rounded text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 cursor-pointer"
                    title="Klibi sil"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>

                {/* Timecode & Playhead Snap Controls */}
                <div className="flex items-center justify-between text-[10px] font-mono text-slate-400">
                  <span>
                    {fmtTimecode(clip.startSec).slice(0, 5)} →{" "}
                    {fmtTimecode(clip.endSec).slice(0, 5)} ({Math.round(len)}s)
                  </span>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={() =>
                        handleUpdateClip(clip.id, {
                          startSec: Number(
                            Math.min(clip.endSec - 3, currentTime).toFixed(1),
                          ),
                        })
                      }
                      className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-[9px] text-slate-300 cursor-pointer"
                      title="Başlangıcı playhead'e çek"
                    >
                      [Baş
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        handleUpdateClip(clip.id, {
                          endSec: Number(
                            Math.max(clip.startSec + 3, currentTime).toFixed(1),
                          ),
                        })
                      }
                      className="px-1.5 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-[9px] text-slate-300 cursor-pointer"
                      title="Bitişi playhead'e çek"
                    >
                      Bit]
                    </button>
                  </div>
                </div>

                {/* Rendered Download Bar */}
                {hasOutput && (
                  <div className="flex items-center justify-between pt-1.5 border-t border-slate-800/80">
                    <span className="text-[10px] text-emerald-400 font-semibold flex items-center gap-1">
                      <CheckCircle2 className="w-3 h-3" />
                      {clip.durationSec}s • {clip.sizeMb} MB
                    </span>
                    <a
                      href={getShortDownloadUrl(jobId, clip.id)}
                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[10px] font-bold"
                    >
                      <Download className="w-2.5 h-2.5" />
                      İndir
                    </a>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}

      {/* Render Selected Clips CTA */}
      {clips.length > 0 && (
        <Button
          type="button"
          disabled={rendering || enabledCount === 0}
          onClick={handleRenderAll}
          className="w-full h-9 text-xs font-bold bg-gradient-to-r from-cyan-500 to-indigo-500 hover:from-cyan-400 hover:to-indigo-400 text-white gap-1.5"
        >
          {rendering ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              Shorts Üretiliyor...
            </>
          ) : (
            <>
              <Scissors className="w-3.5 h-3.5" />
              {enabledCount} Soruyu 9:16 Shorts Üret
            </>
          )}
        </Button>
      )}
    </div>
  );
}
