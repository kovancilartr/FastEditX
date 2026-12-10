"use client";

import { RefObject, useEffect } from "react";
import { TimelineSegment, VideoJob } from "@/types/fasteditx";
import { insertManualRange, splitSegmentAt } from "@/components/NleTimelineDock";

interface UseNleShortcutsOptions {
  selectedJob: VideoJob | null;
  videoRef: RefObject<HTMLVideoElement | null>;
  videoTime: number;
  totalDur: number;
  playbackRate: number;
  setPlaybackRate: (r: number) => void;
  selectedSegId: string | null;
  setSelectedSegId: (id: string | null) => void;
  draftSegments: TimelineSegment[];
  setActiveTool: (tool: "select" | "razor") => void;
  setInSec: (v: number | null) => void;
  setOutSec: (v: number | null) => void;
  seekTo: (sec: number) => void;
  togglePlay: () => void;
  clearSpecialPlayback: () => void;
  updateSegmentAction: (
    id: string,
    action: "KEEP" | "CUT" | "SPEED",
    customSpeed?: number,
  ) => void;
  commitSegments: (next: TimelineSegment[]) => void;
  handleUndo: () => void;
  handleRedo: () => void;
  handleAuditionCut: () => void;
  handleSoloListenCut: (seg: TimelineSegment) => void;
  onAddMarker?: () => void;
  onJumpNextMarker?: () => void;
}

