"use client";

import React, { useMemo, useState } from "react";
import {
  Scissors,
  Gauge,
  Check,
  Sparkles,
  Plus,
  RotateCcw,
  ShieldCheck,
} from "lucide-react";
import { TimelineSegment } from "@/types/fasteditx";

interface TimelineEditorProps {
  segments: TimelineSegment[];
  durationSec: number;
  currentTime: number;
  defaultSpeed: number;
  onSeek: (sec: number) => void;
  onChange: (segments: TimelineSegment[]) => void;
  onApprove: () => void;
  onReanalyze: () => void;
  isSubmitting: boolean;
}

function fmtSec(sec: number): string {
  const m = Math.floor(sec / 60);
  const s = (sec % 60).toFixed(1).padStart(4, "0");
  return `${String(m).padStart(2, "0")}:${s}`;
}

/**
 * Splits/replaces any existing segments overlapping [inSec, outSec] with a new manual segment.
 */
function insertManualRange(
  segments: TimelineSegment[],
  inSec: number,
  outSec: number,
  action: "CUT" | "SPEED",
  speed: number,
): TimelineSegment[] {
  const next: TimelineSegment[] = [];

  for (const seg of segments) {
    if (seg.endSec <= inSec || seg.startSec >= outSec) {
      next.push(seg);
      continue;
    }
    if (seg.startSec < inSec) {
      next.push({
        ...seg,
        id: `${seg.id}_l_${Math.random().toString(36).slice(2, 5)}`,
        endSec: Number(inSec.toFixed(3)),
      });
    }
    if (seg.endSec > outSec) {
      next.push({
        ...seg,
        id: `${seg.id}_r_${Math.random().toString(36).slice(2, 5)}`,
        startSec: Number(outSec.toFixed(3)),
      });
    }
  }

  next.push({
    id: `manual_${Date.now().toString(36)}`,
    startSec: Number(inSec.toFixed(3)),
    endSec: Number(outSec.toFixed(3)),
    action,
    speed: action === "CUT" ? 0 : speed,
    source: "MANUAL",
  });

  return next.sort((a, b) => a.startSec - b.startSec);
}

