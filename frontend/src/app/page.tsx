"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  Upload,
  Play,
  Pause,
  Gauge,
  Loader2,
  AlertCircle,
  Film,
  Sparkles,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import {
  CalloutType,
  ChainedClip,
  FillerWarningItem,
  MediaBinItem,
  Preset,
  SfxEffect,
  ShortClip,
  SubtitleCaption,
  SystemMetrics,
  TimelineMarker,
  TimelineSegment,
  TransitionEffect,
  VideoJob,
} from "@/types/fasteditx";
import {
  approveJob,
  deleteJob,
  fetchBinClips,
  fetchJobs,
  fetchJobWaveform,
  fetchMediaSlotStatus,
  fetchPresets,
  fetchSystemMetrics,
  getBinStreamUrl,
  getMediaSlotStreamUrl,
  getStreamUrl,
  reanalyzeJob,
  retryJob,
  saveChainedClips,
  saveJobMarkers,
  saveJobSubtitles,
  scanFillerWarnings,
  updateJobSettings,
  updateMediaSlotTrim,
  uploadVideoJob,
} from "@/lib/api";
import {
  estimateRenderSeconds,
  RenderTelemetryCard,
} from "@/components/RenderTelemetryCard";
import { fmtTimecode, NleTimelineDock } from "@/components/NleTimelineDock";
import { EditSettingsState, SettingsSheet } from "@/components/SettingsSheet";
import { ProjectsUploadSheet } from "@/components/ProjectsUploadSheet";
import { MediaBinSheet } from "@/components/MediaBinSheet";
import { DiagnosticSheet } from "@/components/DiagnosticSheet";
import { AiThumbnailSeoSheet } from "@/components/AiThumbnailSeoSheet";
import {
  CALLOUT_ITEMS,
  EffectsStudioSheet,
} from "@/components/EffectsStudioSheet";
import { StudioHeader } from "@/components/studio/StudioHeader";
import { QuickMediaShelf } from "@/components/studio/QuickMediaShelf";
import { InspectorPanel } from "@/components/studio/InspectorPanel";
import { useTimelineHistory } from "@/hooks/useTimelineHistory";
import { useNlePlayback } from "@/hooks/useNlePlayback";
import { useNleShortcuts } from "@/hooks/useNleShortcuts";
import { runTransitionPreviewAnimation } from "@/lib/transitionPreview";
import { getColorProfileCssFilter } from "@/components/settings/MusicAndColorSection";

