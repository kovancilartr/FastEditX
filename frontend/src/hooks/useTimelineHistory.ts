"use client";

import { useCallback, useRef, useState } from "react";
import { ChainedClip, TimelineSegment } from "@/types/fasteditx";
import { saveChainedClips, saveJobTimeline } from "@/lib/api";

export interface TimelineSnapshot {
  segments: TimelineSegment[];
  chainedClips: ChainedClip[];
}

interface UseTimelineHistoryOptions {
  jobId: string | null;
  canPersist: boolean;
  onSyncChainedClips?: (clips: ChainedClip[]) => void;
}

const MAX_HISTORY = 50;

export function useTimelineHistory({
  jobId,
  canPersist,
}: UseTimelineHistoryOptions) {
  const [draftSegments, setDraftSegments] = useState<TimelineSegment[]>([]);
  const [chainedClips, setChainedClips] = useState<ChainedClip[]>([]);
  const [past, setPast] = useState<TimelineSnapshot[]>([]);
  const [future, setFuture] = useState<TimelineSnapshot[]>([]);

  const saveSegTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const saveChainTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const persistSegmentsDebounced = useCallback(
    (next: TimelineSegment[]) => {
      if (!jobId || !canPersist) return;
      if (saveSegTimerRef.current) clearTimeout(saveSegTimerRef.current);
      saveSegTimerRef.current = setTimeout(() => {
        saveJobTimeline(jobId, next).catch(() => {});
      }, 450);
    },
    [jobId, canPersist],
  );

  const persistChainedDebounced = useCallback(
    (next: ChainedClip[]) => {
      if (!jobId || !canPersist) return;
      if (saveChainTimerRef.current) clearTimeout(saveChainTimerRef.current);
      saveChainTimerRef.current = setTimeout(() => {
        saveChainedClips(jobId, next).catch(() => {});
      }, 300);
    },
    [jobId, canPersist],
  );

  const commitSegments = useCallback(
    (next: TimelineSegment[]) => {
      setPast((prev) => [
        ...prev.slice(-(MAX_HISTORY - 1)),
        { segments: draftSegments, chainedClips },
      ]);
      setFuture([]);
      setDraftSegments(next);
      persistSegmentsDebounced(next);
    },
    [draftSegments, chainedClips, persistSegmentsDebounced],
  );

  const commitChainedClips = useCallback(
    (next: ChainedClip[], persistImmediate = true) => {
      setPast((prev) => [
        ...prev.slice(-(MAX_HISTORY - 1)),
        { segments: draftSegments, chainedClips },
      ]);
      setFuture([]);
      setChainedClips(next);
      if (persistImmediate && jobId && canPersist) {
        saveChainedClips(jobId, next).catch(() => {});
      } else {
        persistChainedDebounced(next);
      }
    },
    [draftSegments, chainedClips, jobId, canPersist, persistChainedDebounced],
  );

  const handleUndo = useCallback(() => {
    if (past.length === 0) return;
    const previous = past[past.length - 1];
    setPast((prev) => prev.slice(0, -1));
    setFuture((prev) => [
      { segments: draftSegments, chainedClips },
      ...prev.slice(0, MAX_HISTORY - 1),
    ]);
    setDraftSegments(previous.segments);
    setChainedClips(previous.chainedClips);
    persistSegmentsDebounced(previous.segments);
    persistChainedDebounced(previous.chainedClips);
  }, [
    past,
    draftSegments,
    chainedClips,
    persistSegmentsDebounced,
    persistChainedDebounced,
  ]);

  const handleRedo = useCallback(() => {
    if (future.length === 0) return;
    const next = future[0];
    setFuture((prev) => prev.slice(1));
    setPast((prev) => [
      ...prev.slice(-(MAX_HISTORY - 1)),
      { segments: draftSegments, chainedClips },
    ]);
    setDraftSegments(next.segments);
    setChainedClips(next.chainedClips);
    persistSegmentsDebounced(next.segments);
    persistChainedDebounced(next.chainedClips);
  }, [
    future,
    draftSegments,
    chainedClips,
    persistSegmentsDebounced,
    persistChainedDebounced,
  ]);

  const resetHistory = useCallback(() => {
    setPast([]);
    setFuture([]);
  }, []);

  return {
    draftSegments,
    setDraftSegments,
    chainedClips,
    setChainedClips,
    commitSegments,
    commitChainedClips,
    handleUndo,
    handleRedo,
    resetHistory,
    canUndo: past.length > 0,
    canRedo: future.length > 0,
    undoCount: past.length,
    redoCount: future.length,
  };
}
