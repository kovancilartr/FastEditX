"use client";

import React from "react";
import {
  AlertTriangle,
  Gauge,
  Scissors,
  ShieldCheck,
  Sparkles,
  Trash2,
  Zap,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { ScrollArea } from "@/components/ui/scroll-area";
import {
  ChainedClip,
  FillerWarningItem,
  ShortClip,
  SubtitleCaption,
  TimelineSegment,
  VideoJob,
} from "@/types/fasteditx";
import { fmtTimecode, insertManualRange } from "@/components/NleTimelineDock";
import { ShortsClipsPanel } from "@/components/ShortsClipsPanel";
import { FillerWarningsPanel } from "@/components/studio/FillerWarningsPanel";
import {
  getCalloutLabel,
  getSfxLabel,
  getTransitionLabel,
} from "@/components/EffectsStudioSheet";

interface InspectorPanelProps {
  selectedJob: VideoJob;
  previewTab: "raw" | "youtube" | "tiktok" | "intro" | "outro" | "chained";
  setPreviewTab: (
    t: "raw" | "youtube" | "tiktok" | "intro" | "outro" | "chained",
  ) => void;
  totalDur: number;
  videoTime: number;
  draftSegments: TimelineSegment[];
  editOnlySegments: TimelineSegment[];
  selectedSeg: TimelineSegment | null;
  selectedSegId: string | null;
  setSelectedSegId: (id: string | null) => void;
  chainedClips: ChainedClip[];
  activeChainedClipId: string | null;
  setActiveChainedClipId: (id: string | null) => void;
  setAutoPlayNext: (v: boolean) => void;
  onCommitChainedClips: (next: ChainedClip[]) => void;
  introDurationSec: number;
  outroDurationSec: number;
  introTrimSec?: number;
  outroTrimSec?: number;
  onUpdateIntroOutroTrim: (slot: "intro" | "outro", val: number) => void;
  onRemoveIntroOutro: (slot: "intro" | "outro") => void;
  onOpenSettings: () => void;
  onOpenEffects: () => void;
  inspectorTab: "edits" | "warnings" | "subtitles" | "shorts";
  setInspectorTab: (tab: "edits" | "warnings" | "subtitles" | "shorts") => void;
  fillerWarnings: FillerWarningItem[];
  customFillerWords: string;
  onChangeCustomFillerWords: (words: string) => void;
  isScanningFillers: boolean;
  onScanFillers: (wordsOverride?: string) => void;
  onDismissWarning: (id: string) => void;
  onSoloListenRange: (startSec: number, endSec: number) => void;
  draftCaptions: SubtitleCaption[];
  visibleCaptions: SubtitleCaption[];
  lowConfCount: number;
  onlyLowConf: boolean;
  setOnlyLowConf: (fn: (v: boolean) => boolean) => void;
  onCaptionChange: (id: string, text: string) => void;
  draftShorts: ShortClip[];
  setDraftShorts: (clips: ShortClip[]) => void;
  setIsRenderingShorts: (v: boolean) => void;
  onSeek: (sec: number) => void;
  onPlayVideo: () => void;
  onCommitSegments: (next: TimelineSegment[]) => void;
  onUpdateSegmentAction: (
    id: string,
    action: "KEEP" | "CUT" | "SPEED",
    customSpeed?: number,
  ) => void;
  onAuditionCut: (seg?: TimelineSegment | null) => void;
  onSoloListenCut: (seg: TimelineSegment) => void;
}

export function InspectorPanel({
  selectedJob,
  previewTab,
  setPreviewTab,
  totalDur,
  videoTime,
  draftSegments,
  editOnlySegments,
  selectedSeg,
  selectedSegId,
  setSelectedSegId,
  chainedClips,
  activeChainedClipId,
  setActiveChainedClipId,
  setAutoPlayNext,
  onCommitChainedClips,
  introDurationSec,
  outroDurationSec,
  introTrimSec,
  outroTrimSec,
  onUpdateIntroOutroTrim,
  onRemoveIntroOutro,
  onOpenSettings,
  onOpenEffects,
  inspectorTab,
  setInspectorTab,
  fillerWarnings,
  customFillerWords,
  onChangeCustomFillerWords,
  isScanningFillers,
  onScanFillers,
  onDismissWarning,
  onSoloListenRange,
  draftCaptions,
  visibleCaptions,
  lowConfCount,
  onlyLowConf,
  setOnlyLowConf,
  onCaptionChange,
  draftShorts,
  setDraftShorts,
  setIsRenderingShorts,
  onSeek,
  onPlayVideo,
  onCommitSegments,
  onUpdateSegmentAction,
  onAuditionCut,
  onSoloListenCut,
}: InspectorPanelProps) {
  const canEdit =
    selectedJob.status === "REVIEW" || selectedJob.status === "COMPLETED";

  const shortCutsCount = editOnlySegments.filter(
    (s) => s.action === "CUT" && s.endSec - s.startSec < 0.5,
  ).length;

  const longCutsCount = editOnlySegments.filter(
    (s) => s.action === "CUT" && s.endSec - s.startSec >= 2.0,
  ).length;

  return (
    <aside className="w-[300px] xl:w-[330px] shrink-0 border-l border-slate-800 bg-[#0f141c] flex flex-col">
      {/* Selected Segment / Intro / Outro / Chained Clip Inspector */}
      <div className="p-3.5 border-b border-slate-800 space-y-2.5 shrink-0">
        <div className="flex items-center justify-between">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
            {previewTab === "intro"
              ? "Seçili: Intro (V2)"
              : previewTab === "outro"
                ? "Seçili: Outro (V2)"
                : "Seçili Blok"}
          </span>
          {previewTab === "intro" ? (
            <span className="text-[11px] font-mono text-violet-300 font-bold">
              {(introTrimSec ?? introDurationSec).toFixed(1)}s /{" "}
              {introDurationSec.toFixed(1)}s
            </span>
          ) : previewTab === "outro" ? (
            <span className="text-[11px] font-mono text-violet-300 font-bold">
              {(outroTrimSec ?? outroDurationSec).toFixed(1)}s /{" "}
              {outroDurationSec.toFixed(1)}s
            </span>
          ) : (
            selectedSeg && (
              <span className="text-[11px] font-mono text-cyan-400 font-bold">
                {fmtTimecode(selectedSeg.startSec)} –{" "}
                {fmtTimecode(selectedSeg.endSec)}
              </span>
            )
          )}
        </div>

        {previewTab === "chained" && activeChainedClipId ? (
          (() => {
            const clip = chainedClips.find((c) => c.id === activeChainedClipId);
            if (!clip) return null;
            return (
              <div className="space-y-3">
                <div className="p-2.5 rounded-lg bg-slate-900/80 border border-emerald-500/30 space-y-2">
                  <p className="text-xs font-bold text-emerald-300 truncate">
                    🎞 {clip.name}
                  </p>
                  <div className="flex items-center justify-between text-[11px]">
                    <span className="text-slate-300 font-semibold">
                      Süre (sn)
                    </span>
                    <input
                      type="number"
                      min={1}
                      max={Math.max(1, Math.round(clip.durationSec))}
                      step={0.5}
                      value={Number((clip.trimSec || clip.durationSec).toFixed(1))}
                      onChange={(e) => {
                        const val = Math.min(
                          Math.max(1, clip.durationSec),
                          Math.max(1, Number(e.target.value) || 1),
                        );
                        const next = chainedClips.map((c) =>
                          c.id === clip.id ? { ...c, trimSec: val } : c,
                        );
                        onCommitChainedClips(next);
                      }}
                      className="w-16 bg-slate-950 border border-slate-700 rounded px-2 py-0.5 text-right font-mono text-xs text-emerald-300 font-bold"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      const next = chainedClips.map((c) =>
                        c.id === clip.id
                          ? {
                              ...c,
                              position: (c.position === "BEFORE"
                                ? "AFTER"
                                : "BEFORE") as "BEFORE" | "AFTER",
                            }
                          : c,
                      );
                      onCommitChainedClips(next);
                    }}
                    className="h-8 text-[11px] font-bold bg-slate-900 border-slate-700 text-slate-200 hover:bg-slate-800"
                  >
                    {clip.position === "BEFORE" ? "Sona Taşı" : "Başa Taşı"}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => {
                      const next = chainedClips.filter((c) => c.id !== clip.id);
                      onCommitChainedClips(next);
                      setActiveChainedClipId(null);
                      setAutoPlayNext(false);
                      setPreviewTab("raw");
                    }}
                    className="h-8 text-[11px] font-bold bg-rose-500/15 border-rose-500/40 text-rose-300 hover:bg-rose-500/25 gap-1"
                  >
                    <Trash2 className="w-3 h-3" />
                    Kaldır
                  </Button>
                </div>
              </div>
            );
          })()
        ) : previewTab === "intro" || previewTab === "outro" ? (
          <div className="space-y-3">
            <div className="p-2.5 rounded-lg bg-slate-900/80 border border-violet-500/30 space-y-2">
              <div className="flex items-center justify-between text-[11px]">
                <span className="text-slate-300 font-semibold">
                  Kullanılacak Süre (sn)
                </span>
                <input
                  type="number"
                  min={1}
                  max={Math.max(
                    1,
                    Math.round(
                      previewTab === "intro"
                        ? introDurationSec
                        : outroDurationSec,
                    ),
                  )}
                  step={0.5}
                  value={
                    previewTab === "intro"
                      ? Number((introTrimSec ?? introDurationSec).toFixed(1))
                      : Number((outroTrimSec ?? outroDurationSec).toFixed(1))
                  }
                  onChange={(e) => {
                    const maxD =
                      previewTab === "intro"
                        ? introDurationSec
                        : outroDurationSec;
                    const val = Math.min(
                      Math.max(1, maxD),
                      Math.max(1, Number(e.target.value) || 1),
                    );
                    onUpdateIntroOutroTrim(previewTab, val);
                  }}
                  className="w-16 bg-slate-950 border border-slate-700 rounded px-2 py-0.5 text-right font-mono text-xs text-violet-300 font-bold focus:outline-none focus:ring-1 focus:ring-violet-400"
                />
              </div>
              <p className="text-[10px] text-slate-400">
                Timeline&apos;da V2&apos;nin sağ ucundan sürükleyerek de
                kısaltabilirsin.
              </p>
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={onOpenSettings}
                className="h-8 text-[11px] font-bold bg-slate-900 border-slate-700 text-slate-200 hover:bg-slate-800"
              >
                Değiştir
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => onRemoveIntroOutro(previewTab)}
                className="h-8 text-[11px] font-bold bg-rose-500/15 border-rose-500/40 text-rose-300 hover:bg-rose-500/25 gap-1"
              >
                <Trash2 className="w-3 h-3" />
                Kurgudan Kaldır
              </Button>
            </div>
          </div>
        ) : selectedSeg ? (
          <div className="space-y-3">
            <div className="grid grid-cols-3 gap-1.5">
              <button
                type="button"
                disabled={!canEdit}
                onClick={() => onUpdateSegmentAction(selectedSeg.id, "KEEP")}
                className={`py-2 rounded-lg text-[11px] font-bold flex flex-col items-center gap-1 cursor-pointer transition-all disabled:opacity-40 ${
                  selectedSeg.action === "KEEP"
                    ? "bg-emerald-600 text-white"
                    : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                }`}
              >
                <ShieldCheck className="w-3.5 h-3.5" />
                Koru [K]
              </button>
              <button
                type="button"
                disabled={!canEdit}
                onClick={() => onUpdateSegmentAction(selectedSeg.id, "CUT")}
                className={`py-2 rounded-lg text-[11px] font-bold flex flex-col items-center gap-1 cursor-pointer transition-all disabled:opacity-40 ${
                  selectedSeg.action === "CUT"
                    ? "bg-rose-600 text-white"
                    : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                }`}
              >
                <Scissors className="w-3.5 h-3.5" />
                Kes [X]
              </button>
              <button
                type="button"
                disabled={!canEdit}
                onClick={() =>
                  onUpdateSegmentAction(selectedSeg.id, "SPEED", 3)
                }
                title="Yazım / sessiz alanı 3x hızlandır [F]"
                className={`py-2 rounded-lg text-[11px] font-bold flex flex-col items-center gap-1 cursor-pointer transition-all disabled:opacity-40 ${
                  selectedSeg.action === "SPEED"
                    ? "bg-cyan-600 text-white"
                    : "bg-slate-800 text-slate-300 hover:bg-slate-700"
                }`}
              >
                <Gauge className="w-3.5 h-3.5" />
                {selectedSeg.action === "SPEED"
                  ? `${selectedSeg.speed}x Hız`
                  : "Hız [F]"}
              </button>
            </div>

            {selectedSeg.action === "CUT" && (
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => onSoloListenCut(selectedSeg)}
                  className="py-1.5 px-2 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-[10px] font-bold text-rose-200 cursor-pointer"
                  title="Kesilen bu bölgede ne söylendiğini atlamadan dinle (Alt+Space)"
                >
                  🔊 Kesimi Dinle
                </button>
                <button
                  type="button"
                  onClick={() => onAuditionCut(selectedSeg)}
                  className="py-1.5 px-2 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/40 text-[10px] font-bold text-amber-200 cursor-pointer"
                  title="Kesim öncesinden başlayıp kesimi atlayarak geçişi kontrol et (P)"
                >
                  ▶ Geçişi Test Et
                </button>
              </div>
            )}

            {selectedSeg.action === "SPEED" && (
              <div className="space-y-1">
                <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Akıllı Yazım Hızı [F]
                </span>
                <div className="grid grid-cols-5 gap-1">
                  {[1.5, 2, 3, 4, 6].map((spd) => {
                    const active =
                      Math.abs((selectedSeg.speed || 3) - spd) < 0.05;
                    return (
                      <button
                        key={spd}
                        type="button"
                        disabled={!canEdit}
                        onClick={() =>
                          onUpdateSegmentAction(selectedSeg.id, "SPEED", spd)
                        }
                        className={`py-1 rounded-md text-[10px] font-mono font-bold cursor-pointer transition-colors disabled:opacity-40 ${
                          active
                            ? "bg-cyan-500 text-slate-950"
                            : "bg-slate-800/80 text-slate-300 hover:bg-slate-700"
                        }`}
                      >
                        {spd}x
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {selectedSeg.action !== "CUT" && (
              <div className="pt-2 border-t border-slate-800/80 space-y-2">
                <Button
                  type="button"
                  variant="outline"
                  onClick={onOpenEffects}
                  className="w-full h-9 text-xs font-bold bg-fuchsia-500/10 border-fuchsia-500/40 text-fuchsia-200 hover:bg-fuchsia-500/20 hover:text-white justify-between px-3"
                >
                  <span className="flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-fuchsia-400" />
                    Efekt &amp; Ses (SFX) Ekle
                  </span>
                  <span className="text-[10px] font-mono text-fuchsia-300">
                    Aç →
                  </span>
                </Button>

                {((selectedSeg.transition && selectedSeg.transition !== "none") ||
                  (selectedSeg.zoom && selectedSeg.zoom > 1.02) ||
                  (selectedSeg.sfx && selectedSeg.sfx !== "none") ||
                  (selectedSeg.callout && selectedSeg.callout !== "none")) && (
                  <div className="flex flex-wrap gap-1">
                    {selectedSeg.transition &&
                      selectedSeg.transition !== "none" && (
                        <span className="px-2 py-0.5 rounded-md bg-fuchsia-500/20 text-fuchsia-300 text-[10px] font-bold">
                          {getTransitionLabel(selectedSeg.transition)} (
                          {selectedSeg.transitionDuration || 0.8}s)
                        </span>
                      )}
                    {selectedSeg.zoom && selectedSeg.zoom > 1.02 && (
                      <span className="px-2 py-0.5 rounded-md bg-indigo-500/20 text-indigo-300 text-[10px] font-bold">
                        Zoom {selectedSeg.zoom}x
                      </span>
                    )}
                    {selectedSeg.sfx && selectedSeg.sfx !== "none" && (
                      <span className="px-2 py-0.5 rounded-md bg-cyan-500/20 text-cyan-300 text-[10px] font-bold">
                        SFX: {getSfxLabel(selectedSeg.sfx)}
                      </span>
                    )}
                    {selectedSeg.callout && selectedSeg.callout !== "none" && (
                      <span className="px-2 py-0.5 rounded-md bg-amber-500/20 text-amber-300 text-[10px] font-bold">
                        {getCalloutLabel(selectedSeg.callout)}
                      </span>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        ) : (
          <p className="text-[11px] text-slate-500">
            Timeline&apos;dan veya aşağıdaki listeden bir bloğa tıklayın.
          </p>
        )}
      </div>

      {/* Inspector Tabs */}
      <div className="px-2 py-2 border-b border-slate-800/80 grid grid-cols-4 gap-1 shrink-0 bg-[#0b0f14]">
        <button
          type="button"
          onClick={() => setInspectorTab("edits")}
          className={`py-1.5 rounded-lg text-[10px] font-bold flex items-center justify-center gap-1 cursor-pointer transition-colors ${
            inspectorTab === "edits"
              ? "bg-slate-800 text-white"
              : "text-slate-400 hover:text-slate-200"
          }`}
        >
          <Sparkles className="w-3 h-3 text-amber-400" />
          İşlem ({editOnlySegments.length})
        </button>
        <button
          type="button"
          onClick={() => setInspectorTab("warnings")}
          className={`py-1.5 rounded-lg text-[10px] font-bold flex items-center justify-center gap-1 cursor-pointer transition-colors ${
            inspectorTab === "warnings"
              ? "bg-amber-500/20 text-amber-200 border border-amber-500/40"
              : "text-amber-300/80 hover:text-amber-200"
          }`}
          title="Videodaki 'ııı / eee' ve özel uyarı kelimelerini gör ve tek tıkla kes"
        >
          <AlertTriangle className="w-3 h-3 text-amber-400" />
          Uyarı
          {fillerWarnings.length > 0 && (
            <span className="px-1 rounded-full bg-amber-500/30 text-amber-200 text-[9px] font-black">
              {fillerWarnings.length}
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => setInspectorTab("subtitles")}
          className={`py-1.5 rounded-lg text-[10px] font-bold flex items-center justify-center gap-1 cursor-pointer transition-colors ${
            inspectorTab === "subtitles"
              ? "bg-slate-800 text-white"
              : "text-slate-400 hover:text-slate-200"
          }`}
        >
          Altyazı
          {lowConfCount > 0 && (
            <span className="px-1 py-0.2 rounded-full bg-amber-500/20 text-amber-300 text-[9px] font-black">
              {lowConfCount}!
            </span>
          )}
        </button>
        <button
          type="button"
          onClick={() => setInspectorTab("shorts")}
          className={`py-1.5 rounded-lg text-[10px] font-bold flex items-center justify-center gap-1 cursor-pointer transition-colors ${
            inspectorTab === "shorts"
              ? "bg-cyan-500/20 text-cyan-200 border border-cyan-500/40"
              : "text-slate-400 hover:text-cyan-300"
          }`}
        >
          Shorts ({draftShorts.length})
        </button>
      </div>

      {inspectorTab === "subtitles" && draftCaptions.length > 0 && (
        <div className="px-3 py-1.5 border-b border-slate-800/70 flex items-center justify-between text-[10px] shrink-0">
          <span className="text-slate-400">Satıra tıkla, dinle ve düzelt</span>
          <button
            type="button"
            onClick={() => setOnlyLowConf((v) => !v)}
            className={`px-2 py-0.5 rounded font-bold cursor-pointer ${
              onlyLowConf
                ? "bg-amber-500 text-slate-950"
                : "bg-slate-800 text-amber-300 hover:bg-slate-700"
            }`}
          >
            {onlyLowConf ? "Tümünü Göster" : `Şüpheliler (${lowConfCount})`}
          </button>
        </div>
      )}

      <ScrollArea className="flex-1 min-h-0">
        {inspectorTab === "edits" ? (
          <div className="p-2.5 space-y-1.5">
            {canEdit && (shortCutsCount > 0 || longCutsCount > 0) && (
              <div className="space-y-1.5 mb-2">
                {shortCutsCount > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      const next = draftSegments.map((s) =>
                        s.action === "CUT" && s.endSec - s.startSec < 0.5
                          ? {
                              ...s,
                              action: "KEEP" as const,
                              speed: 1,
                              source: "MANUAL" as const,
                            }
                          : s,
                      );
                      onCommitSegments(next);
                    }}
                    className="w-full py-1.5 px-2 rounded-lg bg-emerald-500/10 hover:bg-emerald-500/20 border border-emerald-500/30 text-[10px] font-bold text-emerald-300 cursor-pointer"
                  >
                    ✨ 0.5 sn Altı Kısa Kesimleri Geri Aç ({shortCutsCount})
                  </button>
                )}
                {longCutsCount > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      const next = draftSegments.map((s) =>
                        s.action === "CUT" && s.endSec - s.startSec >= 2.0
                          ? {
                              ...s,
                              action: "SPEED" as const,
                              speed: 3,
                              source: "MANUAL" as const,
                            }
                          : s,
                      );
                      onCommitSegments(next);
                    }}
                    title="Tahtada/tablette uzun yazı yazdığın sessiz anları kesmek yerine 3x akıcı hızlandırır"
                    className="w-full py-1.5 px-2 rounded-lg bg-cyan-500/10 hover:bg-cyan-500/20 border border-cyan-500/30 text-[10px] font-bold text-cyan-300 cursor-pointer flex items-center justify-center gap-1"
                  >
                    <Zap className="w-3 h-3" />
                    2 sn+ Yazım Sessizliklerini 3x Hızlandır ({longCutsCount})
                  </button>
                )}
              </div>
            )}

            {editOnlySegments.length === 0 ? (
              <p className="text-xs text-slate-500 text-center py-8">
                Kesilecek veya hızlandırılacak alan yok.
              </p>
            ) : (
              editOnlySegments.map((seg, i) => {
                const isSel = seg.id === selectedSegId;
                return (
                  <div
                    key={seg.id}
                    onClick={() => {
                      setSelectedSegId(seg.id);
                      onSeek(seg.startSec);
                    }}
                    className={`p-2 rounded-lg border flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                      isSel
                        ? "border-cyan-500 bg-slate-800"
                        : "border-slate-800/80 bg-slate-900/50 hover:border-slate-700"
                    }`}
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`text-[10px] font-black px-1.5 py-0.5 rounded ${
                            seg.action === "CUT"
                              ? "bg-rose-500/20 text-rose-300"
                              : "bg-cyan-500/20 text-cyan-300"
                          }`}
                        >
                          {seg.action === "CUT" ? "KES" : `${seg.speed}x`}
                        </span>
                        <span className="text-[11px] font-mono text-slate-200">
                          {fmtTimecode(seg.startSec)} →{" "}
                          {fmtTimecode(seg.endSec)}
                        </span>
                      </div>
                      <p className="text-[10px] text-slate-500 mt-0.5">
                        #{i + 1} • {(seg.endSec - seg.startSec).toFixed(1)} sn{" "}
                        {seg.source === "FILLER"
                          ? `(Dolgu: "${seg.label || "ııı"}")`
                          : seg.source === "MANUAL"
                            ? "(Manuel)"
                            : "(Oto)"}
                      </p>
                    </div>

                    {canEdit && (
                      <div className="flex items-center gap-1 shrink-0">
                        {seg.action === "CUT" && (
                          <>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                setSelectedSegId(seg.id);
                                onAuditionCut(seg);
                              }}
                              className="px-1.5 py-1 rounded bg-amber-500/15 hover:bg-amber-500/30 text-[10px] font-bold text-amber-300 cursor-pointer"
                              title="Bu kesimin geçişini dinle (P)"
                            >
                              ▶
                            </button>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                onUpdateSegmentAction(seg.id, "SPEED", 3);
                              }}
                              className="px-1.5 py-1 rounded bg-cyan-500/15 hover:bg-cyan-500/30 text-[10px] font-bold text-cyan-300 cursor-pointer"
                              title="Kesmek yerine 3x hızlandır (F)"
                            >
                              3x
                            </button>
                          </>
                        )}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onUpdateSegmentAction(seg.id, "KEEP");
                          }}
                          className="px-2 py-1 rounded bg-slate-800 hover:bg-emerald-600/30 text-[10px] font-bold text-slate-300 hover:text-emerald-300 cursor-pointer"
                          title="Bu işlemi geri aç (Normal Koru)"
                        >
                          Geri Aç
                        </button>
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        ) : inspectorTab === "warnings" ? (
          <FillerWarningsPanel
            warnings={fillerWarnings}
            customWords={customFillerWords}
            onChangeCustomWords={onChangeCustomFillerWords}
            isScanning={isScanningFillers}
            onScan={onScanFillers}
            canEdit={canEdit}
            draftSegments={draftSegments}
            onCommitSegments={onCommitSegments}
            onSoloListenRange={onSoloListenRange}
            onDismissWarning={onDismissWarning}
          />
        ) : inspectorTab === "shorts" ? (
          <ShortsClipsPanel
            jobId={selectedJob.id}
            durationSec={totalDur}
            currentTime={videoTime}
            clips={draftShorts}
            onChangeClips={setDraftShorts}
            onRenderingChange={setIsRenderingShorts}
            onSeek={(sec) => {
              if (previewTab !== "raw") setPreviewTab("raw");
              onSeek(sec);
            }}
          />
        ) : (
          <div className="p-2.5 space-y-2">
            {visibleCaptions.length === 0 ? (
              <p className="text-xs text-slate-500 text-center py-8 px-3">
                Henüz altyazı çıkarılmadı. Ayarlar&apos;dan &quot;Otomatik
                Türkçe Altyazı&quot; veya &quot;Dolgu Sil&quot; açıp analiz
                edin.
              </p>
            ) : (
              visibleCaptions.map((cap) => {
                const isLow = cap.confidence < 0.55;
                const isActive =
                  videoTime >= cap.startSec && videoTime <= cap.endSec;
                return (
                  <div
                    key={cap.id}
                    onClick={() => {
                      onSeek(Math.max(0, cap.startSec - 0.1));
                      onPlayVideo();
                    }}
                    className={`p-2 rounded-lg border space-y-1.5 cursor-pointer transition-colors ${
                      isActive
                        ? "border-amber-400 bg-amber-500/10"
                        : isLow
                          ? "border-amber-500/40 bg-amber-950/20"
                          : "border-slate-800 bg-slate-900/50 hover:border-slate-700"
                    }`}
                  >
                    <div className="flex items-center justify-between text-[10px] font-mono gap-1">
                      <span className="text-slate-400">
                        {fmtTimecode(cap.startSec)} → {fmtTimecode(cap.endSec)}
                      </span>
                      <div className="flex items-center gap-1">
                        {canEdit && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onCommitSegments(
                                insertManualRange(
                                  draftSegments,
                                  Math.max(0, cap.startSec),
                                  cap.endSec,
                                  "CUT",
                                  0,
                                ),
                              );
                            }}
                            className="px-1.5 py-0.5 rounded bg-rose-500/20 hover:bg-rose-500/40 text-rose-300 font-bold cursor-pointer"
                            title="Bu cümleyi videodan kes (Metinden Kurgu)"
                          >
                            ✂ Kes
                          </button>
                        )}
                        <span
                          className={`px-1.5 py-0.2 rounded font-bold ${
                            isLow
                              ? "bg-amber-500/20 text-amber-300"
                              : "bg-emerald-500/15 text-emerald-400"
                          }`}
                        >
                          {isLow
                            ? `Kontrol Et (%${Math.round(cap.confidence * 100)})`
                            : `%${Math.round(cap.confidence * 100)}`}
                        </span>
                      </div>
                    </div>
                    <input
                      type="text"
                      value={cap.text}
                      onClick={(e) => e.stopPropagation()}
                      onChange={(e) => onCaptionChange(cap.id, e.target.value)}
                      className="w-full bg-slate-950 border border-slate-800 rounded-md px-2 py-1 text-xs text-white focus:outline-none focus:ring-1 focus:ring-amber-400"
                    />
                  </div>
                );
              })
            )}
          </div>
        )}
      </ScrollArea>
    </aside>
  );
}