export function TimelineEditor({
  segments,
  durationSec,
  currentTime,
  defaultSpeed,
  onSeek,
  onChange,
  onApprove,
  onReanalyze,
  isSubmitting,
}: TimelineEditorProps) {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [inSec, setInSec] = useState<number>(0);
  const [outSec, setOutSec] = useState<number>(0);

  const totalDur = useMemo(() => {
    if (durationSec > 0) return durationSec;
    return segments.reduce((max, s) => Math.max(max, s.endSec), 1);
  }, [durationSec, segments]);

  const estimatedSec = useMemo(() => {
    return segments.reduce((sum, s) => {
      const len = Math.max(0, s.endSec - s.startSec);
      if (s.action === "CUT") return sum;
      if (s.action === "SPEED") return sum + len / Math.max(1.1, s.speed);
      return sum + len;
    }, 0);
  }, [segments]);

  const editSegments = useMemo(
    () => segments.filter((s) => s.action !== "KEEP"),
    [segments],
  );

  const selectedSeg = segments.find((s) => s.id === selectedId) || null;

  const updateSegmentAction = (
    id: string,
    action: "KEEP" | "CUT" | "SPEED",
  ) => {
    onChange(
      segments.map((s) =>
        s.id === id
          ? {
              ...s,
              action,
              speed:
                action === "CUT"
                  ? 0
                  : action === "SPEED"
                    ? s.speed > 1
                      ? s.speed
                      : defaultSpeed
                    : 1,
            }
          : s,
      ),
    );
  };

  const handleAddManual = (action: "CUT" | "SPEED") => {
    const start = Math.max(0, Math.min(inSec, outSec));
    const end = Math.min(totalDur, Math.max(inSec, outSec));
    if (end - start < 0.15) return;
    onChange(
      insertManualRange(
        segments,
        start,
        end,
        action,
        action === "SPEED" ? defaultSpeed : 0,
      ),
    );
  };

  const playheadPct = Math.min(100, Math.max(0, (currentTime / totalDur) * 100));
  const savedPct =
    totalDur > 0 ? Math.max(0, Math.round((1 - estimatedSec / totalDur) * 100)) : 0;

  return (
    <div className="bg-slate-950/90 border border-slate-800 rounded-2xl p-4 space-y-4">
      {/* Header & Summary */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h4 className="text-xs font-bold text-white flex items-center gap-1.5">
            <Scissors className="w-3.5 h-3.5 text-cyan-400" />
            İnteraktif Kurgu Timeline ({editSegments.length} işlem alanı)
          </h4>
          <p className="text-[11px] text-slate-400 mt-0.5">
            Ham: <span className="text-slate-200 font-semibold">{fmtSec(totalDur)}</span>{" "}
            → Tahmini Yeni Süre:{" "}
            <span className="text-emerald-400 font-bold">
              {fmtSec(estimatedSec)} (%{savedPct} kısalır)
            </span>
          </p>
        </div>

        <div className="flex items-center gap-2 text-[10px] font-semibold">
          <span className="inline-flex items-center gap-1 text-emerald-400">
            <span className="w-2.5 h-2.5 rounded-xs bg-emerald-500/80" /> Koru
          </span>
          <span className="inline-flex items-center gap-1 text-rose-400">
            <span className="w-2.5 h-2.5 rounded-xs bg-rose-500/85" /> Kes
          </span>
          <span className="inline-flex items-center gap-1 text-cyan-400">
            <span className="w-2.5 h-2.5 rounded-xs bg-cyan-500/85" /> Hızlandır
          </span>
        </div>
      </div>

      {/* Visual Proportional Timeline Bar */}
      <div className="relative h-12 bg-slate-900 rounded-xl border border-slate-800 overflow-hidden flex select-none">
        {segments.map((seg) => {
          const widthPct = ((seg.endSec - seg.startSec) / totalDur) * 100;
          const isSelected = seg.id === selectedId;
          const colorCls =
            seg.action === "CUT"
              ? "bg-rose-500/80 hover:bg-rose-400"
              : seg.action === "SPEED"
                ? "bg-cyan-500/80 hover:bg-cyan-400"
                : "bg-emerald-500/45 hover:bg-emerald-500/65";

          return (
            <button
              key={seg.id}
              type="button"
              onClick={() => {
                setSelectedId(seg.id);
                onSeek(seg.startSec);
              }}
              style={{ width: `${Math.max(0.3, widthPct)}%` }}
              title={`${fmtSec(seg.startSec)} - ${fmtSec(seg.endSec)} (${
                seg.action === "CUT"
                  ? "Kesilecek"
                  : seg.action === "SPEED"
                    ? `${seg.speed}x Hız`
                    : "Normal"
              })`}
              className={`h-full border-r border-slate-950/60 transition-colors cursor-pointer relative ${colorCls} ${
                isSelected ? "ring-2 ring-inset ring-white" : ""
              }`}
            />
          );
        })}

        {/* Playhead Needle */}
        <div
          className="absolute top-0 bottom-0 w-0.5 bg-white shadow-[0_0_8px_rgba(255,255,255,0.9)] pointer-events-none"
          style={{ left: `${playheadPct}%` }}
        />
      </div>

      {/* Selected Segment Inspector */}
      {selectedSeg ? (
        <div className="flex flex-wrap items-center justify-between gap-2 p-3 rounded-xl bg-slate-900 border border-slate-700/80">
          <div className="text-xs">
            <span className="text-slate-400">Seçili Aralık: </span>
            <span className="font-bold text-white">
              {fmtSec(selectedSeg.startSec)} – {fmtSec(selectedSeg.endSec)}
            </span>
            <span className="text-slate-400 ml-2">
              ({(selectedSeg.endSec - selectedSeg.startSec).toFixed(1)} sn)
            </span>
          </div>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => updateSegmentAction(selectedSeg.id, "KEEP")}
              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer ${
                selectedSeg.action === "KEEP"
                  ? "bg-emerald-500 text-white"
                  : "bg-slate-800 text-slate-300 hover:bg-slate-700"
              }`}
            >
              <ShieldCheck className="w-3.5 h-3.5" />
              İptal Et (Koru)
            </button>
            <button
              type="button"
              onClick={() => updateSegmentAction(selectedSeg.id, "CUT")}
              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer ${
                selectedSeg.action === "CUT"
                  ? "bg-rose-500 text-white"
                  : "bg-slate-800 text-slate-300 hover:bg-slate-700"
              }`}
            >
              <Scissors className="w-3.5 h-3.5" />
              Kes
            </button>
            <button
              type="button"
              onClick={() => updateSegmentAction(selectedSeg.id, "SPEED")}
              className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer ${
                selectedSeg.action === "SPEED"
                  ? "bg-cyan-500 text-white"
                  : "bg-slate-800 text-slate-300 hover:bg-slate-700"
              }`}
            >
              <Gauge className="w-3.5 h-3.5" />
              {defaultSpeed}x Hızlandır
            </button>
          </div>
        </div>
      ) : (
        <p className="text-[11px] text-slate-500">
          İpucu: Yukarıdaki renkli bloklardan birine tıklayarak o saniyeyi izleyebilir, kesimi iptal edebilir veya değiştirebilirsiniz.
        </p>
      )}

      {/* Manual Range Addition */}
      <div className="p-3 rounded-xl bg-slate-900/70 border border-slate-800 flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <span className="font-bold text-slate-300 flex items-center gap-1">
            <Plus className="w-3.5 h-3.5 text-cyan-400" />
            Ek Alan:
          </span>
          <button
            type="button"
            onClick={() => setInSec(Number(currentTime.toFixed(1)))}
            className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-semibold cursor-pointer"
          >
            Başlangıç Al ({fmtSec(inSec)})
          </button>
          <button
            type="button"
            onClick={() => setOutSec(Number(currentTime.toFixed(1)))}
            className="px-2 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-[11px] font-semibold cursor-pointer"
          >
            Bitiş Al ({fmtSec(outSec)})
          </button>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            disabled={Math.abs(outSec - inSec) < 0.15}
            onClick={() => handleAddManual("CUT")}
            className="px-2.5 py-1.5 rounded-lg bg-rose-500/20 hover:bg-rose-500/30 text-rose-300 border border-rose-500/30 text-[11px] font-bold disabled:opacity-35 cursor-pointer"
          >
            + Aralığı Kes
          </button>
          <button
            type="button"
            disabled={Math.abs(outSec - inSec) < 0.15}
            onClick={() => handleAddManual("SPEED")}
            className="px-2.5 py-1.5 rounded-lg bg-cyan-500/20 hover:bg-cyan-500/30 text-cyan-300 border border-cyan-500/30 text-[11px] font-bold disabled:opacity-35 cursor-pointer"
          >
            + {defaultSpeed}x Hızlandır
          </button>
        </div>
      </div>

      {/* Action Footer */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <button
          type="button"
          onClick={onReanalyze}
          disabled={isSubmitting}
          className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold flex items-center gap-1.5 cursor-pointer"
        >
          <RotateCcw className="w-3.5 h-3.5" />
          Otomatik Analizi Sıfırla
        </button>

        <button
          type="button"
          onClick={onApprove}
          disabled={isSubmitting}
          className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-emerald-500 to-cyan-500 hover:from-emerald-400 hover:to-cyan-400 text-white text-xs font-bold shadow-lg shadow-emerald-500/20 flex items-center gap-2 cursor-pointer disabled:opacity-50"
        >
          {isSubmitting ? (
            <>
              <Sparkles className="w-4 h-4 animate-spin" />
              Başlatılıyor...
            </>
          ) : (
            <>
              <Check className="w-4 h-4" />
              Onayla ve Kurgula
            </>
          )}
        </button>
      </div>
    </div>
  );
}
