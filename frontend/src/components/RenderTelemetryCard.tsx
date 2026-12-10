"use client";

import React from "react";
import { Cpu, HardDrive, Activity, Clock, Loader2, Zap } from "lucide-react";
import { SystemMetrics } from "@/types/fasteditx";

interface RenderTelemetryCardProps {
  stepLabel: string;
  progress: number;
  elapsedSec: number;
  estimatedTotalSec: number;
  metrics: SystemMetrics | null;
}

export function formatEta(sec: number): string {
  const s = Math.max(1, Math.round(sec));
  if (s < 60) return `${s} sn`;
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return rem > 0 ? `${m} dk ${rem} sn` : `${m} dk`;
}

export function estimateRenderSeconds(
  rawDurationSec: number,
  estimatedFinalSec: number,
  opts: { outputTiktok: boolean; denoiseAudio: boolean; normalizeAudio: boolean },
  metrics: SystemMetrics | null,
): number {
  const speed = metrics?.speedFactor || 2.5;
  const cutSec = rawDurationSec / Math.max(0.5, speed);
  const audioSec = opts.denoiseAudio || opts.normalizeAudio ? cutSec * 0.15 : 0;
  const tiktokSec = opts.outputTiktok
    ? estimatedFinalSec / Math.max(0.6, speed * 0.85)
    : 0;
  return Math.max(4, Math.round(cutSec + audioSec + tiktokSec));
}

export function RenderTelemetryCard({
  stepLabel,
  progress,
  elapsedSec,
  estimatedTotalSec,
  metrics,
}: RenderTelemetryCardProps) {
  const remainingSec =
    progress >= 15
      ? Math.max(1, Math.round((elapsedSec / (progress / 100)) - elapsedSec))
      : Math.max(1, estimatedTotalSec - elapsedSec);

  return (
    <div className="w-full max-w-lg bg-[#0f141c]/95 border border-slate-700/80 rounded-2xl p-5 shadow-2xl space-y-4 backdrop-blur-md">
      {/* Header */}
      <div className="flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 min-w-0">
          <Loader2 className="w-5 h-5 text-cyan-400 animate-spin shrink-0" />
          <div className="min-w-0">
            <p className="text-sm font-bold text-white truncate">{stepLabel}</p>
            {metrics && (
              <p className="text-[10px] text-slate-400 truncate">
                {metrics.cpuModel} • {metrics.cores} Çekirdek ({metrics.arch})
              </p>
            )}
          </div>
        </div>
        <span className="text-lg font-mono font-black text-cyan-400 shrink-0">
          %{progress}
        </span>
      </div>

      {/* Progress Bar */}
      <div className="w-full h-2 bg-slate-800 rounded-full overflow-hidden">
        <div
          className="h-full bg-gradient-to-r from-indigo-500 via-cyan-400 to-emerald-400 transition-all duration-500"
          style={{ width: `${Math.max(6, progress)}%` }}
        />
      </div>

      {/* Time Stats */}
      <div className="grid grid-cols-2 gap-2.5">
        <div className="bg-slate-900/90 border border-slate-800 rounded-xl px-3 py-2 flex items-center justify-between">
          <span className="text-[11px] text-slate-400 flex items-center gap-1.5">
            <Clock className="w-3.5 h-3.5 text-slate-400" />
            Geçen Süre
          </span>
          <span className="text-xs font-mono font-bold text-white">
            {formatEta(elapsedSec)}
          </span>
        </div>
        <div className="bg-slate-900/90 border border-slate-800 rounded-xl px-3 py-2 flex items-center justify-between">
          <span className="text-[11px] text-slate-400 flex items-center gap-1.5">
            <Zap className="w-3.5 h-3.5 text-amber-400" />
            Tahmini Kalan
          </span>
          <span className="text-xs font-mono font-bold text-amber-300">
            ~{formatEta(remainingSec)}
          </span>
        </div>
      </div>

      {/* Live System Telemetry */}
      {metrics && (
        <div className="space-y-3 pt-1 border-t border-slate-800">
          <div className="grid grid-cols-2 gap-3">
            {/* CPU */}
            <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-3 space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-400 font-semibold flex items-center gap-1.5">
                  <Cpu className="w-3.5 h-3.5 text-indigo-400" />
                  CPU Kullanımı
                </span>
                <span className="font-mono font-bold text-indigo-300">
                  %{metrics.cpuUsagePct}
                </span>
              </div>
              {/* Per-core mini bars */}
              <div className="flex items-end gap-0.5 h-7">
                {metrics.perCorePct.slice(0, 16).map((pct, idx) => (
                  <div
                    key={idx}
                    className="flex-1 bg-slate-800 rounded-xs h-full flex items-end overflow-hidden"
                    title={`Çekirdek ${idx + 1}: %${pct}`}
                  >
                    <div
                      className={`w-full transition-all duration-300 ${
                        pct > 80
                          ? "bg-rose-400"
                          : pct > 50
                            ? "bg-amber-400"
                            : "bg-indigo-400"
                      }`}
                      style={{ height: `${Math.max(8, pct)}%` }}
                    />
                  </div>
                ))}
              </div>
            </div>

            {/* RAM */}
            <div className="bg-slate-900/80 border border-slate-800 rounded-xl p-3 space-y-2 flex flex-col justify-between">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-400 font-semibold flex items-center gap-1.5">
                  <HardDrive className="w-3.5 h-3.5 text-emerald-400" />
                  Bellek (RAM)
                </span>
                <span className="font-mono font-bold text-emerald-300">
                  %{metrics.memUsagePct}
                </span>
              </div>
              <div className="space-y-1">
                <div className="w-full h-2 bg-slate-800 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-emerald-400 transition-all duration-300"
                    style={{ width: `${metrics.memUsagePct}%` }}
                  />
                </div>
                <p className="text-[10px] font-mono text-slate-400 text-right">
                  {metrics.memUsedGb} GB / {metrics.memTotalGb} GB
                </p>
              </div>
            </div>
          </div>

          {/* Active Media Processes */}
          <div className="bg-slate-900/80 border border-slate-800 rounded-xl px-3 py-2 flex flex-wrap items-center justify-between gap-2 text-[11px]">
            <span className="text-slate-400 font-semibold flex items-center gap-1.5">
              <Activity className="w-3.5 h-3.5 text-cyan-400" />
              Aktif Motorlar:
            </span>
            <div className="flex items-center gap-2">
              {metrics.activeProcesses.length > 0 ? (
                metrics.activeProcesses.map((p) => (
                  <span
                    key={p.name}
                    className="px-2 py-0.5 rounded-md bg-cyan-500/15 text-cyan-300 border border-cyan-500/30 font-mono text-[10px] font-bold"
                  >
                    {p.name}: CPU %{p.cpuPct} • {Math.round(p.memMb)} MB
                  </span>
                ))
              ) : (
                <span className="text-slate-500 font-mono text-[10px]">
                  Hazırlanıyor... (Yük: {metrics.loadAvg1m})
                </span>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
