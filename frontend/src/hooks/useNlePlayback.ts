"use client";

import { RefObject, useCallback, useEffect, useRef } from "react";
import { TimelineSegment, TransitionEffect } from "@/types/fasteditx";
import { getSfxUrl } from "@/lib/api";

interface UseNlePlaybackOptions {
  videoRef: RefObject<HTMLVideoElement | null>;
  isPlaying: boolean;
  livePreview: boolean;
  setLivePreview: (v: boolean) => void;
  previewTab: "raw" | "youtube" | "tiktok" | "intro" | "outro" | "chained";
  setPreviewTab: (
    t: "raw" | "youtube" | "tiktok" | "intro" | "outro" | "chained",
  ) => void;
  draftSegments: TimelineSegment[];
  selectedSegId: string | null;
  videoTime: number;
  setVideoTime: (t: number) => void;
  totalDur: number;
  playbackRate: number;
  setLiveBadge: (b: string | null) => void;
  setLiveZoom: (z: number) => void;
  triggerTransitionPreview: (tr: TransitionEffect, durationSec?: number) => void;
}

export function useNlePlayback({
  videoRef,
  isPlaying,
  livePreview,
  setLivePreview,
  previewTab,
  setPreviewTab,
  draftSegments,
  selectedSegId,
  videoTime,
  setVideoTime,
  totalDur,
  playbackRate,
  setLiveBadge,
  setLiveZoom,
  triggerTransitionPreview,
}: UseNlePlaybackOptions) {
  const soloCutEndRef = useRef<number | null>(null);
  const auditionEndRef = useRef<number | null>(null);
  const lastPlayedSegIdRef = useRef<string | null>(null);

  const clearSpecialPlayback = useCallback(() => {
    soloCutEndRef.current = null;
    auditionEndRef.current = null;
  }, []);

  const seekTo = useCallback(
    (sec: number) => {
      if (!videoRef.current) return;
      const clamped = Math.max(0, sec);
      videoRef.current.currentTime = clamped;
      setVideoTime(clamped);
      lastPlayedSegIdRef.current = null;
      const curSeg = draftSegments.find(
        (s) => clamped >= s.startSec && clamped < s.endSec,
      );
      setLiveZoom(curSeg?.zoom && curSeg.zoom > 1 ? curSeg.zoom : 1);
    },
    [videoRef, draftSegments, setVideoTime, setLiveZoom],
  );

  const togglePlay = useCallback(() => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused) {
      v.play().catch(() => {});
    } else {
      v.pause();
    }
  }, [videoRef]);

  // Real-time zero-render edit preview loop
  useEffect(() => {
    const v = videoRef.current;
    if (!v || !livePreview || previewTab !== "raw" || draftSegments.length === 0) {
      setLiveBadge(null);
      setLiveZoom(1);
      if (v) v.playbackRate = playbackRate;
      return;
    }

    if (!isPlaying) return;

    let rafId = 0;
    const tick = () => {
      const vid = videoRef.current;
      if (!vid || vid.paused) return;

      const t = vid.currentTime;
      setVideoTime(t);

      // 1) Solo-listen to a CUT region or filler warning range
      if (soloCutEndRef.current !== null) {
        setLiveBadge("Seçili Bölge Dinleniyor");
        if (t >= soloCutEndRef.current - 0.02) {
          soloCutEndRef.current = null;
          vid.pause();
          setLiveBadge(null);
          return;
        }
        rafId = requestAnimationFrame(tick);
        return;
      }

      // 2) Audition Cut (P key) -> auto-stop 1.2s after cut
      if (auditionEndRef.current !== null && t >= auditionEndRef.current) {
        auditionEndRef.current = null;
        vid.pause();
        setLiveBadge(null);
        return;
      }

      const idx = draftSegments.findIndex(
        (s) => t >= s.startSec && t < s.endSec,
      );

      if (idx !== -1) {
        const seg = draftSegments[idx];
        setLiveZoom(seg.zoom && seg.zoom > 1 ? seg.zoom : 1);

        if (lastPlayedSegIdRef.current !== seg.id) {
          lastPlayedSegIdRef.current = seg.id;
          if (seg.transition && seg.transition !== "none") {
            triggerTransitionPreview(
              seg.transition,
              seg.transitionDuration || 0.8,
            );
          }
          if (seg.sfx && seg.sfx !== "none") {
            try {
              const sfxAudio = new Audio(getSfxUrl(seg.sfx));
              sfxAudio.volume = Math.min(1, Math.max(0.1, seg.sfxVolume ?? 0.45));
              sfxAudio.play().catch(() => {});
            } catch {
              // ignore audio autoplay error
            }
          }
        }

        if (seg.action === "CUT") {
          const nextKeep = draftSegments
            .slice(idx + 1)
            .find((s) => s.action !== "CUT");
          if (nextKeep) {
            vid.currentTime = nextKeep.startSec + 0.01;
            setLiveBadge("Boşluk Atlandı");
          } else {
            vid.pause();
            setLiveBadge(null);
            return;
          }
        } else if (seg.action === "SPEED") {
          const targetRate = Math.min(16, Math.max(1.1, seg.speed || 3));
          if (Math.abs(vid.playbackRate - targetRate) > 0.05) {
            vid.playbackRate = targetRate;
          }
          setLiveBadge(`${targetRate}x Hızlandırılıyor`);
        } else {
          if (Math.abs(vid.playbackRate - playbackRate) > 0.05) {
            vid.playbackRate = playbackRate;
          }
          setLiveBadge(
            seg.zoom && seg.zoom > 1 ? `Vurgu Zoom ${seg.zoom}x` : null,
          );
        }
      }

      rafId = requestAnimationFrame(tick);
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [
    videoRef,
    isPlaying,
    livePreview,
    previewTab,
    draftSegments,
    playbackRate,
    triggerTransitionPreview,
    setVideoTime,
    setLiveBadge,
    setLiveZoom,
  ]);

  // Audition a cut transition: start 1.2s before cut, jump across it, stop 1.2s after
  const handleAuditionCut = useCallback(
    (targetSeg?: TimelineSegment | null) => {
      const vid = videoRef.current;
      if (!vid || draftSegments.length === 0) return;
      if (previewTab !== "raw") setPreviewTab("raw");
      setLivePreview(true);
      soloCutEndRef.current = null;

      let cutSeg =
        targetSeg && targetSeg.action === "CUT"
          ? targetSeg
          : draftSegments.find(
              (s) => s.id === selectedSegId && s.action === "CUT",
            ) || null;
      if (!cutSeg) {
        cutSeg =
          draftSegments
            .filter((s) => s.action === "CUT")
            .sort(
              (a, b) =>
                Math.min(
                  Math.abs(a.startSec - videoTime),
                  Math.abs(a.endSec - videoTime),
                ) -
                Math.min(
                  Math.abs(b.startSec - videoTime),
                  Math.abs(b.endSec - videoTime),
                ),
            )[0] || null;
      }

      const preStart = cutSeg
        ? Math.max(0, cutSeg.startSec - 1.2)
        : Math.max(0, videoTime - 1.2);
      const postEnd = cutSeg
        ? Math.min(totalDur || cutSeg.endSec + 1.2, cutSeg.endSec + 1.2)
        : Math.min(totalDur || videoTime + 1.5, videoTime + 1.5);

      auditionEndRef.current = postEnd;
      vid.playbackRate = 1;
      vid.currentTime = preStart;
      setVideoTime(preStart);
      setLiveBadge("Geçiş Test Ediliyor...");
      vid.play().catch(() => {});
    },
    [
      videoRef,
      draftSegments,
      selectedSegId,
      videoTime,
      totalDur,
      previewTab,
      setPreviewTab,
      setLivePreview,
      setVideoTime,
      setLiveBadge,
    ],
  );

  // Listen ONLY to a specific range (e.g. CUT segment or filler warning) without skipping it
  const handleSoloListenRange = useCallback(
    (startSec: number, endSec: number) => {
      const vid = videoRef.current;
      if (!vid) return;
      if (previewTab !== "raw") setPreviewTab("raw");
      auditionEndRef.current = null;
      soloCutEndRef.current = endSec;
      vid.playbackRate = 1;
      vid.currentTime = Math.max(0, startSec);
      setVideoTime(Math.max(0, startSec));
      vid.play().catch(() => {});
    },
    [videoRef, previewTab, setPreviewTab, setVideoTime],
  );

  const handleSoloListenCut = useCallback(
    (seg: TimelineSegment) => {
      handleSoloListenRange(seg.startSec, seg.endSec);
    },
    [handleSoloListenRange],
  );

  return {
    seekTo,
    togglePlay,
    clearSpecialPlayback,
    handleAuditionCut,
    handleSoloListenCut,
    handleSoloListenRange,
  };
}
