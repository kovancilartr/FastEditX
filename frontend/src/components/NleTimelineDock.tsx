"use client";

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  Scissors,
  Gauge,
  ZoomIn,
  ZoomOut,
  RotateCcw,
  Flag,
  Video,
  Volume2,
  MousePointer2,
  SplitSquareHorizontal,
  Undo2,
  Redo2,
  Magnet,
  Space,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  ChainedClip,
  FillerWarningItem,
  TimelineMarker,
  TimelineSegment,
} from "@/types/fasteditx";

interface NleTimelineDockProps {
  segments: TimelineSegment[];
  durationSec: number;
  currentTime: number;
  defaultSpeed: number;
  selectedId: string | null;
  onSelectSegment: (id: string | null) => void;
  onSeek: (sec: number) => void;
  onChange: (segments: TimelineSegment[]) => void;
  onReanalyze: () => void;
  inSec: number | null;
  outSec: number | null;
  onSetIn: (sec: number) => void;
  onSetOut: (sec: number) => void;
  onClearRange: () => void;
  activeTool: "select" | "razor";
  onChangeTool: (tool: "select" | "razor") => void;
  canUndo?: boolean;
  canRedo?: boolean;
  onUndo?: () => void;
  onRedo?: () => void;
  waveformPeaks?: number[];
  useIntro?: boolean;
  useOutro?: boolean;
  introDurationSec?: number;
  outroDurationSec?: number;
  introTrimSec?: number;
  outroTrimSec?: number;
  chainedClips?: ChainedClip[];
  activeChainedClipId?: string | null;
  onSelectChainedClip?: (clipId: string, seekSec?: number) => void;
  onTrimChainedClip?: (clipId: string, trimSec: number, commit?: boolean) => void;
  onTrimMediaSlot?: (slot: "intro" | "outro", trimSec: number, commit?: boolean) => void;
  activeMediaPart?: "intro" | "raw" | "outro" | "chained";
  onPreviewMediaSlot?: (slot: "intro" | "outro", seekSec?: number) => void;
  onOpenSettings?: () => void;
  onOpenEffects?: (segId: string) => void;
  fillerWarnings?: FillerWarningItem[];
  markers?: TimelineMarker[];
  onDeleteMarker?: (id: string) => void;
  onClearMarkers?: () => void;
  isPlaying?: boolean;
  readOnly?: boolean;
}

export function fmtTimecode(sec: number): string {
  const safe = Math.max(0, sec);
  const m = Math.floor(safe / 60);
  const s = Math.floor(safe % 60);
  const ds = Math.floor((safe - Math.floor(safe)) * 10);
  return `${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}.${ds}`;
}

export function splitSegmentAt(
  segments: TimelineSegment[],
  splitSec: number,
): { next: TimelineSegment[]; rightId: string | null } {
  let rightId: string | null = null;
  const next: TimelineSegment[] = [];

  for (const seg of segments) {
    if (splitSec > seg.startSec + 0.08 && splitSec < seg.endSec - 0.08) {
      const cutAt = Number(splitSec.toFixed(3));
      const leftId = `${seg.id}_a_${Date.now().toString(36).slice(-3)}`;
      const newRightId = `${seg.id}_b_${Date.now().toString(36).slice(-3)}`;
      rightId = newRightId;
      next.push(
        { ...seg, id: leftId, endSec: cutAt },
        { ...seg, id: newRightId, startSec: cutAt },
      );
    } else {
      next.push(seg);
    }
  }

  return { next, rightId };
}