export function useNleShortcuts({
  selectedJob,
  videoRef,
  videoTime,
  totalDur,
  playbackRate,
  setPlaybackRate,
  selectedSegId,
  setSelectedSegId,
  draftSegments,
  setActiveTool,
  setInSec,
  setOutSec,
  seekTo,
  togglePlay,
  clearSpecialPlayback,
  updateSegmentAction,
  commitSegments,
  handleUndo,
  handleRedo,
  handleAuditionCut,
  handleSoloListenCut,
  onAddMarker,
  onJumpNextMarker,
}: UseNleShortcutsOptions) {
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (
        e.target instanceof HTMLInputElement ||
        e.target instanceof HTMLTextAreaElement ||
        e.target instanceof HTMLSelectElement
      ) {
        return;
      }
      if (!selectedJob) return;
      const canEdit =
        selectedJob.status === "REVIEW" || selectedJob.status === "COMPLETED";

      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") {
        if (!canEdit) return;
        e.preventDefault();
        if (e.shiftKey) handleRedo();
        else handleUndo();
        return;
      }
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "y") {
        if (!canEdit) return;
        e.preventDefault();
        handleRedo();
        return;
      }

      // Alt + Space: solo-listen selected or playhead CUT region
      if (e.code === "Space" && e.altKey) {
        e.preventDefault();
        const cur =
          draftSegments.find((s) => s.id === selectedSegId) ||
          draftSegments.find(
            (s) => videoTime >= s.startSec && videoTime < s.endSec,
          );
        if (cur) handleSoloListenCut(cur);
        return;
      }

      if (e.code === "Space") {
        e.preventDefault();
        clearSpecialPlayback();
        togglePlay();
      } else if (e.key === "ArrowLeft") {
        e.preventDefault();
        const step = e.shiftKey ? 1.0 : 0.05;
        seekTo(Math.max(0, Number((videoTime - step).toFixed(3))));
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        const step = e.shiftKey ? 1.0 : 0.05;
        seekTo(
          Math.min(totalDur || 99999, Number((videoTime + step).toFixed(3))),
        );
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        const prevSeg = [...draftSegments]
          .reverse()
          .find((s) => s.startSec < videoTime - 0.06);
        const target = prevSeg ? prevSeg.startSec : 0;
        if (prevSeg) setSelectedSegId(prevSeg.id);
        seekTo(target);
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        const nextSeg = draftSegments.find(
          (s) => s.startSec > videoTime + 0.06,
        );
        if (nextSeg) {
          setSelectedSegId(nextSeg.id);
          seekTo(nextSeg.startSec);
        } else if (totalDur > 0) {
          seekTo(totalDur);
        }
      } else if (e.key.toLowerCase() === "q" && canEdit) {
        e.preventDefault();
        const cur = draftSegments.find(
          (s) => videoTime > s.startSec + 0.06 && videoTime < s.endSec - 0.04,
        );
        if (cur) {
          commitSegments(
            insertManualRange(draftSegments, cur.startSec, videoTime, "CUT", 0),
          );
        }
      } else if (e.key.toLowerCase() === "w" && canEdit) {
        e.preventDefault();
        const cur = draftSegments.find(
          (s) => videoTime > s.startSec + 0.04 && videoTime < s.endSec - 0.06,
        );
        if (cur) {
          commitSegments(
            insertManualRange(draftSegments, videoTime, cur.endSec, "CUT", 0),
          );
        }
      } else if (e.key.toLowerCase() === "x" && canEdit) {
        e.preventDefault();
        const cur =
          draftSegments.find(
            (s) => videoTime >= s.startSec && videoTime < s.endSec,
          ) || draftSegments.find((s) => s.id === selectedSegId);
        if (cur) {
          setSelectedSegId(cur.id);
          updateSegmentAction(cur.id, cur.action === "CUT" ? "KEEP" : "CUT");
        }
      } else if (e.key.toLowerCase() === "f" && canEdit) {
        // Smart Speed-Up (Madde 5): cycle KEEP -> 3x -> 4x -> 2x -> KEEP
        e.preventDefault();
        const cur =
          draftSegments.find(
            (s) => videoTime >= s.startSec && videoTime < s.endSec,
          ) || draftSegments.find((s) => s.id === selectedSegId);
        if (cur) {
          setSelectedSegId(cur.id);
          if (cur.action !== "SPEED") {
            updateSegmentAction(cur.id, "SPEED", 3);
          } else if (Math.abs(cur.speed - 3) < 0.2) {
            updateSegmentAction(cur.id, "SPEED", 4);
          } else if (Math.abs(cur.speed - 4) < 0.2) {
            updateSegmentAction(cur.id, "SPEED", 2);
          } else {
            updateSegmentAction(cur.id, "KEEP", 1);
          }
        }
      } else if (e.key.toLowerCase() === "p") {
        e.preventDefault();
        handleAuditionCut();
      } else if (e.key.toLowerCase() === "m") {
        e.preventDefault();
        if (e.shiftKey) onJumpNextMarker?.();
        else if (canEdit) onAddMarker?.();
      } else if (e.key.toLowerCase() === "l") {
        e.preventDefault();
        const vid = videoRef.current;
        if (!vid) return;
        const rates = [1, 1.5, 2, 3];
        if (vid.paused) {
          setPlaybackRate(1);
          vid.playbackRate = 1;
          vid.play().catch(() => {});
        } else {
          const curIdx = rates.findIndex((r) => Math.abs(r - playbackRate) < 0.1);
          const nextRate = rates[(curIdx + 1) % rates.length];
          setPlaybackRate(nextRate);
          vid.playbackRate = nextRate;
        }
      } else if (e.key.toLowerCase() === "j") {
        e.preventDefault();
        seekTo(Math.max(0, videoTime - 1.5));
        videoRef.current?.play().catch(() => {});
      } else if (e.key.toLowerCase() === "v") {
        setActiveTool("select");
      } else if (e.key.toLowerCase() === "c" && canEdit) {
        setActiveTool("razor");
      } else if (e.key.toLowerCase() === "s" && canEdit) {
        const { next, rightId } = splitSegmentAt(draftSegments, videoTime);
        commitSegments(next);
        if (rightId) setSelectedSegId(rightId);
      } else if (e.key.toLowerCase() === "i") {
        setInSec(Number(videoTime.toFixed(2)));
      } else if (e.key.toLowerCase() === "o") {
        setOutSec(Number(videoTime.toFixed(2)));
      } else if (e.key.toLowerCase() === "k" && selectedSegId && canEdit) {
        updateSegmentAction(selectedSegId, "KEEP");
      } else if (
        (e.key === "Delete" || e.key === "Backspace") &&
        selectedSegId &&
        canEdit
      ) {
        updateSegmentAction(selectedSegId, "CUT");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [
    selectedJob,
    videoRef,
    videoTime,
    totalDur,
    playbackRate,
    setPlaybackRate,
    selectedSegId,
    setSelectedSegId,
    draftSegments,
    setActiveTool,
    setInSec,
    setOutSec,
    seekTo,
    togglePlay,
    clearSpecialPlayback,
    updateSegmentAction,
    commitSegments,
    handleUndo,
    handleRedo,
    handleAuditionCut,
    handleSoloListenCut,
    onAddMarker,
    onJumpNextMarker,
  ]);
}
