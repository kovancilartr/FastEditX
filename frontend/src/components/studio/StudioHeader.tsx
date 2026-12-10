"use client";

import React from "react";
import {
  Check,
  Clapperboard,
  Download,
  Film,
  FolderKanban,
  Loader2,
  Redo2,
  SlidersHorizontal,
  Terminal,
  Undo2,
  Wand2,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { ChainedClip, SystemMetrics, VideoJob } from "@/types/fasteditx";
import { EditSettingsState } from "@/components/SettingsSheet";
import {
  estimateRenderSeconds,
  formatEta,
} from "@/components/RenderTelemetryCard";
import { fmtTimecode } from "@/components/NleTimelineDock";
import { getDownloadUrl } from "@/lib/api";

interface StudioHeaderProps {
  jobsCount: number;
  selectedJob: VideoJob | null;
  chainedClips: ChainedClip[];
  totalDur: number;
  estimatedDur: number;
  settings: EditSettingsState;
  sysMetrics: SystemMetrics | null;
  busyAction: boolean;
  canUndo: boolean;
  canRedo: boolean;
  undoCount: number;
  redoCount: number;
  onUndo: () => void;
  onRedo: () => void;
  onOpenProjects: () => void;
  onOpenMediaBin: () => void;
  onOpenAiStudio: () => void;
  onOpenLogs: () => void;
  onOpenSettings: () => void;
  onApproveAndRender: () => void;
}

export function StudioHeader({
  jobsCount,
  selectedJob,
  chainedClips,
  totalDur,
  estimatedDur,
  settings,
  sysMetrics,
  busyAction,
  canUndo,
  canRedo,
  undoCount,
  redoCount,
  onUndo,
  onRedo,
  onOpenProjects,
  onOpenMediaBin,
  onOpenAiStudio,
  onOpenLogs,
  onOpenSettings,
  onApproveAndRender,
}: StudioHeaderProps) {
  const canEdit =
    selectedJob?.status === "REVIEW" || selectedJob?.status === "COMPLETED";

  return (
    <header className="h-13 shrink-0 px-4 border-b border-slate-800/90 bg-[#11161f] flex items-center justify-between gap-3 z-20">
      {/* Left: Brand + Projects + Media Bin + Undo/Redo */}
      <div className="flex items-center gap-2.5 min-w-0">
        <div className="flex items-center gap-2 shrink-0">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-indigo-500 to-cyan-500 flex items-center justify-center shadow-md shadow-indigo-500/20">
            <Clapperboard className="w-4 h-4 text-white" />
          </div>
          <span className="text-sm font-black tracking-tight text-white">
            FastEdit<span className="text-cyan-400">X</span>
          </span>
        </div>

        <div className="h-5 w-px bg-slate-800" />

        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={onOpenProjects}
          className="h-8 px-2.5 text-xs font-semibold text-slate-200 hover:bg-slate-800 gap-2"
        >
          <FolderKanban className="w-3.5 h-3.5 text-cyan-400" />
          Projeler
          <Badge
            variant="secondary"
            className="bg-slate-800 text-slate-300 text-[10px] px-1.5 py-0"
          >
            {jobsCount}
          </Badge>
        </Button>

        <Button
          type="button"
          variant="ghost"
          size="sm"
          onClick={onOpenMediaBin}
          className="h-8 px-2.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/15 hover:text-emerald-200 gap-1.5"
          title="Çalışma Alanı (Medya Havuzu) — Çoklu video yükle ve timeline'a zincirle"
        >
          <Film className="w-3.5 h-3.5 text-emerald-400" />
          Çalışma Alanı
          {chainedClips.length > 0 && (
            <Badge
              variant="secondary"
              className="bg-emerald-500/20 text-emerald-300 text-[10px] px-1.5 py-0"
            >
              +{chainedClips.length}
            </Badge>
          )}
        </Button>

        {canEdit && (
          <>
            <div className="h-5 w-px bg-slate-800" />
            <div className="flex items-center gap-0.5">
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={!canUndo}
                onClick={onUndo}
                className="h-8 px-2 text-xs text-slate-300 hover:bg-slate-800 hover:text-white disabled:opacity-30 gap-1"
                title={`Geri Al (Cmd/Ctrl + Z)${undoCount > 0 ? ` — ${undoCount} adım` : ""}`}
              >
                <Undo2 className="w-3.5 h-3.5" />
                {undoCount > 0 && (
                  <span className="text-[10px] font-mono text-slate-400">
                    {undoCount}
                  </span>
                )}
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="sm"
                disabled={!canRedo}
                onClick={onRedo}
                className="h-8 px-2 text-xs text-slate-300 hover:bg-slate-800 hover:text-white disabled:opacity-30 gap-1"
                title={`İleri Al (Cmd/Ctrl + Shift + Z)${redoCount > 0 ? ` — ${redoCount} adım` : ""}`}
              >
                <Redo2 className="w-3.5 h-3.5" />
              </Button>
            </div>
          </>
        )}
      </div>

      {/* Center: Active Video Title & Saved-Time Summary */}
      {selectedJob && (
        <div className="hidden md:flex items-center gap-3 min-w-0">
          <span className="text-xs font-bold text-white truncate max-w-[240px]">
            {selectedJob.title}
          </span>
          <Badge
            className={`text-[10px] font-bold border-0 ${
              selectedJob.status === "REVIEW"
                ? "bg-amber-500/20 text-amber-300"
                : selectedJob.status === "COMPLETED"
                  ? "bg-emerald-500/20 text-emerald-300"
                  : selectedJob.status === "FAILED"
                    ? "bg-rose-500/20 text-rose-300"
                    : "bg-cyan-500/20 text-cyan-300"
            }`}
          >
            {selectedJob.status === "REVIEW"
              ? "ONAY BEKLİYOR"
              : selectedJob.status === "COMPLETED"
                ? "TAMAMLANDI"
                : selectedJob.status === "FAILED"
                  ? "HATA"
                  : selectedJob.currentStep || "İŞLENİYOR"}
          </Badge>
          {totalDur > 0 &&
            (() => {
              const outSec =
                selectedJob.tiktokDurationSec ||
                selectedJob.youtubeDurationSec ||
                estimatedDur;
              const saved = Math.max(0, totalDur - outSec);
              const pct =
                totalDur > 0 ? Math.round((saved / totalDur) * 100) : 0;
              return (
                <span className="text-[11px] font-mono text-slate-400 flex items-center gap-1.5">
                  <span>
                    {fmtTimecode(totalDur).slice(0, 5)} →{" "}
                    <span className="text-emerald-400 font-bold">
                      {fmtTimecode(outSec).slice(0, 5)}
                    </span>
                  </span>
                  {saved >= 0.5 && (
                    <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-300 text-[10px] font-bold">
                      -{saved.toFixed(1)}s · %{pct}
                    </span>
                  )}
                </span>
              );
            })()}
        </div>
      )}

      {/* Right: AI Cover + Logs + Settings + Primary Render/Export CTA */}
      <div className="flex items-center gap-2 shrink-0">
        {selectedJob && (
          <>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onOpenAiStudio}
              className="h-8 px-2.5 text-xs font-semibold bg-amber-500/10 border-amber-500/40 text-amber-300 hover:bg-amber-500/20 hover:text-amber-200 gap-1.5"
              title="YouTube (16:9) & TikTok/Instagram (9:16) Kapak Tasarım Stüdyosu"
            >
              <Wand2 className="w-3.5 h-3.5 text-amber-400" />
              <span className="hidden sm:inline">Kapak Tasarla</span>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={onOpenLogs}
              className="h-8 px-2.5 text-xs font-semibold bg-slate-900 border-slate-700 text-slate-300 hover:bg-slate-800 hover:text-emerald-300 gap-1.5"
              title="Geliştirici Logları & Performans Raporu"
            >
              <Terminal className="w-3.5 h-3.5 text-emerald-400" />
              <span className="hidden sm:inline">Loglar</span>
            </Button>
          </>
        )}
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onOpenSettings}
          className="h-8 px-3 text-xs font-semibold bg-slate-900 border-slate-700 text-slate-200 hover:bg-slate-800 hover:text-white gap-1.5"
        >
          <SlidersHorizontal className="w-3.5 h-3.5 text-cyan-400" />
          Ayarlar
        </Button>

        {selectedJob?.status === "REVIEW" && (
          <div className="flex items-center gap-2">
            {totalDur > 0 && (
              <span
                className="hidden lg:inline-flex items-center gap-1.5 text-[11px] font-mono text-slate-300 bg-slate-900 border border-slate-800 px-2.5 py-1 rounded-md"
                title={
                  sysMetrics
                    ? `${sysMetrics.cpuModel} (${sysMetrics.cores} çekirdek) performansına göre tahmini render süresi`
                    : "Tahmini render süresi"
                }
              >
                Tahmini Render:{" "}
                <strong className="text-amber-300">
                  ~
                  {formatEta(
                    estimateRenderSeconds(
                      totalDur,
                      estimatedDur,
                      settings,
                      sysMetrics,
                    ),
                  )}
                </strong>
              </span>
            )}
            <Button
              type="button"
              size="sm"
              disabled={busyAction}
              onClick={onApproveAndRender}
              className="h-8 px-4 text-xs font-bold bg-gradient-to-r from-emerald-500 to-cyan-500 hover:from-emerald-400 hover:to-cyan-400 text-white gap-1.5 shadow-lg shadow-emerald-500/20"
            >
              {busyAction ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Check className="w-3.5 h-3.5" />
              )}
              Onayla ve Kurgula
            </Button>
          </div>
        )}

        {selectedJob?.status === "COMPLETED" && (
          <div className="flex items-center gap-1.5">
            <Button
              type="button"
              size="sm"
              disabled={busyAction}
              onClick={onApproveAndRender}
              title="Yeniden analiz etmeden mevcut timeline ve Outro/kliplerle tekrar render al"
              className="h-8 px-3 text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white gap-1.5"
            >
              {busyAction ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
              ) : (
                <Check className="w-3.5 h-3.5" />
              )}
              Tekrar Kurgula
            </Button>
            {selectedJob.youtubePath && (
              <a
                href={getDownloadUrl(selectedJob.id, "youtube")}
                className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md bg-rose-600 hover:bg-rose-500 text-white text-xs font-bold transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                YouTube
              </a>
            )}
            {selectedJob.tiktokPath && (
              <a
                href={getDownloadUrl(selectedJob.id, "tiktok")}
                className="inline-flex items-center gap-1.5 h-8 px-3 rounded-md bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-bold transition-colors"
              >
                <Download className="w-3.5 h-3.5" />
                TikTok
              </a>
            )}
          </div>
        )}
      </div>
    </header>
  );
}