export function insertManualRange(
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

export function NleTimelineDock({
  segments,
  durationSec,
  currentTime,
  defaultSpeed,
  selectedId,
  onSelectSegment,
  onSeek,
  onChange,
  onReanalyze,
  inSec,
  outSec,
  onSetIn,
  onSetOut,
  onClearRange,
  activeTool,
  onChangeTool,
  canUndo = false,
  canRedo = false,
  onUndo,
  onRedo,
  waveformPeaks = [],
  useIntro = false,
  useOutro = false,
  introDurationSec = 0,
  outroDurationSec = 0,
  introTrimSec,
  outroTrimSec,
  chainedClips = [],
  activeChainedClipId = null,
  onSelectChainedClip,
  onTrimChainedClip,
  onTrimMediaSlot,
  activeMediaPart = "raw",
  onPreviewMediaSlot,
  onOpenSettings,
  onOpenEffects,
  fillerWarnings = [],
  markers = [],
  onDeleteMarker,
  onClearMarkers,
  isPlaying = false,
  readOnly = false,
}: NleTimelineDockProps) {
  const [zoom, setZoom] = useState<number>(2);
  const [dockHeight, setDockHeight] = useState<number>(304);
  const [resizingDock, setResizingDock] = useState<{ startY: number; origH: number } | null>(null);
  const [isScrubbing, setIsScrubbing] = useState<boolean>(false);
  const [hoverSec, setHoverSec] = useState<number | null>(null);
  const [magnetOn, setMagnetOn] = useState<boolean>(true);
  const [dragSegId, setDragSegId] = useState<string | null>(null);
  const [dragOverSegId, setDragOverSegId] = useState<string | null>(null);
  const [dragOverV2, setDragOverV2] = useState<boolean>(false);
  const [resizingCallout, setResizingCallout] = useState<{
    segId: string;
    startX: number;
    origDur: number;
    maxDur: number;
  } | null>(null);
  const [resizingSlot, setResizingSlot] = useState<{
    slot: "intro" | "outro";
    startX: number;
    origDur: number;
    maxDur: number;
    latestDur: number;
  } | null>(null);
  const [resizingChained, setResizingChained] = useState<{
    clipId: string;
    startX: number;
    origDur: number;
    maxDur: number;
  } | null>(null);
  const [draggingV2Seg, setDraggingV2Seg] = useState<{
    segId: string;
    startX: number;
    origStart: number;
    dur: number;
  } | null>(null);
  const [trimmingEdge, setTrimmingEdge] = useState<{
    leftId: string;
    rightId: string;
    startX: number;
    origBoundary: number;
    minBoundary: number;
    maxBoundary: number;
  } | null>(null);
  const trackContainerRef = useRef<HTMLDivElement>(null);
  const innerTrackRef = useRef<HTMLDivElement>(null);
  const waveformCanvasRef = useRef<HTMLCanvasElement>(null);
  const v1WaveformCanvasRef = useRef<HTMLCanvasElement>(null);

  const mainDur = useMemo(() => {
    if (durationSec > 0) return durationSec;
    return segments.reduce((max, s) => Math.max(max, s.endSec), 1);
  }, [durationSec, segments]);

  const introMaxDur = Math.max(2, introDurationSec || 4);
  const outroMaxDur = Math.max(2, outroDurationSec || 4);
  const introDur = useIntro
    ? Math.min(introMaxDur, Math.max(1, introTrimSec ?? introMaxDur))
    : 0;
  const outroDur = useOutro
    ? Math.min(outroMaxDur, Math.max(1, outroTrimSec ?? outroMaxDur))
    : 0;

  const beforeClips = useMemo(
    () => chainedClips.filter((c) => c.position === "BEFORE"),
    [chainedClips],
  );
  const afterClips = useMemo(
    () => chainedClips.filter((c) => c.position === "AFTER"),
    [chainedClips],
  );
  const beforeTotalDur = beforeClips.reduce(
    (s, c) => s + Math.max(1, c.trimSec || c.durationSec),
    0,
  );
  const afterTotalDur = afterClips.reduce(
    (s, c) => s + Math.max(1, c.trimSec || c.durationSec),
    0,
  );

  const preMainDur = introDur + beforeTotalDur;
  const postMainStart = preMainDur + mainDur;
  const totalDur = preMainDur + mainDur + afterTotalDur + outroDur;
  const mainLeftPct = (preMainDur / totalDur) * 100;
  const mainWidthPct = (mainDur / totalDur) * 100;
  const introWidthPct = (introDur / totalDur) * 100;
  const outroWidthPct = (outroDur / totalDur) * 100;

  // Unified sequence playhead position (Intro -> Before Clips -> Main -> After Clips -> Outro)
  const sequenceCurrentTime = useMemo(() => {
    if (activeMediaPart === "intro") return Math.min(introDur, currentTime);
    if (activeMediaPart === "outro")
      return postMainStart + afterTotalDur + Math.min(outroDur, currentTime);
    if (activeMediaPart === "chained" && activeChainedClipId) {
      let acc = introDur;
      for (const c of beforeClips) {
        const d = Math.max(1, c.trimSec || c.durationSec);
        if (c.id === activeChainedClipId) return acc + Math.min(d, currentTime);
        acc += d;
      }
      acc = postMainStart;
      for (const c of afterClips) {
        const d = Math.max(1, c.trimSec || c.durationSec);
        if (c.id === activeChainedClipId) return acc + Math.min(d, currentTime);
        acc += d;
      }
    }
    return preMainDur + currentTime;
  }, [
    activeMediaPart,
    activeChainedClipId,
    introDur,
    outroDur,
    preMainDur,
    postMainStart,
    afterTotalDur,
    beforeClips,
    afterClips,
    currentTime,
  ]);

  // Drag right edge of chained Media Bin clip on V2
  useEffect(() => {
    if (!resizingChained) return;
    let latest = resizingChained.origDur;
    const onMove = (e: MouseEvent) => {
      const el = innerTrackRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0) return;
      const deltaSec = ((e.clientX - resizingChained.startX) / rect.width) * totalDur;
      latest = Number(
        Math.min(
          resizingChained.maxDur,
          Math.max(1.0, resizingChained.origDur + deltaSec),
        ).toFixed(1),
      );
      onTrimChainedClip?.(resizingChained.clipId, latest, false);
    };
    const onUp = () => {
      onTrimChainedClip?.(resizingChained.clipId, latest, true);
      setResizingChained(null);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
  }, [resizingChained, totalDur, onTrimChainedClip]);

  // Playhead-centered zoom helper: keeps the red playhead fixed at the same viewport point while zooming
  const applyPlayheadCenteredZoom = (nextZoomRaw: number) => {
    const nextZoom = Math.min(40, Math.max(1, Number(nextZoomRaw.toFixed(2))));
    const container = trackContainerRef.current;
    setZoom(nextZoom);
    if (!container || totalDur <= 0) return;
    requestAnimationFrame(() => {
      const c = trackContainerRef.current;
      if (!c) return;
      const playheadRatio = Math.min(1, Math.max(0, sequenceCurrentTime / totalDur));
      const newScrollWidth = c.clientWidth * Math.max(1, nextZoom);
      const targetScrollLeft = playheadRatio * newScrollWidth - c.clientWidth * 0.45;
      c.scrollLeft = Math.max(0, targetScrollLeft);
    });
  };

  // N key toggles Magnetic Snap, '\' fits entire timeline to screen, '+/-' zooms centered on playhead
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement
      )
        return;
      if (e.key.toLowerCase() === "n") {
        setMagnetOn((v) => !v);
      } else if (e.key === "\\" || e.code === "Backslash") {
        e.preventDefault();
        applyPlayheadCenteredZoom(1);
      } else if (e.key === "=" || e.key === "+") {
        e.preventDefault();
        applyPlayheadCenteredZoom(Math.min(40, Number((zoom * 1.25).toFixed(1))));
      } else if (e.key === "-" || e.key === "_") {
        e.preventDefault();
        applyPlayheadCenteredZoom(Math.max(1, Number((zoom / 1.25).toFixed(1))));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [zoom, sequenceCurrentTime, totalDur]);

  // Resizable Timeline Dock Height (240px .. 480px)
  useEffect(() => {
    if (!resizingDock) return;
    const onMove = (e: MouseEvent) => {
      const deltaY = resizingDock.startY - e.clientY;
      setDockHeight(Math.min(480, Math.max(240, resizingDock.origH + deltaY)));
    };
    const onUp = () => setResizingDock(null);
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
  }, [resizingDock]);

  // Premiere/DaVinci Page Auto-Scroll: keep playhead visible during playback when zoomed in
  useEffect(() => {
    if (!isPlaying || isScrubbing || zoom <= 1.05) return;
    const c = trackContainerRef.current;
    if (!c || totalDur <= 0) return;
    const playheadPx = (sequenceCurrentTime / totalDur) * c.scrollWidth;
    const viewLeft = c.scrollLeft;
    const viewRight = viewLeft + c.clientWidth;
    if (playheadPx > viewRight - c.clientWidth * 0.12 || playheadPx < viewLeft) {
      c.scrollLeft = Math.max(0, playheadPx - c.clientWidth * 0.18);
    }
  }, [sequenceCurrentTime, isPlaying, isScrubbing, zoom, totalDur]);

  const handleReorderSegments = (sourceId: string, targetId: string) => {
    if (readOnly || sourceId === targetId) return;
    const srcIdx = segments.findIndex((s) => s.id === sourceId);
    const tgtIdx = segments.findIndex((s) => s.id === targetId);
    if (srcIdx === -1 || tgtIdx === -1) return;
    const next = [...segments];
    const [moved] = next.splice(srcIdx, 1);
    next.splice(tgtIdx, 0, { ...moved, track: "V1" });
    onChange(next);
  };

  // Drag V2 lifted clip horizontally anywhere over V1 (with optional Magnetic Snap!)
  useEffect(() => {
    if (!draggingV2Seg) return;
    const onMove = (e: MouseEvent) => {
      const el = innerTrackRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0) return;
      const deltaSec = ((e.clientX - draggingV2Seg.startX) / rect.width) * totalDur;
      let nextStart = Math.max(
        0,
        Math.min(Math.max(0, mainDur - 0.5), draggingV2Seg.origStart + deltaSec),
      );

      // Magnetic snap to playhead or V1 clip edges when Mıknatıs is ON
      if (magnetOn) {
        const snapTargets = [currentTime];
        for (const s of segments) {
          if (s.id !== draggingV2Seg.segId) {
            snapTargets.push(s.startSec, s.endSec);
          }
        }
        const snapThreshold = Math.max(0.4, totalDur * 0.008);
        for (const t of snapTargets) {
          if (Math.abs(nextStart - t) <= snapThreshold) {
            nextStart = t;
            break;
          }
        }
      }

      nextStart = Number(nextStart.toFixed(2));
      onChange(
        segments.map((s) =>
          s.id === draggingV2Seg.segId
            ? { ...s, track: "V2", v2StartSec: nextStart }
            : s,
        ),
      );
    };
    const onUp = () => setDraggingV2Seg(null);
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
  }, [draggingV2Seg, totalDur, mainDur, magnetOn, currentTime, segments, onChange]);

  // Drag V1 cut boundary (Rolling Edge Trim: adjust adjacent KEEP/CUT/SPEED split smoothly on waveform)
  useEffect(() => {
    if (!trimmingEdge) return;
    const onMove = (e: MouseEvent) => {
      const rect = innerTrackRef.current?.getBoundingClientRect();
      if (!rect || rect.width <= 0) return;
      const deltaSec = ((e.clientX - trimmingEdge.startX) / rect.width) * totalDur;
      const nextBoundary = Number(
        Math.min(
          trimmingEdge.maxBoundary,
          Math.max(trimmingEdge.minBoundary, trimmingEdge.origBoundary + deltaSec),
        ).toFixed(2),
      );
      onChange(
        segments.map((s) => {
          if (s.id === trimmingEdge.leftId) {
            return { ...s, endSec: nextBoundary, source: "MANUAL" as const };
          }
          if (s.id === trimmingEdge.rightId) {
            return { ...s, startSec: nextBoundary, source: "MANUAL" as const };
          }
          return s;
        }),
      );
      onSeek(nextBoundary);
    };
    const onUp = () => setTrimmingEdge(null);
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
  }, [trimmingEdge, totalDur, segments, onChange, onSeek]);

  const handleMoveSegTrack = (sourceId: string, track: "V1" | "V2") => {
    if (readOnly) return;
    onChange(
      segments.map((s) =>
        s.id === sourceId
          ? {
              ...s,
              track,
              v2StartSec:
                track === "V2" ? (s.v2StartSec ?? s.startSec) : undefined,
            }
          : s,
      ),
    );
  };

  const handleToggleGapOnSelected = () => {
    if (readOnly || !selectedId) return;
    onChange(
      segments.map((s) =>
        s.id === selectedId
          ? {
              ...s,
              gapAfterSec: s.gapAfterSec && s.gapAfterSec >= 0.5 ? 0 : 1.5,
            }
          : s,
      ),
    );
  };

  // Drag right edge of Intro / Outro clip on V2 to trim its duration
  useEffect(() => {
    if (!resizingSlot) return;
    let latest = resizingSlot.origDur;
    const onMove = (e: MouseEvent) => {
      const el = innerTrackRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0) return;
      const deltaSec = ((e.clientX - resizingSlot.startX) / rect.width) * totalDur;
      latest = Number(
        Math.min(
          resizingSlot.maxDur,
          Math.max(1.0, resizingSlot.origDur + deltaSec),
        ).toFixed(1),
      );
      onTrimMediaSlot?.(resizingSlot.slot, latest, false);
    };
    const onUp = () => {
      onTrimMediaSlot?.(resizingSlot.slot, latest, true);
      setResizingSlot(null);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
  }, [resizingSlot, totalDur, onTrimMediaSlot]);

  // Drag right edge of V2 callout clip to resize calloutDuration smoothly
  useEffect(() => {
    if (!resizingCallout) return;
    const onMove = (e: MouseEvent) => {
      const el = innerTrackRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      if (rect.width <= 0) return;
      const deltaSec = ((e.clientX - resizingCallout.startX) / rect.width) * totalDur;
      const nextDur = Number(
        Math.min(
          resizingCallout.maxDur,
          Math.max(1.0, resizingCallout.origDur + deltaSec),
        ).toFixed(1),
      );
      onChange(
        segments.map((s) =>
          s.id === resizingCallout.segId ? { ...s, calloutDuration: nextDur } : s,
        ),
      );
    };
    const onUp = () => setResizingCallout(null);
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
  }, [resizingCallout, totalDur, segments, onChange]);

  // Draw crisp mirrored audio waveform on A1 canvas + subtle integrated overlay on V1 canvas
  useEffect(() => {
    if (waveformPeaks.length === 0) return;

    const drawTo = (canvas: HTMLCanvasElement | null, subtle: boolean) => {
      if (!canvas) return;
      const width = Math.min(12000, Math.max(1400, Math.round(1100 * zoom)));
      const height = subtle ? 60 : 96;
      canvas.width = width;
      canvas.height = height;

      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      ctx.clearRect(0, 0, width, height);
      const midY = height / 2;
      const count = waveformPeaks.length;
      const barW = Math.max(1, width / count);

      for (let i = 0; i < count; i++) {
        const t = (i / count) * mainDur;
        const seg = segments.find((s) => t >= s.startSec && t < s.endSec);
        const amp = waveformPeaks[i];
        const barH = Math.max(2, amp * (height - 6));

        if (subtle) {
          ctx.fillStyle =
            seg?.action === "CUT"
              ? "rgba(255, 255, 255, 0.16)"
              : "rgba(255, 255, 255, 0.28)";
        } else if (seg?.action === "CUT") {
          ctx.fillStyle = "rgba(251, 113, 133, 0.48)";
        } else if (seg?.action === "SPEED") {
          ctx.fillStyle = "rgba(34, 211, 238, 0.88)";
        } else {
          ctx.fillStyle = "rgba(52, 211, 153, 0.9)";
        }

        const x = (i / count) * width;
        if (subtle) {
          ctx.fillRect(x, height - barH * 0.72, Math.max(1, barW - 0.4), barH * 0.72);
        } else {
          ctx.fillRect(x, midY - barH / 2, Math.max(1, barW - 0.4), barH);
        }
      }
    };

    drawTo(waveformCanvasRef.current, false);
    drawTo(v1WaveformCanvasRef.current, true);
  }, [waveformPeaks, segments, mainDur, totalDur, zoom]);

  const ticks = useMemo(() => {
    const targetTicks = Math.max(8, Math.round(12 * zoom));
    const rawStep = totalDur / targetTicks;
    const niceSteps = [0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300];
    const step = niceSteps.find((s) => s >= rawStep) || 60;
    const list: number[] = [];
    for (let t = 0; t <= totalDur; t += step) {
      list.push(t);
    }
    return list;
  }, [totalDur, zoom]);

  const playheadPct = Math.min(
    100,
    Math.max(0, (sequenceCurrentTime / totalDur) * 100),
  );

  const hasValidRange =
    inSec !== null && outSec !== null && Math.abs(outSec - inSec) >= 0.15;
  const rangeStart = hasValidRange ? Math.min(inSec!, outSec!) : 0;
  const rangeEnd = hasValidRange ? Math.max(inSec!, outSec!) : 0;

  const getSecFromClientX = (clientX: number): number => {
    const el = innerTrackRef.current;
    if (!el) return 0;
    const rect = el.getBoundingClientRect();
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    const seqSec = ratio * totalDur;
    return Math.max(0, Math.min(mainDur, Number((seqSec - preMainDur).toFixed(2))));
  };

  const seekFromClientX = (clientX: number) => {
    const el = innerTrackRef.current;
    if (!el) return;
    const rect = el.getBoundingClientRect();
    if (rect.width <= 0) return;
    const ratio = Math.min(1, Math.max(0, (clientX - rect.left) / rect.width));
    const seqSec = ratio * totalDur;
    if (useIntro && seqSec < introDur) {
      onPreviewMediaSlot?.("intro", Number(Math.max(0, seqSec).toFixed(2)));
      return;
    }
    if (seqSec < preMainDur) {
      let acc = introDur;
      for (const c of beforeClips) {
        const d = Math.max(1, c.trimSec || c.durationSec);
        if (seqSec < acc + d) {
          onSelectChainedClip?.(c.id, Number(Math.max(0, seqSec - acc).toFixed(2)));
          return;
        }
        acc += d;
      }
    }
    if (seqSec >= postMainStart && seqSec < postMainStart + afterTotalDur) {
      let acc = postMainStart;
      for (const c of afterClips) {
        const d = Math.max(1, c.trimSec || c.durationSec);
        if (seqSec < acc + d) {
          onSelectChainedClip?.(c.id, Number(Math.max(0, seqSec - acc).toFixed(2)));
          return;
        }
        acc += d;
      }
    }
    if (useOutro && seqSec >= postMainStart + afterTotalDur) {
      onPreviewMediaSlot?.(
        "outro",
        Number(Math.max(0, seqSec - (postMainStart + afterTotalDur)).toFixed(2)),
      );
      return;
    }
    onSeek(Math.max(0, Math.min(mainDur, Number((seqSec - preMainDur).toFixed(2)))));
  };

  // Live Ruler & Playhead Scrubbing (Premiere/DaVinci style click-and-drag)
  useEffect(() => {
    if (!isScrubbing) return;
    const onMove = (e: MouseEvent) => {
      seekFromClientX(e.clientX);
    };
    const onUp = () => setIsScrubbing(false);
    window.addEventListener("mousemove", onMove);
    window.addEventListener("mouseup", onUp);
    return () => {
      window.removeEventListener("mousemove", onMove);
      window.removeEventListener("mouseup", onUp);
    };
  }, [isScrubbing, totalDur, mainDur, preMainDur, postMainStart, afterTotalDur, introDur, useIntro, useOutro]);

  const handleRulerMouseDown = (e: React.MouseEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    seekFromClientX(e.clientX);
    setIsScrubbing(true);
  };

  const handleTrackClick = (seg: TimelineSegment, e: React.MouseEvent) => {
    const clickSec = getSecFromClientX(e.clientX);
    if (activeTool === "razor" && !readOnly) {
      const { next, rightId } = splitSegmentAt(segments, clickSec);
      onChange(next);
      if (rightId) onSelectSegment(rightId);
      onSeek(clickSec);
      return;
    }
    onSelectSegment(seg.id);
    // Seek to exact clicked second instead of jumping back to seg.startSec!
    const clampedInSeg = Math.min(seg.endSec - 0.01, Math.max(seg.startSec, clickSec));
    onSeek(Number(clampedInSeg.toFixed(2)));
  };

  const handleTrackDoubleClick = (seg: TimelineSegment, e: React.MouseEvent) => {
    if (readOnly) return;
    e.stopPropagation();
    const nextAction = seg.action === "CUT" ? "KEEP" : "CUT";
    onChange(
      segments.map((s) =>
        s.id === seg.id
          ? {
              ...s,
              action: nextAction,
              speed: nextAction === "CUT" ? 0 : 1,
              source: "MANUAL" as const,
            }
          : s,
      ),
    );
  };

  const handleSplitAtPlayhead = () => {
    if (readOnly) return;
    const { next, rightId } = splitSegmentAt(segments, currentTime);
    onChange(next);
    if (rightId) onSelectSegment(rightId);
  };

  const handleWheelZoom = (e: React.WheelEvent<HTMLDivElement>) => {
    if (e.ctrlKey || e.metaKey || e.altKey) {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.2 : 1 / 1.2;
      applyPlayheadCenteredZoom(zoom * factor);
    }
  };

  const hasAnyV3Callout = useMemo(
    () => segments.some((s) => s.callout && s.callout !== "none" && s.action !== "CUT"),
    [segments],
  );

  const applyManual = (action: "CUT" | "SPEED") => {
    if (!hasValidRange || readOnly) return;
    onChange(
      insertManualRange(
        segments,
        rangeStart,
        rangeEnd,
        action,
        action === "SPEED" ? defaultSpeed : 0,
      ),
    );
    onClearRange();
  };

  return (
    <div
      style={{ height: `${dockHeight}px` }}
      className="shrink-0 bg-[#0d1117] border-t border-slate-800 flex flex-col select-none relative"
    >
      {/* Top Drag-Resize Splitter Handle */}
      <div
        onMouseDown={(e) => {
          e.preventDefault();
          setResizingDock({ startY: e.clientY, origH: dockHeight });
        }}
        title="Timeline yüksekliğini büyütmek / küçültmek için yukarı-aşağı sürükle (240px – 480px)"
        className="h-1.5 w-full cursor-ns-resize bg-slate-900 hover:bg-cyan-500/60 transition-colors flex items-center justify-center shrink-0"
      >
        <span className="w-10 h-0.5 rounded-full bg-slate-600" />
      </div>
      {/* Timeline Toolbar */}
      <div className="h-10 px-3 border-b border-slate-800/90 bg-[#131922] flex items-center justify-between gap-2 shrink-0 overflow-x-auto">
        <div className="flex items-center gap-1.5 shrink-0">
          {/* Select & Razor Tools */}
          <div className="flex items-center bg-slate-900 p-0.5 rounded-lg border border-slate-800">
            <button
              type="button"
              onClick={() => onChangeTool("select")}
              className={`h-7 px-2.5 rounded-md text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors ${
                activeTool === "select"
                  ? "bg-indigo-600 text-white"
                  : "text-slate-400 hover:text-white"
              }`}
              title="Seçim Aracı (V)"
            >
              <MousePointer2 className="w-3.5 h-3.5" />
              Seç [V]
            </button>
            <button
              type="button"
              disabled={readOnly}
              onClick={() => onChangeTool("razor")}
              className={`h-7 px-2.5 rounded-md text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors disabled:opacity-40 ${
                activeTool === "razor"
                  ? "bg-amber-500 text-slate-950"
                  : "text-slate-400 hover:text-white"
              }`}
              title="Bıçak Aracı — Tıkladığın yerden klibi ikiye böler (C)"
            >
              <Scissors className="w-3.5 h-3.5" />
              Bıçak [C]
            </button>
          </div>

          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={readOnly}
            onClick={handleSplitAtPlayhead}
            className="h-7 px-2.5 text-[11px] font-semibold text-amber-300 hover:bg-amber-500/15 hover:text-amber-200 gap-1"
            title="Oynatma imlecinin bulunduğu yerden böl (S)"
          >
            <SplitSquareHorizontal className="w-3.5 h-3.5" />
            İmleçten Böl [S]
          </Button>

          {/* Magnetic Snap Toggle [N] + Gap button when Magnet is OFF */}
          <button
            type="button"
            onClick={() => setMagnetOn((v) => !v)}
            className={`h-7 px-2.5 rounded-md text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors border ${
              magnetOn
                ? "bg-cyan-500/20 border-cyan-500/50 text-cyan-300"
                : "bg-slate-900 border-slate-700 text-slate-400 hover:text-white"
            }`}
            title="Mıknatıs (Snap): Açıkken klipler uç uca hizalanır, kapalıyken araya boşluk bırakabilirsin [N]"
          >
            <Magnet className="w-3.5 h-3.5" />
            Mıknatıs [N]
          </button>

          {!magnetOn && !readOnly && selectedId && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={handleToggleGapOnSelected}
              className="h-7 px-2 text-[11px] font-bold text-amber-300 bg-amber-500/15 hover:bg-amber-500/25 gap-1"
              title="Seçili bloğun sonrasına 1.5 sn siyah boşluk ekle / kaldır"
            >
              <Space className="w-3.5 h-3.5" />
              +Boşluk
            </Button>
          )}

          {!readOnly && (onUndo || onRedo) && (
            <div className="flex items-center gap-0.5 ml-0.5">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                disabled={!canUndo}
                onClick={onUndo}
                className="h-7 w-7 text-slate-300 hover:bg-slate-800 disabled:opacity-30"
                title="Geri Al (Cmd/Ctrl + Z)"
              >
                <Undo2 className="w-3.5 h-3.5" />
              </Button>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                disabled={!canRedo}
                onClick={onRedo}
                className="h-7 w-7 text-slate-300 hover:bg-slate-800 disabled:opacity-30"
                title="İleri Al (Cmd/Ctrl + Shift + Z)"
              >
                <Redo2 className="w-3.5 h-3.5" />
              </Button>
            </div>
          )}

          <div className="h-4 w-px bg-slate-700 mx-0.5" />

          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={readOnly}
            onClick={() => onSetIn(Number(currentTime.toFixed(2)))}
            className="h-7 px-2 text-[11px] font-semibold text-slate-200 hover:bg-slate-800 gap-1"
            title="Başlangıç noktası işaretle (I)"
          >
            <Flag className="w-3.5 h-3.5 text-amber-400" />
            Giriş [I]{inSec !== null ? ` (${fmtTimecode(inSec)})` : ""}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="sm"
            disabled={readOnly}
            onClick={() => onSetOut(Number(currentTime.toFixed(2)))}
            className="h-7 px-2 text-[11px] font-semibold text-slate-200 hover:bg-slate-800 gap-1"
            title="Bitiş noktası işaretle (O)"
          >
            <Flag className="w-3.5 h-3.5 text-amber-400" />
            Çıkış [O]{outSec !== null ? ` (${fmtTimecode(outSec)})` : ""}
          </Button>

          {hasValidRange && !readOnly && (
            <>
              <Button
                type="button"
                size="sm"
                onClick={() => applyManual("CUT")}
                className="h-7 px-2.5 text-[11px] font-bold bg-rose-600 hover:bg-rose-500 text-white gap-1"
              >
                <Scissors className="w-3.5 h-3.5" />
                Kes
              </Button>
              <Button
                type="button"
                size="sm"
                onClick={() => applyManual("SPEED")}
                className="h-7 px-2.5 text-[11px] font-bold bg-cyan-600 hover:bg-cyan-500 text-white gap-1"
              >
                <Gauge className="w-3.5 h-3.5" />
                {defaultSpeed}x
              </Button>
            </>
          )}
        </div>

        {/* Right: Fit + Zoom Controls + Reset */}
        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            onClick={() => applyPlayheadCenteredZoom(1)}
            className={`h-7 px-2 rounded-md text-[10px] font-bold border cursor-pointer transition-colors ${
              zoom <= 1.05
                ? "bg-cyan-500/15 border-cyan-500/40 text-cyan-300"
                : "bg-slate-900 border-slate-800 text-slate-300 hover:text-white"
            }`}
            title="Tüm videoyu tek ekrana sığdır (\)"
          >
            Sığdır [\]
          </button>
          <div className="flex items-center gap-1.5 bg-slate-900 px-2 py-1 rounded-lg border border-slate-800">
            <button
              type="button"
              onClick={() => applyPlayheadCenteredZoom(zoom / 1.3)}
              className="p-0.5 text-slate-300 hover:text-white cursor-pointer"
              title="Uzaklaştır (-)"
            >
              <ZoomOut className="w-3.5 h-3.5" />
            </button>
            <input
              type="range"
              min={1}
              max={40}
              step={0.5}
              value={zoom}
              onChange={(e) => applyPlayheadCenteredZoom(Number(e.target.value))}
              className="w-24 accent-cyan-400 cursor-pointer h-1.5"
              title="İmleç Merkezli Yakınlaştırma (Cmd/Ctrl + Tekerlek veya + / -)"
            />
            <button
              type="button"
              onClick={() => applyPlayheadCenteredZoom(zoom * 1.3)}
              className="p-0.5 text-slate-300 hover:text-white cursor-pointer"
              title="Yakınlaştır (+)"
            >
              <ZoomIn className="w-3.5 h-3.5" />
            </button>
            <span className="text-[10px] font-mono font-bold text-cyan-400 w-9 text-right">
              {zoom.toFixed(1)}x
            </span>
          </div>

          {!readOnly && markers.length > 0 && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onClearMarkers}
              className="h-7 px-2 text-[11px] text-cyan-300 hover:text-rose-300 hover:bg-rose-500/15 gap-1"
              title="Tüm işaretçileri temizle (Tekil silme: pime sağ tık veya üzerinde M tuşu)"
            >
              📌 Temizle ({markers.length})
            </Button>
          )}

          {!readOnly && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={onReanalyze}
              className="h-7 px-2 text-[11px] text-slate-400 hover:text-white hover:bg-slate-800 gap-1"
              title="Otomatik analizi sıfırla"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              Sıfırla
            </Button>
          )}
        </div>
      </div>

      {/* Main Track Area */}
      <div className="flex-1 flex overflow-hidden">
        {/* Left Track Headers */}
        <div className="w-24 shrink-0 bg-[#11161f] border-r border-slate-800 flex flex-col">
          <div className="h-7 border-b border-slate-800 flex items-center justify-center text-[10px] font-mono text-cyan-400 font-bold">
            {fmtTimecode(sequenceCurrentTime)}
          </div>
          {hasAnyV3Callout && (
            <div
              className="h-[30px] border-b border-slate-800/80 px-2.5 flex items-center gap-1.5 text-[10px] font-bold text-amber-300"
              title="Üst Katman: Ekrana Kayan Bantlar (Abone Ol, ÖSYM Tuzağı)"
            >
              <Video className="w-3 h-3 text-amber-400" />
              V3
              <span className="text-[8px] text-slate-500 font-normal">Bant</span>
            </div>
          )}
          <div
            className="h-[36px] border-b border-slate-800/80 px-2.5 flex items-center gap-1.5 text-[10px] font-bold text-violet-300"
            title="Intro & Outro Katmanı (Sağ ucundan sürükleyip kısaltabilirsin)"
          >
            <Video className="w-3 h-3 text-violet-400" />
            V2
            <span className="text-[8px] text-slate-500 font-normal">In/Out</span>
          </div>
          <div className="h-[58px] border-b border-slate-800/80 px-2.5 flex items-center gap-1.5 text-[11px] font-bold text-slate-300">
            <Video className="w-3.5 h-3.5 text-indigo-400" />
            V1
          </div>
          <div className="flex-1 px-2.5 flex items-center gap-1.5 text-[11px] font-bold text-slate-300">
            <Volume2 className="w-3.5 h-3.5 text-emerald-400" />
            A1
          </div>
        </div>

        {/* Horizontally Scrollable Zoomed Timeline */}
        <div
          ref={trackContainerRef}
          onWheel={handleWheelZoom}
          className="flex-1 overflow-x-auto overflow-y-hidden relative bg-[#0b0f14]"
        >
          <div
            ref={innerTrackRef}
            onMouseMove={(e) => {
              if (activeTool === "razor") {
                setHoverSec(getSecFromClientX(e.clientX));
              } else if (hoverSec !== null) {
                setHoverSec(null);
              }
            }}
            onMouseLeave={() => setHoverSec(null)}
            className={`h-full relative flex flex-col ${
              activeTool === "razor" ? "cursor-crosshair" : ""
            }`}
            style={{ width: `${Math.max(100, zoom * 100)}%` }}
          >
            {/* Time Ruler (Click OR Drag to scrub live) */}
            <div
              onMouseDown={handleRulerMouseDown}
              title="Tıkla veya basılı tutup sürükleyerek anlık gezin (Scrubbing)"
              className="h-7 border-b border-slate-800 bg-[#10151d] relative cursor-ew-resize shrink-0"
            >
              {ticks.map((t) => {
                const leftPct = (t / totalDur) * 100;
                return (
                  <div
                    key={t}
                    className="absolute top-0 bottom-0 border-l border-slate-700/80 pl-1 flex items-center pointer-events-none"
                    style={{ left: `${leftPct}%` }}
                  >
                    <span className="text-[9px] font-mono text-slate-500">
                      {fmtTimecode(t).slice(0, 5)}
                    </span>
                  </div>
                );
              })}

              {/* User Bookmark Markers (Premiere/DaVinci M Key — Paket 4) */}
              {markers.map((m) => {
                const leftPct = ((preMainDur + m.timeSec) / totalDur) * 100;
                const colorClass =
                  m.color === "emerald"
                    ? "bg-emerald-400"
                    : m.color === "amber"
                      ? "bg-amber-400"
                      : m.color === "rose"
                        ? "bg-rose-400"
                        : "bg-cyan-400";
                return (
                  <button
                    key={m.id}
                    type="button"
                    onMouseDown={(e) => {
                      e.stopPropagation();
                      if (e.button === 2) {
                        e.preventDefault();
                        onDeleteMarker?.(m.id);
                      } else if (e.button === 0) {
                        onSeek(m.timeSec);
                      }
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      onDeleteMarker?.(m.id);
                    }}
                    title={`📌 ${m.label} (${fmtTimecode(m.timeSec)}) — Sol tık: git • Sağ tık veya üzerinde [M]: sil`}
                    className={`absolute top-0 -translate-x-1/2 w-3 h-3.5 rounded-b-sm ${colorClass} hover:bg-rose-400 hover:scale-125 transition-all shadow z-30 cursor-pointer`}
                    style={{ left: `${leftPct}%` }}
                  />
                );
              })}

              {/* Yellow Filler / Watch-Word Warning Pins (Madde 3) */}
              {fillerWarnings.map((w) => {
                const leftPct = ((preMainDur + w.startSec) / totalDur) * 100;
                const widthPct = Math.max(
                  0.3,
                  ((w.endSec - w.startSec) / totalDur) * 100,
                );
                return (
                  <button
                    key={w.id}
                    type="button"
                    onMouseDown={(e) => {
                      e.stopPropagation();
                      onSeek(Math.max(0, w.startSec - 0.15));
                    }}
                    title={`⚠️ Uyarı: "${w.word}" (${fmtTimecode(w.startSec)}) — tıklayıp git`}
                    className="absolute bottom-0 h-2.5 rounded-t bg-amber-400/90 hover:bg-amber-300 border-x border-amber-200/70 z-20 cursor-pointer"
                    style={{
                      left: `${leftPct}%`,
                      width: `${widthPct}%`,
                      minWidth: "6px",
                    }}
                  />
                );
              })}
            </div>

            {/* V3 Overlay Track: Callout Banners (Auto-collapsed when empty to give more room to Waveform!) */}
            {hasAnyV3Callout && (
            <div className="h-[30px] border-b border-slate-800/70 relative bg-[#0c1118]/90 flex items-center">
              {segments
                .filter((s) => s.callout && s.callout !== "none" && s.action !== "CUT")
                .map((seg) => {
                  const leftPct = ((preMainDur + seg.startSec) / totalDur) * 100;
                  const maxSegDur = Math.max(1.0, seg.endSec - seg.startSec);
                  const cDur = Math.min(
                    maxSegDur,
                    Math.max(1.0, seg.calloutDuration ?? 4.5),
                  );
                  const wPct = Math.max(1.4, (cDur / totalDur) * 100);
                  const colorCls =
                    seg.callout === "subscribe"
                      ? "bg-rose-600/90 border-rose-300/50"
                      : seg.callout === "trap"
                        ? "bg-amber-600/90 border-amber-300/50"
                        : seg.callout === "plus1net"
                          ? "bg-blue-600/90 border-blue-300/50"
                          : "bg-emerald-600/90 border-emerald-300/50";
                  return (
                    <div
                      key={`v3_${seg.id}`}
                      style={{ left: `${leftPct}%`, width: `${wPct}%` }}
                      className={`group absolute top-1 bottom-1 rounded border text-[9px] font-bold text-white flex items-center justify-between overflow-hidden z-10 ${colorCls}`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          onSelectSegment(seg.id);
                          onSeek(seg.startSec);
                          onOpenEffects?.(seg.id);
                        }}
                        title={`Bant: ${seg.calloutText || seg.callout} (${cDur.toFixed(1)}s) — Düzenlemek için tıkla, sağ ucundan sürükleyip süresini ayarla`}
                        className="flex-1 min-w-0 h-full px-1.5 text-left truncate cursor-pointer hover:brightness-110"
                      >
                        {seg.calloutText || seg.callout} • {cDur.toFixed(1)}s
                      </button>

                      {/* Right-edge trim handle */}
                      {!readOnly && (
                        <div
                          onMouseDown={(e) => {
                            e.stopPropagation();
                            e.preventDefault();
                            setResizingCallout({
                              segId: seg.id,
                              startX: e.clientX,
                              origDur: cDur,
                              maxDur: maxSegDur,
                            });
                          }}
                          title="Sağ ucundan sürükleyerek bant süresini uzat / kısalt"
                          className="w-2.5 h-full shrink-0 bg-white/30 hover:bg-white/80 cursor-ew-resize flex items-center justify-center transition-colors"
                        >
                          <span className="w-0.5 h-3 bg-slate-950/70 rounded-full" />
                        </div>
                      )}
                    </div>
                  );
                })}

              {!segments.some((s) => s.callout && s.callout !== "none") && (
                <span className="text-[9px] text-slate-600 pl-3 pointer-events-none">
                  V3 Bant Katmanı (Abone Ol / ÖSYM Tuzağı eklendiğinde burada görünür)
                </span>
              )}
            </div>
            )}

            {/* V2 Intro, Outro, Chained Clips & Lifted V1 Segments Layer */}
            <div
              onDragOver={(e) => {
                if (dragSegId) {
                  e.preventDefault();
                  setDragOverV2(true);
                }
              }}
              onDragLeave={() => setDragOverV2(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOverV2(false);
                if (dragSegId) {
                  handleMoveSegTrack(dragSegId, "V2");
                  setDragSegId(null);
                  setDragOverSegId(null);
                }
              }}
              className={`h-[36px] border-b border-slate-800/70 relative flex items-center transition-colors ${
                dragOverV2 ? "bg-sky-500/20 ring-1 ring-inset ring-sky-400" : "bg-[#0e121c]"
              }`}
            >
              {/* Lifted V1 -> V2 Segments (Freely draggable horizontally over V1!) */}
              {segments
                .filter((seg) => seg.track === "V2")
                .map((seg) => {
                  const segDur = seg.endSec - seg.startSec;
                  const posSec = seg.v2StartSec ?? seg.startSec;
                  const lPct = ((preMainDur + posSec) / totalDur) * 100;
                  const wPct = Math.max(1.5, (segDur / totalDur) * 100);
                  const isSel = seg.id === selectedId && activeMediaPart === "raw";
                  return (
                    <div
                      key={`v2_seg_${seg.id}`}
                      onMouseDown={(e) => {
                        if (readOnly) return;
                        e.stopPropagation();
                        onSelectSegment(seg.id);
                        setDraggingV2Seg({
                          segId: seg.id,
                          startX: e.clientX,
                          origStart: posSec,
                          dur: segDur,
                        });
                      }}
                      style={{ left: `${lPct}%`, width: `${wPct}%` }}
                      title={`V2 Üst Katman (${fmtTimecode(posSec).slice(0, 5)} • ${segDur.toFixed(1)}s) — Sağa/sola sürükleyerek istediğin yerin üstüne koy!`}
                      className={`absolute top-1 bottom-1 pl-2 pr-1 rounded-md border border-sky-300/80 bg-sky-600/90 hover:bg-sky-500 text-[9px] font-bold text-white flex items-center justify-between gap-1 cursor-ew-resize shadow-md z-20 ${
                        isSel ? "ring-2 ring-inset ring-white" : ""
                      }`}
                    >
                      <span className="truncate pointer-events-none">
                        ↔ V2 • {segDur.toFixed(1)}s ({fmtTimecode(posSec).slice(0, 5)})
                      </span>
                      {!readOnly && (
                        <button
                          type="button"
                          onMouseDown={(e) => e.stopPropagation()}
                          onClick={(e) => {
                            e.stopPropagation();
                            handleMoveSegTrack(seg.id, "V1");
                          }}
                          title="V1 ana katmana geri indir"
                          className="px-1 py-0.5 rounded bg-slate-950/60 hover:bg-slate-950 text-[8px] font-black text-sky-200 cursor-pointer shrink-0"
                        >
                          ↓V1
                        </button>
                      )}
                    </div>
                  );
                })}
              {useIntro && (
                <div
                  style={{ left: "0%", width: `${Math.max(1.5, introWidthPct)}%` }}
                  className={`absolute top-1 bottom-1 rounded-md border border-violet-300/60 bg-violet-600/85 text-white text-[10px] font-black flex items-center justify-between overflow-hidden z-10 ${
                    activeMediaPart === "intro" ? "ring-2 ring-inset ring-white" : ""
                  }`}
                >
                  <button
                    type="button"
                    onClick={(e) => {
                      const rect = e.currentTarget.getBoundingClientRect();
                      const r = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
                      onPreviewMediaSlot?.("intro", Number((r * introDur).toFixed(2)));
                    }}
                    title={`Giriş Videosu (Intro • ${introDur.toFixed(1)}s / ${introMaxDur.toFixed(1)}s) — İstediğin noktaya tıkla, sağ ucundan kısalt`}
                    className="flex-1 min-w-0 h-full px-2 text-left truncate cursor-pointer hover:bg-violet-500/40"
                  >
                    🎬 INTRO • {introDur.toFixed(1)}s
                  </button>
                  <div
                    onMouseDown={(e) => {
                      e.stopPropagation();
                      e.preventDefault();
                      setResizingSlot({
                        slot: "intro",
                        startX: e.clientX,
                        origDur: introDur,
                        maxDur: introMaxDur,
                        latestDur: introDur,
                      });
                    }}
                    title="Sağ ucundan sürükleyerek Intro süresini kısalt / uzat"
                    className="w-3 h-full shrink-0 bg-white/30 hover:bg-white/85 cursor-ew-resize flex items-center justify-center transition-colors"
                  >
                    <span className="w-0.5 h-3.5 bg-slate-950/75 rounded-full" />
                  </div>
                </div>
              )}

              {/* Chained BEFORE clips on V2 */}
              {(() => {
                let acc = introDur;
                return beforeClips.map((clip) => {
                  const d = Math.max(1, clip.trimSec || clip.durationSec);
                  const lPct = (acc / totalDur) * 100;
                  const wPct = Math.max(1.5, (d / totalDur) * 100);
                  acc += d;
                  const isAct =
                    activeMediaPart === "chained" && activeChainedClipId === clip.id;
                  return (
                    <div
                      key={clip.id}
                      style={{ left: `${lPct}%`, width: `${wPct}%` }}
                      className={`absolute top-1 bottom-1 rounded-md border border-emerald-300/60 bg-emerald-600/85 text-white text-[10px] font-black flex items-center justify-between overflow-hidden z-10 ${
                        isAct ? "ring-2 ring-inset ring-white" : ""
                      }`}
                    >
                      <button
                        type="button"
                        onClick={(e) => {
                          const rect = e.currentTarget.getBoundingClientRect();
                          const r = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
                          onSelectChainedClip?.(clip.id, Number((r * d).toFixed(2)));
                        }}
                        title={`${clip.name} (${d.toFixed(1)}s) — Oynatmak için tıkla, sağ ucundan kısalt`}
                        className="flex-1 min-w-0 h-full px-2 text-left truncate cursor-pointer hover:bg-emerald-500/40"
                      >
                        🎞 {clip.name} • {d.toFixed(1)}s
                      </button>
                      <div
                        onMouseDown={(e) => {
                          e.stopPropagation();
                          e.preventDefault();
                          setResizingChained({
                            clipId: clip.id,
                            startX: e.clientX,
                            origDur: d,
                            maxDur: Math.max(1, clip.durationSec),
                          });
                        }}
                        className="w-3 h-full shrink-0 bg-white/30 hover:bg-white/85 cursor-ew-resize flex items-center justify-center"
                      >
                        <span className="w-0.5 h-3.5 bg-slate-950/75 rounded-full" />
                      </div>
                    </div>
                  );
                });
              })()}

              {/* Chained AFTER clips on V2 */}
              {(() => {
                let acc = postMainStart;
                return afterClips.map((clip) => {
                  const d = Math.max(1, clip.trimSec || clip.durationSec);
                  const lPct = (acc / totalDur) * 100;
                  const wPct = Math.max(1.5, (d / totalDur) * 100);
                  acc += d;
                  const isAct =
                    activeMediaPart === "chained" && activeChainedClipId === clip.id;
                  return (
                    <div
                      key={clip.id}
                      style={{ left: `${lPct}%`, width: `${wPct}%` }}
                      className={`absolute top-1 bottom-1 rounded-md border border-emerald-300/60 bg-emerald-600/85 text-white text-[10px] font-black flex items-center justify-between overflow-hidden z-10 ${
                        isAct ? "ring-2 ring-inset ring-white" : ""
                      }`}
                    >
                      <button
                        type="button"
                        onClick={(e) => {
                          const rect = e.currentTarget.getBoundingClientRect();
                          const r = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
                          onSelectChainedClip?.(clip.id, Number((r * d).toFixed(2)));
                        }}
                        title={`${clip.name} (${d.toFixed(1)}s) — Oynatmak için tıkla, sağ ucundan kısalt`}
                        className="flex-1 min-w-0 h-full px-2 text-left truncate cursor-pointer hover:bg-emerald-500/40"
                      >
                        🎞 {clip.name} • {d.toFixed(1)}s
                      </button>
                      <div
                        onMouseDown={(e) => {
                          e.stopPropagation();
                          e.preventDefault();
                          setResizingChained({
                            clipId: clip.id,
                            startX: e.clientX,
                            origDur: d,
                            maxDur: Math.max(1, clip.durationSec),
                          });
                        }}
                        className="w-3 h-full shrink-0 bg-white/30 hover:bg-white/85 cursor-ew-resize flex items-center justify-center"
                      >
                        <span className="w-0.5 h-3.5 bg-slate-950/75 rounded-full" />
                      </div>
                    </div>
                  );
                });
              })()}

              {useOutro && (
                <div
                  style={{
                    left: `${((postMainStart + afterTotalDur) / totalDur) * 100}%`,
                    width: `${Math.max(1.5, outroWidthPct)}%`,
                  }}
                  className={`absolute top-1 bottom-1 rounded-md border border-violet-300/60 bg-violet-600/85 text-white text-[10px] font-black flex items-center justify-between overflow-hidden z-10 ${
                    activeMediaPart === "outro" ? "ring-2 ring-inset ring-white" : ""
                  }`}
                >
                  <button
                    type="button"
                    onClick={(e) => {
                      const rect = e.currentTarget.getBoundingClientRect();
                      const r = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
                      onPreviewMediaSlot?.("outro", Number((r * outroDur).toFixed(2)));
                    }}
                    title={`Bitiş Videosu (Outro • ${outroDur.toFixed(1)}s / ${outroMaxDur.toFixed(1)}s) — İstediğin noktaya tıkla, sağ ucundan kısalt`}
                    className="flex-1 min-w-0 h-full px-2 text-left truncate cursor-pointer hover:bg-violet-500/40"
                  >
                    🎬 OUTRO • {outroDur.toFixed(1)}s
                  </button>
                  <div
                    onMouseDown={(e) => {
                      e.stopPropagation();
                      e.preventDefault();
                      setResizingSlot({
                        slot: "outro",
                        startX: e.clientX,
                        origDur: outroDur,
                        maxDur: outroMaxDur,
                        latestDur: outroDur,
                      });
                    }}
                    title="Sağ ucundan sürükleyerek Outro süresini kısalt / uzat"
                    className="w-3 h-full shrink-0 bg-white/30 hover:bg-white/85 cursor-ew-resize flex items-center justify-center transition-colors"
                  >
                    <span className="w-0.5 h-3.5 bg-slate-950/75 rounded-full" />
                  </div>
                </div>
              )}

              {!useIntro && !useOutro && chainedClips.length === 0 && (
                <span className="text-[9px] text-slate-600 pl-3 pointer-events-none">
                  V2 Katmanı (Çalışma Alanı&apos;ndan klip veya Intro/Outro eklendiğinde burada zincirlenir)
                </span>
              )}
            </div>

            {/* V1 Main Video Track (Aligned seamlessly between pre-main and post-main clips) */}
            <div className="h-[58px] border-b border-slate-800/70 relative flex items-center py-1.5">
              {preMainDur > 0 && (
                <div
                  style={{ width: `${mainLeftPct}%` }}
                  className="h-full border-r border-dashed border-emerald-500/40 bg-slate-950/50 shrink-0"
                />
              )}

              {segments.map((seg, segIdx) => {
                const widthPct = ((seg.endSec - seg.startSec) / totalDur) * 100;
                const gapWidthPct = ((seg.gapAfterSec || 0) / totalDur) * 100;
                const isSelected = seg.id === selectedId && activeMediaPart === "raw";
                const isLifted = seg.track === "V2";
                const segDur = seg.endSec - seg.startSec;
                const nextSeg = segIdx < segments.length - 1 ? segments[segIdx + 1] : null;
                const canRollingTrim =
                  !readOnly &&
                  activeTool === "select" &&
                  !isLifted &&
                  Boolean(nextSeg) &&
                  nextSeg?.track !== "V2" &&
                  gapWidthPct === 0 &&
                  Math.abs(seg.endSec - (nextSeg?.startSec ?? -999)) < 0.05;

                const styleClass = isLifted
                  ? "bg-slate-900/40 border-dashed border-sky-500/40 text-sky-400/70"
                  : seg.action === "CUT"
                    ? "bg-rose-500/75 hover:bg-rose-500 border-rose-400/50"
                    : seg.action === "SPEED"
                      ? "bg-cyan-500/75 hover:bg-cyan-500 border-cyan-300/50"
                      : "bg-indigo-500/45 hover:bg-indigo-500/65 border-indigo-400/40";

                return (
                  <React.Fragment key={seg.id}>
                    <button
                      type="button"
                      draggable={!readOnly && activeTool === "select"}
                      onDragStart={() => setDragSegId(seg.id)}
                      onDragOver={(e) => {
                        if (dragSegId && dragSegId !== seg.id) {
                          e.preventDefault();
                          setDragOverSegId(seg.id);
                        }
                      }}
                      onDragLeave={() => {
                        if (dragOverSegId === seg.id) setDragOverSegId(null);
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        if (dragSegId) {
                          if (dragSegId === seg.id && seg.track === "V2") {
                            handleMoveSegTrack(seg.id, "V1");
                          } else {
                            handleReorderSegments(dragSegId, seg.id);
                          }
                        }
                        setDragSegId(null);
                        setDragOverSegId(null);
                        setDragOverV2(false);
                      }}
                      onDragEnd={() => {
                        setDragSegId(null);
                        setDragOverSegId(null);
                        setDragOverV2(false);
                      }}
                      onClick={(e) => handleTrackClick(seg, e)}
                      onDoubleClick={(e) => handleTrackDoubleClick(seg, e)}
                      style={{
                        width: `${Math.max(0.15, widthPct)}%`,
                        backgroundImage:
                          !isLifted && seg.action === "CUT"
                            ? "repeating-linear-gradient(45deg, rgba(0,0,0,0.22) 0px, rgba(0,0,0,0.22) 6px, transparent 6px, transparent 12px)"
                            : undefined,
                      }}
                      title={`${fmtTimecode(seg.startSec)} → ${fmtTimecode(seg.endSec)} (${segDur.toFixed(1)}s) — Tıkla: o saniyeye git • Çift tıkla: KORU ↔ KES • Kenardan sürükle: İnce ayar`}
                      className={`h-full border-r border-slate-950/80 transition-colors overflow-hidden flex items-center justify-center relative ${
                        activeTool === "razor"
                          ? "cursor-crosshair"
                          : !readOnly
                            ? "cursor-grab active:cursor-grabbing"
                            : "cursor-pointer"
                      } ${styleClass} ${
                        isSelected ? "ring-2 ring-inset ring-white z-10" : ""
                      } ${
                        dragOverSegId === seg.id
                          ? "border-l-4 border-l-amber-400"
                          : ""
                      }`}
                    >
                      {/* CapCut-style Cut-Point Transition Pill on left seam of non-CUT clips */}
                      {segIdx > 0 && seg.action !== "CUT" && !isLifted && (
                        seg.transition && seg.transition !== "none" ? (
                          <span
                            role="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenEffects?.(seg.id);
                            }}
                            className="absolute left-0 top-0.5 px-1 py-0.5 rounded-r bg-fuchsia-500 hover:bg-fuchsia-400 text-[9px] font-black text-white shadow-[0_0_8px_rgba(232,121,249,0.9)] z-20 cursor-pointer"
                            title={`Geçiş: ${seg.transition} (${seg.transitionDuration || 0.6}s) — değiştirmek için tıkla`}
                          >
                            ⚡
                          </span>
                        ) : !readOnly && widthPct * zoom > 2.4 ? (
                          <span
                            role="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onOpenEffects?.(seg.id);
                            }}
                            className="absolute left-0 top-0.5 px-1 py-0.5 rounded-r bg-slate-950/75 hover:bg-fuchsia-500 text-[8px] font-bold text-slate-400 hover:text-white border-y border-r border-slate-700/70 opacity-65 hover:opacity-100 z-20 cursor-pointer transition-all"
                            title="Bu kesim noktasına hızlı geçiş efekti ekle (CapCut/Premiere)"
                          >
                            +⚡
                          </span>
                        ) : null
                      )}
                      {widthPct * zoom > 3.5 && (
                        <span className="text-[10px] font-bold text-white/95 truncate px-1 drop-shadow pointer-events-none">
                          {isLifted
                            ? "↑ V2"
                            : seg.action === "CUT"
                              ? "KES"
                              : seg.action === "SPEED"
                                ? `${seg.speed}x`
                                : `${seg.zoom && seg.zoom > 1 ? `🔍${seg.zoom}x ` : ""}${segDur.toFixed(1)}s`}
                        </span>
                      )}
                      {canRollingTrim && nextSeg && (
                        <span
                          role="separator"
                          onMouseDown={(e) => {
                            e.stopPropagation();
                            e.preventDefault();
                            setTrimmingEdge({
                              leftId: seg.id,
                              rightId: nextSeg.id,
                              startX: e.clientX,
                              origBoundary: seg.endSec,
                              minBoundary: Number((seg.startSec + 0.08).toFixed(2)),
                              maxBoundary: Number((nextSeg.endSec - 0.08).toFixed(2)),
                            });
                          }}
                          onClick={(e) => e.stopPropagation()}
                          title="Kesim sınırını sola/sağa sürükleyerek ince ayar yap (0.01 sn hassasiyet)"
                          className={`absolute right-0 top-0 bottom-0 w-2 cursor-ew-resize z-30 flex items-center justify-center transition-colors ${
                            trimmingEdge?.leftId === seg.id
                              ? "bg-amber-400/90"
                              : "bg-transparent hover:bg-amber-400/75"
                          }`}
                        >
                          <span className="w-0.5 h-4 bg-white/80 rounded-full opacity-0 hover:opacity-100" />
                        </span>
                      )}
                    </button>

                    {gapWidthPct > 0 && (
                      <button
                        type="button"
                        onClick={() => {
                          if (readOnly) return;
                          onChange(
                            segments.map((s) =>
                              s.id === seg.id ? { ...s, gapAfterSec: 0 } : s,
                            ),
                          );
                        }}
                        style={{ width: `${Math.max(0.8, gapWidthPct)}%` }}
                        title={`Siyah Boşluk (${seg.gapAfterSec}s) — Kaldırmak için tıkla`}
                        className="h-full bg-black border-x border-dashed border-amber-500/60 text-[8px] font-mono text-amber-400 flex items-center justify-center cursor-pointer hover:bg-amber-950/40 shrink-0"
                      >
                        {seg.gapAfterSec}s
                      </button>
                    )}
                  </React.Fragment>
                );
              })}

              {afterTotalDur + outroDur > 0 && (
                <div
                  style={{ width: `${((afterTotalDur + outroDur) / totalDur) * 100}%` }}
                  className="h-full border-l border-dashed border-emerald-500/40 bg-slate-950/50 shrink-0"
                />
              )}

              {/* Integrated subtle waveform inside V1 blocks (DaVinci Resolve style) */}
              {waveformPeaks.length > 0 && (
                <canvas
                  ref={v1WaveformCanvasRef}
                  style={{
                    left: `${mainLeftPct}%`,
                    width: `${mainWidthPct}%`,
                  }}
                  className="absolute top-1.5 bottom-1.5 h-[calc(100%-12px)] pointer-events-none"
                />
              )}
            </div>

            {/* A1 Audio Track with Real Waveform Overlay (Aligned to Main Video) */}
            <div className="flex-1 relative flex items-center py-2">
              {preMainDur > 0 && (
                <div
                  style={{ width: `${mainLeftPct}%` }}
                  className="h-full border-r border-slate-950 bg-violet-500/15 flex items-center justify-center text-[9px] font-mono text-slate-400 shrink-0"
                >
                  Ön Klip Ses
                </div>
              )}
              {segments.map((seg) => {
                const widthPct = ((seg.endSec - seg.startSec) / totalDur) * 100;
                const isSelected = seg.id === selectedId;
                const audioCls =
                  seg.action === "CUT"
                    ? "bg-rose-950/50 border-rose-900/40"
                    : seg.action === "SPEED"
                      ? "bg-cyan-950/50 border-cyan-800/40"
                      : "bg-emerald-950/40 border-emerald-900/40";

                return (
                  <div
                    key={`a_${seg.id}`}
                    onClick={(e) => handleTrackClick(seg, e)}
                    onDoubleClick={(e) => handleTrackDoubleClick(seg, e)}
                    style={{ width: `${Math.max(0.15, widthPct)}%` }}
                    className={`h-full border-r border-slate-950/80 flex items-center justify-center ${
                      activeTool === "razor" ? "cursor-crosshair" : "cursor-pointer"
                    } ${audioCls} ${
                      isSelected ? "ring-1 ring-inset ring-white/80" : ""
                    }`}
                  />
                );
              })}

              {afterTotalDur + outroDur > 0 && (
                <div
                  style={{ width: `${((afterTotalDur + outroDur) / totalDur) * 100}%` }}
                  className="h-full border-l border-slate-950 bg-violet-500/15 flex items-center justify-center text-[9px] font-mono text-slate-400 shrink-0"
                >
                  Son Klip Ses
                </div>
              )}

              {waveformPeaks.length > 0 && (
                <canvas
                  ref={waveformCanvasRef}
                  style={{
                    left: `${mainLeftPct}%`,
                    width: `${mainWidthPct}%`,
                  }}
                  className="absolute top-0 bottom-0 h-full pointer-events-none py-2"
                />
              )}
            </div>

            {/* In-Out Selection Overlay */}
            {hasValidRange && (
              <div
                className="absolute top-7 bottom-0 bg-amber-400/20 border-x-2 border-amber-400 pointer-events-none z-10"
                style={{
                  left: `${((preMainDur + rangeStart) / totalDur) * 100}%`,
                  width: `${((rangeEnd - rangeStart) / totalDur) * 100}%`,
                }}
              />
            )}

            {/* Razor Guide Line */}
            {activeTool === "razor" && hoverSec !== null && (
              <div
                className="absolute top-7 bottom-0 w-px border-l-2 border-dashed border-amber-400 pointer-events-none z-20"
                style={{ left: `${((preMainDur + hoverSec) / totalDur) * 100}%` }}
              >
                <span className="absolute -top-5 -translate-x-1/2 bg-amber-400 text-slate-950 text-[9px] font-mono font-bold px-1 rounded">
                  {fmtTimecode(hoverSec)}
                </span>
              </div>
            )}

            {/* Playhead Needle (Draggable Head + Glowing Line) */}
            <div
              className="absolute top-0 bottom-0 w-0.5 bg-red-500 pointer-events-none z-30 shadow-[0_0_8px_rgba(239,68,68,0.85)]"
              style={{ left: `${playheadPct}%` }}
            >
              <div
                onMouseDown={(e) => {
                  e.stopPropagation();
                  e.preventDefault();
                  setIsScrubbing(true);
                }}
                title="Kırmızı iğneyi tutup sağa-sola sürükle"
                className="w-4 h-4 -ml-[7px] bg-red-500 hover:bg-red-400 rotate-45 -mt-1.5 rounded-xs pointer-events-auto cursor-ew-resize shadow-md"
              />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