export default function FastEditXStudio() {
  const [presets, setPresets] = useState<Preset[]>([]);
  const [jobs, setJobs] = useState<VideoJob[]>([]);
  const [selectedJobId, setSelectedJobId] = useState<string | null>(null);
  const [previewTab, setPreviewTab] = useState<
    "raw" | "youtube" | "tiktok" | "intro" | "outro" | "chained"
  >("raw");

  // Sheets
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [projectsOpen, setProjectsOpen] = useState(false);
  const [mediaBinOpen, setMediaBinOpen] = useState(false);
  const [logsOpen, setLogsOpen] = useState(false);
  const [aiStudioOpen, setAiStudioOpen] = useState(false);
  const [effectsOpen, setEffectsOpen] = useState(false);

  // Settings State
  const [selectedPresetId, setSelectedPresetId] = useState<string>("");
  const [settings, setSettings] = useState<EditSettingsState>({
    editMode: "SPEED_SILENCE",
    silenceThreshold: 0.04,
    silentSpeed: 4,
    useMotionDetection: false,
    marginSec: 0.2,
    marginBeforeSec: 0.15,
    marginAfterSec: 0.25,
    minSilenceSec: 0.4,
    denoiseAudio: true,
    denoiseEngine: "FFMPEG",
    audioProfile: "STUDIO_VOICE",
    normalizeAudio: true,
    removeFillers: false,
    customFillerWords: "ııı, eee, şey, hani, yani, işte",
    outputYoutube: true,
    outputTiktok: true,
    burnSubtitles: false,
    subtitleTheme: "KARAOKE_POP",
    subtitlePosition: "OBS_SAFE",
    useChannelLogo: false,
    useIntro: false,
    useOutro: false,
    bgMusicFile: "",
    bgMusicVolume: 0.14,
    bgMusicAutoDuck: true,
    colorProfile: "NATURAL",
    tiktokHeaderText: "",
  });

  // Upload & Error State
  const [isDragging, setIsDragging] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [uploadPct, setUploadPct] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState(false);

  const selectedJob = jobs.find((j) => j.id === selectedJobId) || null;
  const totalDur = selectedJob?.rawDurationSec || 0;
  const canEditJob =
    selectedJob?.status === "REVIEW" || selectedJob?.status === "COMPLETED";

  // Modular 50-step Undo/Redo timeline & chained clips history
  const {
    draftSegments,
    setDraftSegments,
    chainedClips,
    setChainedClips,
    commitSegments,
    commitChainedClips,
    handleUndo,
    handleRedo,
    resetHistory,
    canUndo,
    canRedo,
    undoCount,
    redoCount,
  } = useTimelineHistory({
    jobId: selectedJob?.id || null,
    canPersist: canEditJob,
  });

  // NLE Player & Timeline State
  const [draftCaptions, setDraftCaptions] = useState<SubtitleCaption[]>([]);
  const [fillerWarnings, setFillerWarnings] = useState<FillerWarningItem[]>([]);
  const [markers, setMarkers] = useState<TimelineMarker[]>([]);
  const [isScanningFillers, setIsScanningFillers] = useState(false);
  const [draftShorts, setDraftShorts] = useState<ShortClip[]>([]);
  const [isRenderingShorts, setIsRenderingShorts] = useState(false);
  const [inspectorTab, setInspectorTab] = useState<"edits" | "warnings" | "subtitles" | "shorts">("edits");
  const [onlyLowConf, setOnlyLowConf] = useState<boolean>(false);
  const [selectedSegId, setSelectedSegId] = useState<string | null>(null);
  const [activeTool, setActiveTool] = useState<"select" | "razor">("select");
  const [inSec, setInSec] = useState<number | null>(null);
  const [outSec, setOutSec] = useState<number | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [videoTime, setVideoTime] = useState(0);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [livePreview, setLivePreview] = useState(true);
  const [liveBadge, setLiveBadge] = useState<string | null>(null);
  const [liveZoom, setLiveZoom] = useState<number>(1);
  const [waveformPeaks, setWaveformPeaks] = useState<number[]>([]);
  const [introDurationSec, setIntroDurationSec] = useState<number>(0);
  const [outroDurationSec, setOutroDurationSec] = useState<number>(0);
  const [introTrimSec, setIntroTrimSec] = useState<number | undefined>(undefined);
  const [outroTrimSec, setOutroTrimSec] = useState<number | undefined>(undefined);
  const [quickBinClips, setQuickBinClips] = useState<MediaBinItem[]>([]);
  const [isVerticalSource, setIsVerticalSource] = useState<boolean>(false);
  const [activeChainedClipId, setActiveChainedClipId] = useState<string | null>(null);
  const [autoPlayNext, setAutoPlayNext] = useState<boolean>(false);
  const pendingSeekRef = useRef<number | null>(null);
  const transitionBoxRef = useRef<HTMLDivElement>(null);
  const saveSubTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const triggerTransitionPreview = useCallback(
    (tr: TransitionEffect, durationSec = 0.6) => {
      runTransitionPreviewAnimation(transitionBoxRef.current, tr, durationSec);
    },
    [],
  );
  const [sysMetrics, setSysMetrics] = useState<SystemMetrics | null>(null);
  const [renderStartedAt, setRenderStartedAt] = useState<number | null>(null);
  const [elapsedSec, setElapsedSec] = useState<number>(0);

  const videoRef = useRef<HTMLVideoElement>(null);
  const v2VideoRef = useRef<HTMLVideoElement>(null);
  const emptyInputRef = useRef<HTMLInputElement>(null);

  const loadInitial = useCallback(async () => {
    try {
      const [pList, jList] = await Promise.all([fetchPresets(), fetchJobs()]);
      setPresets(pList);
      setJobs(jList);
      if (pList.length > 0 && !selectedPresetId) {
        const def = pList.find((p) => p.isDefault) || pList[0];
        setSelectedPresetId(def.id);
        setSettings({
          editMode: def.editMode,
          silenceThreshold: def.silenceThreshold ?? 0.04,
          silentSpeed: def.silentSpeed,
          useMotionDetection: def.useMotionDetection,
          marginSec: def.marginSec,
          marginBeforeSec: def.marginBeforeSec ?? 0.15,
          marginAfterSec: def.marginAfterSec ?? 0.25,
          minSilenceSec: def.minSilenceSec ?? 0.4,
          denoiseAudio: def.denoiseAudio,
          denoiseEngine: def.denoiseEngine || "FFMPEG",
          audioProfile: def.audioProfile || "STUDIO_VOICE",
          normalizeAudio: def.normalizeAudio,
          removeFillers: def.removeFillers ?? false,
          customFillerWords:
            def.customFillerWords || "ııı, eee, şey, hani, yani, işte",
          outputYoutube: def.outputYoutube,
          outputTiktok: def.outputTiktok,
          burnSubtitles: def.burnSubtitles ?? false,
          subtitleTheme: def.subtitleTheme || "KARAOKE_POP",
          subtitlePosition: def.subtitlePosition || "OBS_SAFE",
          useChannelLogo: def.useChannelLogo ?? false,
          useIntro: def.useIntro ?? false,
          useOutro: def.useOutro ?? false,
          bgMusicFile: def.bgMusicFile || "",
          bgMusicVolume: def.bgMusicVolume ?? 0.14,
          bgMusicAutoDuck: def.bgMusicAutoDuck ?? true,
          colorProfile: def.colorProfile || "NATURAL",
          tiktokHeaderText: def.tiktokHeaderText || "",
        });
      }
      if (jList.length > 0 && !selectedJobId) {
        setSelectedJobId(jList[0].id);
      }
      setErrorMsg(null);
    } catch {
      setErrorMsg("Backend bağlantısı kurulamadı (localhost:4010).");
    }
  }, [selectedPresetId, selectedJobId]);

  useEffect(() => {
    loadInitial();
    fetchSystemMetrics().then(setSysMetrics).catch(() => {});
  }, [loadInitial]);

  // Keep intro/outro durations & saved trim synced for sequential timeline layout
  useEffect(() => {
    if (!settings.useIntro && !settings.useOutro) return;
    fetchMediaSlotStatus()
      .then((res) => {
        setIntroDurationSec(res.introDurationSec || 0);
        setOutroDurationSec(res.outroDurationSec || 0);
        setIntroTrimSec(res.introTrimSec || res.introDurationSec || 0);
        setOutroTrimSec(res.outroTrimSec || res.outroDurationSec || 0);
      })
      .catch(() => {});
  }, [settings.useIntro, settings.useOutro, settingsOpen]);

  useEffect(() => {
    setIsVerticalSource(false);
  }, [selectedJobId]);

  // Live system metrics & elapsed timer while rendering/analyzing/shorts
  const isSelectedBusy =
    selectedJob?.status === "ANALYZING" ||
    selectedJob?.status === "PENDING" ||
    selectedJob?.status === "PROCESSING" ||
    isRenderingShorts;

  useEffect(() => {
    if (!isSelectedBusy) {
      setRenderStartedAt(null);
      setElapsedSec(0);
      return;
    }

    const started = renderStartedAt ?? Date.now();
    if (!renderStartedAt) setRenderStartedAt(started);

    const tickTimer = setInterval(() => {
      setElapsedSec(Math.max(1, Math.round((Date.now() - started) / 1000)));
    }, 1000);

    const metricsTimer = setInterval(() => {
      fetchSystemMetrics().then(setSysMetrics).catch(() => {});
    }, 1200);

    return () => {
      clearInterval(tickTimer);
      clearInterval(metricsTimer);
    };
  }, [isSelectedBusy, renderStartedAt]);

  // Poll while any job is active or rendering Shorts
  useEffect(() => {
    const hasActive =
      isRenderingShorts ||
      jobs.some(
        (j) =>
          j.status === "ANALYZING" ||
          j.status === "PENDING" ||
          j.status === "PROCESSING",
      );
    if (!hasActive) return;

    const timer = setInterval(async () => {
      try {
        const latest = await fetchJobs();
        setJobs(latest);
      } catch {
        // ignore
      }
    }, 1500);

    return () => clearInterval(timer);
  }, [jobs, isRenderingShorts]);

  // Fetch audio waveform peaks whenever active job changes
  useEffect(() => {
    if (!selectedJob?.id) {
      setWaveformPeaks([]);
      return;
    }
    let cancelled = false;
    fetchJobWaveform(selectedJob.id)
      .then((res) => {
        if (!cancelled) setWaveformPeaks(res.peaks || []);
      })
      .catch(() => {
        if (!cancelled) setWaveformPeaks([]);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedJob?.id]);

  // Sync draft segments & settings when selectedJob changes
  useEffect(() => {
    if (!selectedJob) {
      setDraftSegments([]);
      setSelectedSegId(null);
      return;
    }

    setSettings({
      editMode: selectedJob.editMode,
      silenceThreshold: selectedJob.silenceThreshold ?? 0.04,
      silentSpeed: selectedJob.silentSpeed,
      useMotionDetection: selectedJob.useMotionDetection,
      marginSec: selectedJob.marginSec,
      marginBeforeSec: selectedJob.marginBeforeSec ?? 0.15,
      marginAfterSec: selectedJob.marginAfterSec ?? 0.25,
      minSilenceSec: selectedJob.minSilenceSec ?? 0.4,
      denoiseAudio: selectedJob.denoiseAudio,
      denoiseEngine: selectedJob.denoiseEngine || "FFMPEG",
      audioProfile: selectedJob.audioProfile || "STUDIO_VOICE",
      normalizeAudio: selectedJob.normalizeAudio,
      removeFillers: selectedJob.removeFillers ?? false,
      customFillerWords:
        selectedJob.customFillerWords || "ııı, eee, şey, hani, yani, işte",
      outputYoutube: selectedJob.outputYoutube,
      outputTiktok: selectedJob.outputTiktok,
      burnSubtitles: selectedJob.burnSubtitles ?? false,
      subtitleTheme: selectedJob.subtitleTheme || "KARAOKE_POP",
      subtitlePosition: selectedJob.subtitlePosition || "OBS_SAFE",
      useChannelLogo: selectedJob.useChannelLogo ?? false,
      useIntro: selectedJob.useIntro ?? false,
      useOutro: selectedJob.useOutro ?? false,
      bgMusicFile: selectedJob.bgMusicFile || "",
      bgMusicVolume: selectedJob.bgMusicVolume ?? 0.14,
      bgMusicAutoDuck: selectedJob.bgMusicAutoDuck ?? true,
      colorProfile: selectedJob.colorProfile || "NATURAL",
      tiktokHeaderText: selectedJob.tiktokHeaderText || "",
    });

    if (selectedJob.timelineJson) {
      try {
        setDraftSegments(JSON.parse(selectedJob.timelineJson));
      } catch {
        setDraftSegments([]);
      }
    } else {
      setDraftSegments([]);
    }

    if (selectedJob.subtitlesJson) {
      try {
        setDraftCaptions(JSON.parse(selectedJob.subtitlesJson));
      } catch {
        setDraftCaptions([]);
      }
    } else {
      setDraftCaptions([]);
    }

    if (selectedJob.fillerWarningsJson) {
      try {
        setFillerWarnings(JSON.parse(selectedJob.fillerWarningsJson));
      } catch {
        setFillerWarnings([]);
      }
    } else {
      setFillerWarnings([]);
    }

    if (selectedJob.markersJson) {
      try {
        setMarkers(JSON.parse(selectedJob.markersJson));
      } catch {
        setMarkers([]);
      }
    } else {
      setMarkers([]);
    }

    if (selectedJob.shortsJson) {
      try {
        setDraftShorts(JSON.parse(selectedJob.shortsJson));
      } catch {
        setDraftShorts([]);
      }
    } else {
      setDraftShorts([]);
    }

    if (selectedJob.extraClipsJson) {
      try {
        setChainedClips(JSON.parse(selectedJob.extraClipsJson));
      } catch {
        setChainedClips([]);
      }
    } else {
      setChainedClips([]);
    }
    setActiveChainedClipId(null);

    if (selectedJob.status === "COMPLETED") {
      if (selectedJob.youtubePath) setPreviewTab("youtube");
      else if (selectedJob.tiktokPath) setPreviewTab("tiktok");
      else setPreviewTab("raw");
    } else {
      setPreviewTab("raw");
    }
    setInSec(null);
    setOutSec(null);
    resetHistory();
  }, [
    selectedJob?.id,
    selectedJob?.status,
    selectedJob?.timelineJson,
    selectedJob?.subtitlesJson,
    resetHistory,
  ]);

  const handleSelectPreset = (presetId: string) => {
    setSelectedPresetId(presetId);
    const p = presets.find((x) => x.id === presetId);
    if (!p) return;
    setSettings({
      editMode: p.editMode,
      silenceThreshold: p.silenceThreshold ?? 0.04,
      silentSpeed: p.silentSpeed,
      useMotionDetection: p.useMotionDetection,
      marginSec: p.marginSec,
      marginBeforeSec: p.marginBeforeSec ?? 0.15,
      marginAfterSec: p.marginAfterSec ?? 0.25,
      minSilenceSec: p.minSilenceSec ?? 0.4,
      denoiseAudio: p.denoiseAudio,
      denoiseEngine: p.denoiseEngine || "FFMPEG",
      audioProfile: p.audioProfile || "STUDIO_VOICE",
      normalizeAudio: p.normalizeAudio,
      removeFillers: p.removeFillers ?? false,
      customFillerWords:
        p.customFillerWords || "ııı, eee, şey, hani, yani, işte",
      outputYoutube: p.outputYoutube,
      outputTiktok: p.outputTiktok,
      burnSubtitles: p.burnSubtitles ?? false,
      subtitleTheme: p.subtitleTheme || "KARAOKE_POP",
      subtitlePosition: p.subtitlePosition || "OBS_SAFE",
      useChannelLogo: p.useChannelLogo ?? false,
      useIntro: p.useIntro ?? false,
      useOutro: p.useOutro ?? false,
      bgMusicFile: p.bgMusicFile || "",
      bgMusicVolume: p.bgMusicVolume ?? 0.14,
      bgMusicAutoDuck: p.bgMusicAutoDuck ?? true,
      colorProfile: p.colorProfile || "NATURAL",
      tiktokHeaderText: p.tiktokHeaderText || "",
    });
  };

  const handleUploadFile = async (picked: File) => {
    setUploading(true);
    setUploadPct(0);
    setErrorMsg(null);
    try {
      const fd = new FormData();
      fd.append("video", picked);
      fd.append("title", picked.name.replace(/\.[^/.]+$/, ""));
      fd.append("editMode", settings.editMode);
      fd.append("silenceThreshold", String(settings.silenceThreshold));
      fd.append("silentSpeed", String(settings.silentSpeed));
      fd.append("useMotionDetection", String(settings.useMotionDetection));
      fd.append("marginSec", String(settings.marginSec));
      fd.append("marginBeforeSec", String(settings.marginBeforeSec ?? 0.15));
      fd.append("marginAfterSec", String(settings.marginAfterSec ?? 0.25));
      fd.append("minSilenceSec", String(settings.minSilenceSec ?? 0.4));
      fd.append("denoiseAudio", String(settings.denoiseAudio));
      fd.append("denoiseEngine", settings.denoiseEngine);
      fd.append("audioProfile", settings.audioProfile || "STUDIO_VOICE");
      fd.append("normalizeAudio", String(settings.normalizeAudio));
      fd.append("removeFillers", String(settings.removeFillers));
      if (settings.customFillerWords.trim()) {
        fd.append("customFillerWords", settings.customFillerWords.trim());
      }
      fd.append("outputYoutube", String(settings.outputYoutube));
      fd.append("outputTiktok", String(settings.outputTiktok));
      fd.append("burnSubtitles", String(settings.burnSubtitles));
      fd.append("subtitleTheme", settings.subtitleTheme);
      fd.append("subtitlePosition", settings.subtitlePosition);
      fd.append("useChannelLogo", String(settings.useChannelLogo));
      fd.append("useIntro", String(settings.useIntro));
      fd.append("useOutro", String(settings.useOutro));
      if (settings.bgMusicFile) fd.append("bgMusicFile", settings.bgMusicFile);
      fd.append("bgMusicVolume", String(settings.bgMusicVolume ?? 0.14));
      fd.append("bgMusicAutoDuck", String(settings.bgMusicAutoDuck ?? true));
      fd.append("colorProfile", settings.colorProfile || "NATURAL");
      if (settings.tiktokHeaderText.trim()) {
        fd.append("tiktokHeaderText", settings.tiktokHeaderText.trim());
      }
      if (selectedPresetId) fd.append("presetId", selectedPresetId);

      const created = await uploadVideoJob(fd, setUploadPct);
      setJobs((prev) => [created, ...prev]);
      setSelectedJobId(created.id);
      setProjectsOpen(false);
    } catch (err) {
      setErrorMsg((err as Error).message || "Video yüklenemedi");
    } finally {
      setUploading(false);
    }
  };

  const updateSegmentAction = useCallback(
    (id: string, action: "KEEP" | "CUT" | "SPEED", customSpeed?: number) => {
      const next = draftSegments.map((s) =>
        s.id === id
          ? {
              ...s,
              action,
              source: "MANUAL" as const,
              speed:
                action === "CUT"
                  ? 0
                  : action === "SPEED"
                    ? customSpeed ?? (s.speed > 1 ? s.speed : settings.silentSpeed || 3)
                    : 1,
            }
          : s,
      );
      commitSegments(next);
    },
    [draftSegments, settings.silentSpeed, commitSegments],
  );

  const updateSegmentEffect = useCallback(
    (
      id: string,
      patch: {
        transition?: TransitionEffect;
        transitionDuration?: number;
        zoom?: number;
        zoomFocus?: "center" | "top" | "middle" | "bottom";
        freezeEndSec?: number;
        sfx?: SfxEffect;
        sfxVolume?: number;
        callout?: CalloutType;
        calloutText?: string;
      },
    ) => {
      const next = draftSegments.map((s) =>
        s.id === id ? { ...s, ...patch } : s,
      );
      commitSegments(next);
    },
    [draftSegments, commitSegments],
  );

  // Modular NLE live preview playback, audition cut & solo-listen hook
  const {
    seekTo,
    togglePlay,
    clearSpecialPlayback,
    handleAuditionCut,
    handleSoloListenCut,
    handleSoloListenRange,
  } = useNlePlayback({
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
  });

  // Load Media Bin templates for 1-click Outro/Intro shelf
  useEffect(() => {
    fetchBinClips()
      .then((list) => setQuickBinClips(list))
      .catch(() => {});
  }, [mediaBinOpen]);

  // Modular Premiere Pro / DaVinci Resolve keyboard shortcuts hook
  useNleShortcuts({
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
    onAddMarker: () => {
      if (!selectedJob) return;
      const t = Number(videoTime.toFixed(2));
      // Toggle: if playhead is within ±0.65s of an existing marker, remove it!
      const nearby = markers.find((m) => Math.abs(m.timeSec - t) <= 0.65);
      if (nearby) {
        const next = markers.filter((m) => m.id !== nearby.id);
        setMarkers(next);
        void saveJobMarkers(selectedJob.id, next).catch(() => {});
        setLiveBadge(`📌 İşaret Kaldırıldı (${fmtTimecode(nearby.timeSec)})`);
        return;
      }
      const newMarker: TimelineMarker = {
        id: `mk_${Date.now().toString(36)}`,
        timeSec: t,
        label: `İşaret #${markers.length + 1}`,
        color: "cyan",
      };
      const next = [...markers, newMarker].sort((a, b) => a.timeSec - b.timeSec);
      setMarkers(next);
      void saveJobMarkers(selectedJob.id, next).catch(() => {});
      setLiveBadge(`📌 İşaret Eklendi (${fmtTimecode(t)})`);
    },
    onJumpNextMarker: () => {
      if (markers.length === 0) return;
      const next = markers.find((m) => m.timeSec > videoTime + 0.1) || markers[0];
      seekTo(next.timeSec);
    },
  });

  const handleCaptionChange = useCallback(
    (id: string, newText: string) => {
      const next = draftCaptions.map((c) =>
        c.id === id ? { ...c, text: newText, confidence: 1 } : c,
      );
      setDraftCaptions(next);
      if (selectedJob?.id) {
        const jobId = selectedJob.id;
        if (saveSubTimerRef.current) clearTimeout(saveSubTimerRef.current);
        saveSubTimerRef.current = setTimeout(() => {
          saveJobSubtitles(jobId, next).catch(() => {});
        }, 450);
      }
    },
    [draftCaptions, selectedJob?.id],
  );

  const activeLiveCaption = useMemo(() => {
    if (!livePreview || previewTab !== "raw" || draftCaptions.length === 0) {
      return null;
    }
    return (
      draftCaptions.find(
        (c) => videoTime >= c.startSec && videoTime <= c.endSec,
      ) || null
    );
  }, [livePreview, previewTab, draftCaptions, videoTime]);

  const lowConfCount = useMemo(
    () => draftCaptions.filter((c) => c.confidence < 0.55).length,
    [draftCaptions],
  );

  const visibleCaptions = useMemo(
    () =>
      onlyLowConf
        ? draftCaptions.filter((c) => c.confidence < 0.55)
        : draftCaptions,
    [draftCaptions, onlyLowConf],
  );

  // Active overlapping V2 top-layer segment (top track wins in Live Preview!)
  const activeV2Overlay = useMemo(() => {
    if (!livePreview || previewTab !== "raw") return null;
    return (
      draftSegments.find((s) => {
        if (s.track !== "V2" || s.action === "CUT") return false;
        const v2Start = s.v2StartSec ?? s.startSec;
        const v2End = v2Start + (s.endSec - s.startSec);
        return videoTime >= v2Start && videoTime < v2End;
      }) || null
    );
  }, [livePreview, previewTab, draftSegments, videoTime]);

  // True when playhead is inside a V1 slot lifted to V2 and NO V2 clip covers this timestamp -> black & silent gap!
  const isInEmptyLiftedGap = useMemo(() => {
    if (!livePreview || previewTab !== "raw" || activeV2Overlay) return false;
    return draftSegments.some(
      (s) =>
        s.track === "V2" &&
        s.action !== "CUT" &&
        videoTime >= s.startSec &&
        videoTime < s.endSec,
    );
  }, [livePreview, previewTab, activeV2Overlay, draftSegments, videoTime]);

  // Mute underlying V1 raw video when in an empty lifted gap OR when V2 top layer is playing its own audio
  useEffect(() => {
    const mainVid = videoRef.current;
    if (!mainVid) return;
    if (previewTab !== "raw" || !livePreview) {
      mainVid.muted = false;
      return;
    }
    mainVid.muted = Boolean(isInEmptyLiftedGap || activeV2Overlay);
  }, [isInEmptyLiftedGap, activeV2Overlay, previewTab, livePreview]);

  useEffect(() => {
    const ov = v2VideoRef.current;
    if (!ov || !activeV2Overlay) return;
    const v2Start = activeV2Overlay.v2StartSec ?? activeV2Overlay.startSec;
    const targetSrcTime = activeV2Overlay.startSec + (videoTime - v2Start);
    if (Math.abs(ov.currentTime - targetSrcTime) > 0.25) {
      ov.currentTime = Math.max(0, targetSrcTime);
    }
    ov.muted = false;
    if (isPlaying && ov.paused) {
      ov.play().catch(() => {});
    } else if (!isPlaying && !ov.paused) {
      ov.pause();
    }
  }, [activeV2Overlay, videoTime, isPlaying]);

  const estimatedDur = useMemo(() => {
    if (draftSegments.length === 0) return totalDur;
    return draftSegments.reduce((sum, s) => {
      const len = Math.max(0, s.endSec - s.startSec);
      if (s.action === "CUT") return sum;
      if (s.action === "SPEED") return sum + len / Math.max(1.1, s.speed);
      return sum + len;
    }, 0);
  }, [draftSegments, totalDur]);

  const editOnlySegments = useMemo(
    () => draftSegments.filter((s) => s.action !== "KEEP"),
    [draftSegments],
  );

  const selectedSeg = draftSegments.find((s) => s.id === selectedSegId) || null;

  return (
    <div className="h-screen w-screen overflow-hidden bg-[#0a0d12] text-slate-100 flex flex-col">
      {/* Top NLE Header Bar */}
      <StudioHeader
        jobsCount={jobs.length}
        selectedJob={selectedJob}
        chainedClips={chainedClips}
        totalDur={totalDur}
        estimatedDur={estimatedDur}
        settings={settings}
        sysMetrics={sysMetrics}
        busyAction={busyAction}
        canUndo={canUndo}
        canRedo={canRedo}
        undoCount={undoCount}
        redoCount={redoCount}
        onUndo={handleUndo}
        onRedo={handleRedo}
        onOpenProjects={() => setProjectsOpen(true)}
        onOpenMediaBin={() => setMediaBinOpen(true)}
        onOpenAiStudio={() => setAiStudioOpen(true)}
        onOpenLogs={() => setLogsOpen(true)}
        onOpenSettings={() => setSettingsOpen(true)}
        onApproveAndRender={async () => {
          if (!selectedJob) return;
          setBusyAction(true);
          setRenderStartedAt(Date.now());
          try {
            const updated = await approveJob(selectedJob.id, draftSegments);
            setJobs((prev) =>
              prev.map((x) => (x.id === selectedJob.id ? updated : x)),
            );
          } finally {
            setBusyAction(false);
          }
        }}
      />

      {errorMsg && (
        <div className="px-4 py-2 bg-rose-500/15 border-b border-rose-500/30 text-rose-300 text-xs flex items-center gap-2 shrink-0">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* Main Content: Empty Upload State OR Full Premiere/DaVinci NLE Workspace */}
      {!selectedJob ? (
        <main className="flex-1 flex items-center justify-center p-6">
          <div className="max-w-xl w-full space-y-6 text-center">
            <div className="space-y-2">
              <div className="w-14 h-14 mx-auto rounded-2xl bg-gradient-to-br from-indigo-500 to-cyan-500 flex items-center justify-center shadow-xl shadow-indigo-500/20">
                <Film className="w-7 h-7 text-white" />
              </div>
              <h2 className="text-2xl font-black text-white">
                Ham Videonu Bırak, Kurguya Geç
              </h2>
              <p className="text-sm text-slate-400">
                Sessizlikleri ve yazma anlarını otomatik analiz edelim; timeline
                üzerinde kontrol edip tek tıkla YouTube &amp; TikTok çıktısı al.
              </p>
            </div>

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                const f = e.dataTransfer.files?.[0];
                if (f) handleUploadFile(f);
              }}
              onClick={() => emptyInputRef.current?.click()}
              className={`border-2 border-dashed rounded-2xl p-12 cursor-pointer transition-all ${
                isDragging
                  ? "border-cyan-400 bg-cyan-500/10 scale-[1.01]"
                  : "border-slate-700 hover:border-cyan-500/70 bg-slate-900/60"
              }`}
            >
              <input
                ref={emptyInputRef}
                type="file"
                accept="video/*"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) handleUploadFile(f);
                }}
              />
              {uploading ? (
                <div className="space-y-3">
                  <Loader2 className="w-9 h-9 mx-auto text-cyan-400 animate-spin" />
                  <p className="text-sm font-bold text-white">
                    Yükleniyor... %{uploadPct}
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  <Upload className="w-9 h-9 mx-auto text-cyan-400" />
                  <p className="text-sm font-bold text-white">
                    Ham video dosyasını buraya sürükleyin veya tıklayın
                  </p>
                  <p className="text-xs text-slate-500">
                    MP4, MOV, MKV, WebM • Ayarlar sağ üstteki &quot;Ayarlar&quot;
                    menüsünden özelleştirilebilir
                  </p>
                </div>
              )}
            </div>
          </div>
        </main>
      ) : (
        <div className="flex-1 min-h-0 flex flex-col">
          {/* Upper Area: Optional Left Quick Intro/Outro Shelf (9:16 Studio) + Video Monitor + Right Inspector */}
          <div className="flex-1 min-h-0 flex overflow-hidden">
            {isVerticalSource && quickBinClips.length > 0 && (
              <QuickMediaShelf
                quickBinClips={quickBinClips}
                chainedClips={chainedClips}
                onCommitChainedClips={(next) => commitChainedClips(next, true)}
                onOpenMediaBin={() => setMediaBinOpen(true)}
              />
            )}

            {/* Video Monitor */}
            <div className="flex-1 min-w-0 flex flex-col bg-[#080a0e]">
              {/* Monitor Source Switcher */}
              <div className="h-9 px-4 border-b border-slate-800/70 flex items-center justify-between shrink-0 bg-[#0e1219]">
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => setPreviewTab("raw")}
                    className={`px-2.5 py-1 rounded-md text-[11px] font-bold cursor-pointer transition-colors ${
                      previewTab === "raw"
                        ? "bg-slate-700 text-white"
                        : "text-slate-400 hover:text-slate-200"
                    }`}
                  >
                    Ham Video (Timeline)
                  </button>
                  {selectedJob.youtubePath && (
                    <button
                      type="button"
                      onClick={() => setPreviewTab("youtube")}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-bold cursor-pointer transition-colors ${
                        previewTab === "youtube"
                          ? "bg-rose-600 text-white"
                          : "text-slate-400 hover:text-slate-200"
                      }`}
                    >
                      YouTube 16:9
                    </button>
                  )}
                  {selectedJob.tiktokPath && (
                    <button
                      type="button"
                      onClick={() => setPreviewTab("tiktok")}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-bold cursor-pointer transition-colors ${
                        previewTab === "tiktok"
                          ? "bg-cyan-600 text-white"
                          : "text-slate-400 hover:text-slate-200"
                      }`}
                    >
                      TikTok 9:16
                    </button>
                  )}
                  {settings.useIntro && (
                    <button
                      type="button"
                      onClick={() => setPreviewTab("intro")}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-bold cursor-pointer transition-colors ${
                        previewTab === "intro"
                          ? "bg-violet-600 text-white"
                          : "text-violet-300 hover:bg-violet-500/20"
                      }`}
                    >
                      🎬 Intro
                    </button>
                  )}
                  {settings.useOutro && (
                    <button
                      type="button"
                      onClick={() => setPreviewTab("outro")}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-bold cursor-pointer transition-colors ${
                        previewTab === "outro"
                          ? "bg-violet-600 text-white"
                          : "text-violet-300 hover:bg-violet-500/20"
                      }`}
                    >
                      🎬 Outro
                    </button>
                  )}
                </div>

                <div className="flex items-center gap-2">
                  {previewTab === "raw" && draftSegments.length > 0 && (
                    <button
                      type="button"
                      onClick={() => setLivePreview((v) => !v)}
                      className={`px-2.5 py-1 rounded-md text-[11px] font-bold flex items-center gap-1.5 cursor-pointer transition-colors border ${
                        livePreview
                          ? "bg-emerald-500/15 text-emerald-300 border-emerald-500/40"
                          : "bg-slate-900 text-slate-400 border-slate-700 hover:text-slate-200"
                      }`}
                      title="Render almadan kesim ve hızlandırmaları canlı önizler"
                    >
                      <span
                        className={`w-2 h-2 rounded-full ${
                          livePreview ? "bg-emerald-400 animate-pulse" : "bg-slate-500"
                        }`}
                      />
                      Canlı Kurgu Önizleme: {livePreview ? "AÇIK" : "KAPALI"}
                    </button>
                  )}
                  <span className="text-[10px] text-slate-500 hidden xl:inline">
                    [Space] Oynat • [Q/W] Kırp • [X] Kes/Koru • [P] Geçişi Test Et • [←/→] 0.05s • [↑/↓] Kesimler
                  </span>
                </div>
              </div>

              {/* Video Canvas */}
              <div className="flex-1 min-h-0 relative flex items-center justify-center p-3 bg-black overflow-hidden">
                <div
                  ref={transitionBoxRef}
                  className={`relative overflow-hidden rounded-lg flex items-center justify-center ${
                    previewTab === "tiktok" || isVerticalSource
                      ? "h-full aspect-[9/16]"
                      : "max-h-full max-w-full aspect-video"
                  }`}
                >
                  <video
                    ref={videoRef}
                    key={`${selectedJob.id}-${previewTab}-${activeChainedClipId || ""}-${selectedJob.status}`}
                    src={
                      previewTab === "chained" && activeChainedClipId
                        ? getBinStreamUrl(
                            chainedClips.find((c) => c.id === activeChainedClipId)
                              ?.binId || "",
                          )
                        : previewTab === "intro" || previewTab === "outro"
                          ? getMediaSlotStreamUrl(previewTab)
                          : getStreamUrl(selectedJob.id, previewTab as "raw" | "youtube" | "tiktok")
                    }
                    autoPlay={
                      autoPlayNext ||
                      previewTab === "intro" ||
                      previewTab === "outro" ||
                      previewTab === "chained"
                    }
                    onLoadedMetadata={(e) => {
                      if (previewTab === "raw" && e.currentTarget.videoWidth > 0) {
                        setIsVerticalSource(
                          e.currentTarget.videoHeight > e.currentTarget.videoWidth,
                        );
                      }
                      if (pendingSeekRef.current !== null) {
                        const target = Math.min(
                          e.currentTarget.duration || pendingSeekRef.current,
                          Math.max(0, pendingSeekRef.current),
                        );
                        e.currentTarget.currentTime = target;
                        setVideoTime(target);
                        pendingSeekRef.current = null;
                      }
                    }}
                    onEnded={() => {
                      const beforeList = chainedClips.filter((c) => c.position === "BEFORE");
                      const afterList = chainedClips.filter((c) => c.position === "AFTER");
                      if (previewTab === "intro") {
                        setAutoPlayNext(true);
                        setVideoTime(0);
                        if (beforeList.length > 0) {
                          setActiveChainedClipId(beforeList[0].id);
                          setPreviewTab("chained");
                        } else {
                          setPreviewTab("raw");
                        }
                      } else if (previewTab === "chained" && activeChainedClipId) {
                        const bIdx = beforeList.findIndex((c) => c.id === activeChainedClipId);
                        if (bIdx !== -1) {
                          setAutoPlayNext(true);
                          setVideoTime(0);
                          if (bIdx + 1 < beforeList.length) {
                            setActiveChainedClipId(beforeList[bIdx + 1].id);
                          } else {
                            setActiveChainedClipId(null);
                            setPreviewTab("raw");
                          }
                          return;
                        }
                        const aIdx = afterList.findIndex((c) => c.id === activeChainedClipId);
                        if (aIdx !== -1) {
                          if (aIdx + 1 < afterList.length) {
                            setAutoPlayNext(true);
                            setVideoTime(0);
                            setActiveChainedClipId(afterList[aIdx + 1].id);
                          } else if (settings.useOutro) {
                            setAutoPlayNext(true);
                            setVideoTime(0);
                            setActiveChainedClipId(null);
                            setPreviewTab("outro");
                          } else {
                            setAutoPlayNext(false);
                            setIsPlaying(false);
                          }
                        }
                      } else if (previewTab === "raw") {
                        if (afterList.length > 0) {
                          setAutoPlayNext(true);
                          setVideoTime(0);
                          setActiveChainedClipId(afterList[0].id);
                          setPreviewTab("chained");
                        } else if (settings.useOutro) {
                          setAutoPlayNext(true);
                          setVideoTime(0);
                          setPreviewTab("outro");
                        } else {
                          setAutoPlayNext(false);
                          setIsPlaying(false);
                        }
                      } else {
                        setAutoPlayNext(false);
                        setIsPlaying(false);
                      }
                    }}
                    onTimeUpdate={(e) => {
                      const t = e.currentTarget.currentTime;
                      setVideoTime(t);
                      // Enforce trimmed Intro / Chained / Outro end seamlessly
                      if (
                        previewTab === "intro" &&
                        introTrimSec &&
                        introTrimSec > 0.5 &&
                        t >= introTrimSec
                      ) {
                        const beforeList = chainedClips.filter((c) => c.position === "BEFORE");
                        setAutoPlayNext(true);
                        setVideoTime(0);
                        if (beforeList.length > 0) {
                          setActiveChainedClipId(beforeList[0].id);
                          setPreviewTab("chained");
                        } else {
                          setPreviewTab("raw");
                        }
                      } else if (previewTab === "chained" && activeChainedClipId) {
                        const cur = chainedClips.find((c) => c.id === activeChainedClipId);
                        if (cur && cur.trimSec > 0.5 && t >= cur.trimSec) {
                          const beforeList = chainedClips.filter((c) => c.position === "BEFORE");
                          const afterList = chainedClips.filter((c) => c.position === "AFTER");
                          const bIdx = beforeList.findIndex((c) => c.id === cur.id);
                          if (bIdx !== -1) {
                            setAutoPlayNext(true);
                            setVideoTime(0);
                            if (bIdx + 1 < beforeList.length) {
                              setActiveChainedClipId(beforeList[bIdx + 1].id);
                            } else {
                              setActiveChainedClipId(null);
                              setPreviewTab("raw");
                            }
                            return;
                          }
                          const aIdx = afterList.findIndex((c) => c.id === cur.id);
                          if (aIdx !== -1) {
                            if (aIdx + 1 < afterList.length) {
                              setAutoPlayNext(true);
                              setVideoTime(0);
                              setActiveChainedClipId(afterList[aIdx + 1].id);
                            } else if (settings.useOutro) {
                              setAutoPlayNext(true);
                              setVideoTime(0);
                              setActiveChainedClipId(null);
                              setPreviewTab("outro");
                            } else {
                              e.currentTarget.pause();
                              setAutoPlayNext(false);
                              setIsPlaying(false);
                            }
                          }
                        }
                      } else if (
                        previewTab === "outro" &&
                        outroTrimSec &&
                        outroTrimSec > 0.5 &&
                        t >= outroTrimSec
                      ) {
                        e.currentTarget.pause();
                        setAutoPlayNext(false);
                        setIsPlaying(false);
                      }
                    }}
                    onPlay={() => setIsPlaying(true)}
                    onPause={() => setIsPlaying(false)}
                    onClick={togglePlay}
                    style={{
                      transform:
                        livePreview && previewTab === "raw"
                          ? `scale(${liveZoom})`
                          : undefined,
                      transformOrigin: (() => {
                        const cur = draftSegments.find(
                          (s) => videoTime >= s.startSec && videoTime < s.endSec,
                        );
                        if (cur?.zoomFocus === "top") return "50% 15%";
                        if (cur?.zoomFocus === "middle") return "50% 38%";
                        if (cur?.zoomFocus === "bottom") return "50% 85%";
                        return "50% 50%";
                      })(),
                      filter:
                        previewTab === "raw"
                          ? getColorProfileCssFilter(settings.colorProfile)
                          : undefined,
                    }}
                    className="h-full w-full object-contain cursor-pointer transition-transform duration-300 ease-out"
                  />

                  {/* Empty Lifted Gap: Black & Silent Screen when neither V1 nor V2 has a clip */}
                  {isInEmptyLiftedGap && previewTab === "raw" && (
                    <div className="absolute inset-0 bg-black flex items-center justify-center pointer-events-none">
                      <span className="px-3 py-1 rounded-full bg-slate-900/90 border border-slate-700/80 text-[11px] font-bold tracking-wide text-slate-400">
                        BOŞLUK (SİYAH EKRAN)
                      </span>
                    </div>
                  )}

                  {/* Live V2 Top-Layer Composited Video (Top Track Wins over V1!) */}
                  {activeV2Overlay && previewTab === "raw" && (
                    <div className="absolute inset-0 bg-black pointer-events-none">
                      <video
                        ref={v2VideoRef}
                        src={getStreamUrl(selectedJob.id, "raw")}
                        playsInline
                        className="h-full w-full object-contain"
                      />
                      <span className="absolute top-3 left-3 px-2 py-0.5 rounded bg-sky-600/90 text-[10px] font-black text-white shadow">
                        V2 ÜST KATMAN AKTİF
                      </span>
                    </div>
                  )}

                  {/* Live CapCut Word-by-Word Karaoke Subtitle Preview Overlay */}
                  {activeLiveCaption && settings.burnSubtitles && (() => {
                    const words = activeLiveCaption.text.trim().split(/\s+/).filter(Boolean);
                    const span = Math.max(0.1, activeLiveCaption.endSec - activeLiveCaption.startSec);
                    const progress = Math.min(0.999, Math.max(0, (videoTime - activeLiveCaption.startSec) / span));
                    const activeWordIdx = Math.floor(progress * words.length);
                    const posClass =
                      settings.subtitlePosition === "TOP"
                        ? "top-6"
                        : settings.subtitlePosition === "CENTER"
                          ? "top-1/2 -translate-y-1/2"
                          : settings.subtitlePosition === "OBS_SAFE"
                            ? "bottom-[24%]"
                            : "bottom-5";
                    return (
                      <div
                        className={`absolute ${posClass} left-1/2 -translate-x-1/2 max-w-[90%] px-3.5 py-1.5 rounded-xl bg-black/80 border border-amber-400/40 pointer-events-none text-center shadow-2xl`}
                      >
                        <span className="text-sm sm:text-base font-black uppercase tracking-wide drop-shadow inline-flex flex-wrap justify-center gap-x-1.5">
                          {words.map((w, idx) => (
                            <span
                              key={idx}
                              className={
                                idx === activeWordIdx
                                  ? "text-amber-300 scale-110 transition-transform"
                                  : "text-white/95"
                              }
                            >
                              {w}
                            </span>
                          ))}
                        </span>
                      </div>
                    );
                  })()}

                  {/* Live On-Screen Animated Callout Banner Preview (Locked inside exact 16:9 video frame with slide-in & slide-out) */}
                  {(() => {
                    if (!livePreview || previewTab !== "raw") return null;
                    const activeSeg = draftSegments.find((s) => {
                      const cDur = Math.max(1.0, s.calloutDuration ?? 4.5);
                      const cEnd = Math.min(s.endSec, s.startSec + cDur);
                      return (
                        videoTime >= s.startSec &&
                        videoTime < cEnd &&
                        s.callout &&
                        s.callout !== "none"
                      );
                    });
                    if (!activeSeg?.callout) return null;
                    const meta = CALLOUT_ITEMS.find(
                      (i) => i.id === activeSeg.callout,
                    );
                    if (!meta) return null;

                    const cDur = Math.max(1.0, activeSeg.calloutDuration ?? 4.5);
                    const cEnd = Math.min(activeSeg.endSec, activeSeg.startSec + cDur);
                    const animD = 0.4;
                    const sinceStart = videoTime - activeSeg.startSec;
                    const untilEnd = cEnd - videoTime;
                    const progress = Math.min(
                      1,
                      Math.max(
                        0,
                        sinceStart < animD
                          ? sinceStart / animD
                          : untilEnd < animD
                            ? untilEnd / animD
                            : 1,
                      ),
                    );
                    const translateX = -110 * (1 - progress);

                    return (
                      <div
                        style={{
                          transform: `translateX(${translateX.toFixed(1)}%)`,
                          opacity: Math.max(0.15, progress),
                        }}
                        className={`absolute bottom-5 left-4 px-3.5 py-2 rounded-lg shadow-2xl pointer-events-none text-xs sm:text-sm font-black tracking-wide transition-transform duration-75 ${meta.badgeClass}`}
                      >
                        {(
                          activeSeg.calloutText?.trim() || meta.defaultText
                        ).toUpperCase()}
                      </div>
                    );
                  })()}
                </div>

                {/* Live Preview Speed/Skip Badge */}
                {livePreview && liveBadge && previewTab === "raw" && (
                  <div className="absolute top-4 right-4 px-3 py-1.5 rounded-full bg-cyan-500/90 text-slate-950 text-xs font-black shadow-lg pointer-events-none flex items-center gap-1.5">
                    <Gauge className="w-3.5 h-3.5" />
                    {liveBadge}
                  </div>
                )}

                {/* Active Processing Overlay with Live System Telemetry */}
                {(selectedJob.status === "ANALYZING" ||
                  selectedJob.status === "PENDING" ||
                  selectedJob.status === "PROCESSING" ||
                  isRenderingShorts) && (
                  <div className="absolute inset-0 bg-slate-950/80 backdrop-blur-xs flex items-center justify-center p-4 z-30">
                    <RenderTelemetryCard
                      stepLabel={
                        selectedJob.currentStep ||
                        (isRenderingShorts
                          ? "Soru bazlı 9:16 Shorts klipleri üretiliyor..."
                          : "İşleniyor...")
                      }
                      progress={selectedJob.progress}
                      elapsedSec={elapsedSec}
                      estimatedTotalSec={
                        isRenderingShorts
                          ? Math.max(
                              12,
                              Math.round(
                                draftShorts
                                  .filter((c) => c.enabled)
                                  .reduce(
                                    (s, c) => s + Math.max(0, c.endSec - c.startSec),
                                    0,
                                  ) * 0.16,
                              ),
                            )
                          : estimateRenderSeconds(
                              totalDur || 30,
                              estimatedDur || 20,
                              settings,
                              sysMetrics,
                            )
                      }
                      metrics={sysMetrics}
                    />
                  </div>
                )}
              </div>

              {/* Premiere/DaVinci Transport Controls */}
              <div className="h-11 px-4 border-t border-slate-800/80 bg-[#10151d] flex items-center justify-between shrink-0">
                <span className="font-mono text-xs font-bold text-cyan-400">
                  {fmtTimecode(videoTime)}{" "}
                  <span className="text-slate-500">
                    / {fmtTimecode(totalDur)}
                  </span>
                </span>

                <div className="flex items-center gap-1">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => seekTo(Math.max(0, Number((videoTime - 1).toFixed(2))))}
                    className="h-7 px-1.5 text-[10px] font-mono text-slate-400 hover:bg-slate-800 hover:text-white"
                    title="1 sn geri (Shift + ←)"
                  >
                    -1s
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => seekTo(Math.max(0, Number((videoTime - 0.05).toFixed(3))))}
                    className="h-7 px-1.5 text-[10px] font-mono text-slate-300 hover:bg-slate-800 hover:text-white"
                    title="3 kare geri (←)"
                  >
                    -0.05s
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    onClick={() => {
                      clearSpecialPlayback();
                      togglePlay();
                    }}
                    className="h-8 w-8 rounded-full bg-white text-slate-950 hover:bg-slate-200 mx-0.5"
                    title="Oynat / Duraklat (Space)"
                  >
                    {isPlaying ? (
                      <Pause className="w-4 h-4 fill-current" />
                    ) : (
                      <Play className="w-4 h-4 fill-current ml-0.5" />
                    )}
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => seekTo(Math.min(totalDur || 99999, Number((videoTime + 0.05).toFixed(3))))}
                    className="h-7 px-1.5 text-[10px] font-mono text-slate-300 hover:bg-slate-800 hover:text-white"
                    title="3 kare ileri (→)"
                  >
                    +0.05s
                  </Button>
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    onClick={() => seekTo(Math.min(totalDur || 99999, Number((videoTime + 1).toFixed(2))))}
                    className="h-7 px-1.5 text-[10px] font-mono text-slate-400 hover:bg-slate-800 hover:text-white"
                    title="1 sn ileri (Shift + →)"
                  >
                    +1s
                  </Button>
                  {previewTab === "raw" && draftSegments.some((s) => s.action === "CUT") && (
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => handleAuditionCut()}
                      className="h-7 px-2 ml-1 text-[10px] font-bold bg-amber-500/10 border-amber-500/40 text-amber-300 hover:bg-amber-500/20"
                      title="Kesim noktasının 1.2s öncesinden başlayıp kesimi atlayarak geçişi dinle [P]"
                    >
                      Geçişi Test Et [P]
                    </Button>
                  )}
                </div>

                <div className="flex items-center gap-1">
                  {[1, 1.5, 2].map((rate) => (
                    <button
                      key={rate}
                      type="button"
                      onClick={() => {
                        setPlaybackRate(rate);
                        if (videoRef.current) videoRef.current.playbackRate = rate;
                      }}
                      className={`px-2 py-0.5 rounded text-[11px] font-bold cursor-pointer ${
                        playbackRate === rate
                          ? "bg-indigo-500 text-white"
                          : "text-slate-400 hover:bg-slate-800"
                      }`}
                    >
                      {rate}x
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Right Inspector Sidebar */}
            <InspectorPanel
              selectedJob={selectedJob}
              previewTab={previewTab}
              setPreviewTab={setPreviewTab}
              totalDur={totalDur}
              videoTime={videoTime}
              draftSegments={draftSegments}
              editOnlySegments={editOnlySegments}
              selectedSeg={selectedSeg}
              selectedSegId={selectedSegId}
              setSelectedSegId={setSelectedSegId}
              chainedClips={chainedClips}
              activeChainedClipId={activeChainedClipId}
              setActiveChainedClipId={setActiveChainedClipId}
              setAutoPlayNext={setAutoPlayNext}
              onCommitChainedClips={(next) => commitChainedClips(next, true)}
              introDurationSec={introDurationSec}
              outroDurationSec={outroDurationSec}
              introTrimSec={introTrimSec}
              outroTrimSec={outroTrimSec}
              onUpdateIntroOutroTrim={(slot, val) => {
                if (slot === "intro") setIntroTrimSec(val);
                else setOutroTrimSec(val);
                void updateMediaSlotTrim(slot, val).catch(() => {});
              }}
              onRemoveIntroOutro={async (slot) => {
                const patch =
                  slot === "intro" ? { useIntro: false } : { useOutro: false };
                setSettings((prev) => ({ ...prev, ...patch }));
                setAutoPlayNext(false);
                setPreviewTab("raw");
                if (selectedJob) {
                  try {
                    const updated = await updateJobSettings(selectedJob.id, {
                      ...patch,
                      skipReanalyze: true,
                    });
                    setJobs((prev) =>
                      prev.map((x) => (x.id === selectedJob.id ? updated : x)),
                    );
                  } catch {
                    // ignore
                  }
                }
              }}
              onOpenSettings={() => setSettingsOpen(true)}
              onOpenEffects={() => setEffectsOpen(true)}
              inspectorTab={inspectorTab}
              setInspectorTab={setInspectorTab}
              fillerWarnings={fillerWarnings}
              customFillerWords={settings.customFillerWords}
              onChangeCustomFillerWords={(words) =>
                setSettings((prev) => ({ ...prev, customFillerWords: words }))
              }
              isScanningFillers={isScanningFillers}
              onScanFillers={async (wordsOverride) => {
                if (!selectedJob) return;
                setIsScanningFillers(true);
                setErrorMsg(null);
                try {
                  const res = await scanFillerWarnings(
                    selectedJob.id,
                    wordsOverride ?? settings.customFillerWords,
                  );
                  setFillerWarnings(res.warnings);
                  if (res.captions.length > 0 && draftCaptions.length === 0) {
                    setDraftCaptions(res.captions);
                  }
                } catch (err) {
                  setErrorMsg(
                    (err as Error).message || "Dolgu kelimeleri taranamadı",
                  );
                } finally {
                  setIsScanningFillers(false);
                }
              }}
              onDismissWarning={(id) =>
                setFillerWarnings((prev) => prev.filter((w) => w.id !== id))
              }
              onSoloListenRange={handleSoloListenRange}
              draftCaptions={draftCaptions}
              visibleCaptions={visibleCaptions}
              lowConfCount={lowConfCount}
              onlyLowConf={onlyLowConf}
              setOnlyLowConf={setOnlyLowConf}
              onCaptionChange={handleCaptionChange}
              draftShorts={draftShorts}
              setDraftShorts={setDraftShorts}
              setIsRenderingShorts={setIsRenderingShorts}
              onSeek={seekTo}
              onPlayVideo={() => {
                videoRef.current?.play().catch(() => {});
              }}
              onCommitSegments={commitSegments}
              onUpdateSegmentAction={updateSegmentAction}
              onAuditionCut={handleAuditionCut}
              onSoloListenCut={handleSoloListenCut}
            />
          </div>

          {/* Bottom Full-Width Premiere/DaVinci Timeline Dock */}
          <NleTimelineDock
            segments={draftSegments}
            durationSec={totalDur}
            currentTime={videoTime}
            defaultSpeed={settings.silentSpeed || 4}
            selectedId={selectedSegId}
            onSelectSegment={setSelectedSegId}
            onSeek={(sec) => {
              if (
                previewTab === "intro" ||
                previewTab === "outro" ||
                previewTab === "chained"
              ) {
                setAutoPlayNext(false);
                setActiveChainedClipId(null);
                setPreviewTab("raw");
              }
              seekTo(sec);
            }}
            onChange={commitSegments}
            inSec={inSec}
            outSec={outSec}
            onSetIn={setInSec}
            onSetOut={setOutSec}
            onClearRange={() => {
              setInSec(null);
              setOutSec(null);
            }}
            activeTool={activeTool}
            onChangeTool={setActiveTool}
            canUndo={canUndo}
            canRedo={canRedo}
            onUndo={handleUndo}
            onRedo={handleRedo}
            waveformPeaks={waveformPeaks}
            useIntro={settings.useIntro}
            useOutro={settings.useOutro}
            introDurationSec={introDurationSec}
            outroDurationSec={outroDurationSec}
            introTrimSec={introTrimSec}
            outroTrimSec={outroTrimSec}
            chainedClips={chainedClips}
            activeChainedClipId={activeChainedClipId}
            onSelectChainedClip={(clipId, seekSec) => {
              const target = seekSec ?? 0;
              if (
                previewTab === "chained" &&
                activeChainedClipId === clipId &&
                videoRef.current
              ) {
                videoRef.current.currentTime = target;
                setVideoTime(target);
                videoRef.current.play().catch(() => {});
              } else {
                pendingSeekRef.current = target;
                setAutoPlayNext(true);
                setActiveChainedClipId(clipId);
                setVideoTime(target);
                setPreviewTab("chained");
              }
            }}
            onTrimChainedClip={(clipId, trimSec, commit) => {
              const next = chainedClips.map((c) =>
                c.id === clipId ? { ...c, trimSec } : c,
              );
              setChainedClips(next);
              if (commit && selectedJob) {
                void saveChainedClips(selectedJob.id, next).catch(() => {});
              }
            }}
            onTrimMediaSlot={(slot, trimSec, commit) => {
              if (slot === "intro") setIntroTrimSec(trimSec);
              else setOutroTrimSec(trimSec);
              if (commit) {
                void updateMediaSlotTrim(slot, trimSec).catch(() => {});
              }
            }}
            activeMediaPart={
              previewTab === "chained"
                ? "chained"
                : previewTab === "intro"
                  ? "intro"
                  : previewTab === "outro"
                    ? "outro"
                    : "raw"
            }
            onPreviewMediaSlot={(slot, seekSec) => {
              const target = seekSec ?? 0;
              if (previewTab === slot && videoRef.current) {
                videoRef.current.currentTime = target;
                setVideoTime(target);
                videoRef.current.play().catch(() => {});
              } else {
                pendingSeekRef.current = target;
                setAutoPlayNext(true);
                setVideoTime(target);
                setPreviewTab(slot);
              }
            }}
            onOpenSettings={() => setSettingsOpen(true)}
            onOpenEffects={(segId) => {
              setSelectedSegId(segId);
              setEffectsOpen(true);
            }}
            fillerWarnings={fillerWarnings}
            markers={markers}
            onDeleteMarker={(id) => {
              if (!selectedJob) return;
              const next = markers.filter((m) => m.id !== id);
              setMarkers(next);
              void saveJobMarkers(selectedJob.id, next).catch(() => {});
            }}
            onClearMarkers={() => {
              if (!selectedJob) return;
              setMarkers([]);
              void saveJobMarkers(selectedJob.id, []).catch(() => {});
            }}
            isPlaying={isPlaying}
            readOnly={
              selectedJob.status !== "REVIEW" && selectedJob.status !== "COMPLETED"
            }
            onReanalyze={async () => {
              setBusyAction(true);
              try {
                const updated = await reanalyzeJob(selectedJob.id);
                setJobs((prev) =>
                  prev.map((x) => (x.id === selectedJob.id ? updated : x)),
                );
              } finally {
                setBusyAction(false);
              }
            }}
          />
        </div>
      )}

      {/* Right Settings Sheet (shadcn/ui) */}
      <SettingsSheet
        open={settingsOpen}
        onOpenChange={setSettingsOpen}
        presets={presets}
        selectedPresetId={selectedPresetId}
        onSelectPreset={handleSelectPreset}
        onPresetCreated={(created) => {
          setPresets((prev) => [...prev, created]);
          setSelectedPresetId(created.id);
        }}
        settings={settings}
        onChange={(patch) => setSettings((prev) => ({ ...prev, ...patch }))}
        hasActiveJob={!!selectedJob}
        isApplying={busyAction}
        onApplyToActiveJob={async () => {
          if (!selectedJob) return;
          setBusyAction(true);
          try {
            const updated = await updateJobSettings(selectedJob.id, settings);
            setJobs((prev) =>
              prev.map((x) => (x.id === selectedJob.id ? updated : x)),
            );
            setSettingsOpen(false);
          } finally {
            setBusyAction(false);
          }
        }}
      />

      {/* Left Projects & Upload Sheet (shadcn/ui) */}
      <ProjectsUploadSheet
        open={projectsOpen}
        onOpenChange={setProjectsOpen}
        jobs={jobs}
        selectedJobId={selectedJobId}
        onSelectJob={setSelectedJobId}
        onUploadFile={handleUploadFile}
        uploading={uploading}
        uploadPct={uploadPct}
        onDeleteJob={async (id) => {
          await deleteJob(id);
          setJobs((prev) => {
            const next = prev.filter((x) => x.id !== id);
            if (selectedJobId === id) setSelectedJobId(next[0]?.id || null);
            return next;
          });
        }}
        onRetryJob={async (id) => {
          const updated = await retryJob(id);
          setJobs((prev) => prev.map((x) => (x.id === id ? updated : x)));
        }}
      />

      {/* Left Workspace Media Bin Sheet (Çalışma Alanı) */}
      <MediaBinSheet
        open={mediaBinOpen}
        onOpenChange={setMediaBinOpen}
        activeJob={selectedJob}
        chainedClips={chainedClips}
        onAddClipToTimeline={(item: MediaBinItem, position: "BEFORE" | "AFTER") => {
          if (!selectedJob) return;
          const newClip: ChainedClip = {
            id: `chain_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
            binId: item.id,
            name: item.name,
            position,
            durationSec: item.durationSec,
            trimSec: item.durationSec,
          };
          const next = [...chainedClips, newClip];
          commitChainedClips(next, true);
          setMediaBinOpen(false);
        }}
      />

      {/* Right Developer Logs & Diagnostics Sheet */}
      <DiagnosticSheet
        open={logsOpen}
        onOpenChange={setLogsOpen}
        jobId={selectedJob?.id || null}
      />

      {/* Right AI Thumbnail & YouTube SEO Studio Sheet */}
      <AiThumbnailSeoSheet
        open={aiStudioOpen}
        onOpenChange={setAiStudioOpen}
        job={selectedJob}
        currentVideoTime={videoTime}
        defaultVertical={isVerticalSource}
      />

      {/* Right Dedicated Effects & SFX Studio Sheet */}
      <EffectsStudioSheet
        open={effectsOpen}
        onOpenChange={setEffectsOpen}
        segment={selectedSeg}
        readOnly={
          selectedJob?.status !== "REVIEW" && selectedJob?.status !== "COMPLETED"
        }
        onUpdateEffect={updateSegmentEffect}
        onPreviewTransition={triggerTransitionPreview}
        onApplyTransitionToAll={(tr, dur) => {
          const next = draftSegments.map((s, idx) =>
            idx > 0 && s.action !== "CUT"
              ? { ...s, transition: tr, transitionDuration: dur }
              : s,
          );
          commitSegments(next);
        }}
        onAutoWhooshTransitions={() => {
          const next = draftSegments.map((s) =>
            s.action !== "CUT" && s.transition && s.transition !== "none"
              ? { ...s, sfx: "whoosh" as const, sfxVolume: s.sfxVolume ?? 0.45 }
              : s,
          );
          commitSegments(next);
        }}
      />
    </div>
  );
}
