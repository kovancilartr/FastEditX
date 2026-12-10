export interface ActiveMediaProcess {
  name: string;
  cpuPct: number;
  memMb: number;
}

export interface SystemMetrics {
  cpuModel: string;
  arch: string;
  platform: string;
  cores: number;
  cpuUsagePct: number;
  perCorePct: number[];
  memTotalGb: number;
  memUsedGb: number;
  memUsagePct: number;
  loadAvg1m: number;
  activeProcesses: ActiveMediaProcess[];
  speedFactor: number;
}

export interface JobLogEntry {
  id: string;
  jobId: string;
  level: 'INFO' | 'WARN' | 'ERROR';
  step: string;
  message: string;
  durationMs: number | null;
  command: string | null;
  exitCode: number | null;
  stderrTail: string | null;
  metaJson: string | null;
  createdAt: string;
}

export interface DiagnosticReport {
  jobId: string;
  title: string;
  status: string;
  hardware: {
    platform: string;
    arch: string;
    cores: number;
    ramTotalGb: number;
  };
  files: {
    rawMb: number;
    youtubeMb: number | null;
    tiktokMb: number | null;
  };
  timing: {
    processingMs: number | null;
    totalLoggedMs: number;
    realtimeFactor: number | null;
    steps: Array<{ step: string; durationMs: number; level: string }>;
  };
  segmentStats: {
    total: number;
    keep: number;
    cut: number;
    speed: number;
    manual: number;
    microEditsUnder250ms: number;
  };
  logs: JobLogEntry[];
  markdown: string;
}

export type TransitionEffect =
  | 'none'
  | 'hblur'
  | 'hlwind'
  | 'hrwind'
  | 'vuwind'
  | 'vdwind'
  | 'custom_glitch'
  | 'custom_flash'
  | 'custom_whip'
  | 'fade'
  | 'fadeblack'
  | 'fadewhite'
  | 'fadegrays'
  | 'fadefast'
  | 'dissolve'
  | 'slideleft'
  | 'slideright'
  | 'slideup'
  | 'slidedown'
  | 'wipeleft'
  | 'wiperight'
  | 'wipeup'
  | 'wipedown'
  | 'smoothleft'
  | 'smoothright'
  | 'smoothup'
  | 'smoothdown'
  | 'coverleft'
  | 'coverright'
  | 'coverup'
  | 'coverdown'
  | 'revealleft'
  | 'revealright'
  | 'revealup'
  | 'revealdown'
  | 'zoomin'
  | 'circleopen'
  | 'circleclose'
  | 'circlecrop'
  | 'rectcrop'
  | 'radial'
  | 'pixelize'
  | 'squeezeh'
  | 'squeezev'
  | 'diagtl'
  | 'diagtr'
  | 'diagbl'
  | 'diagbr'
  | 'horzopen'
  | 'vertopen'
  | 'hlslice'
  | 'vuslice'
  | 'vertblinds';

export type SfxEffect =
  | 'none'
  | 'whoosh'
  | 'pop'
  | 'ding'
  | 'click'
  | 'alert'
  | 'riser';

export type CalloutType =
  | 'none'
  | 'subscribe'
  | 'trap'
  | 'plus1net'
  | 'tip';

export interface SubtitleCaption {
  id: string;
  startSec: number;
  endSec: number;
  text: string;
  confidence: number;
}

export interface FillerWarningItem {
  id: string;
  startSec: number;
  endSec: number;
  word: string;
  kind: 'HESITATION' | 'REPEAT' | 'CUSTOM_WORD';
  contextText?: string;
}

export type AudioProfile = 'NATURAL' | 'STUDIO_VOICE' | 'PODCAST_WARM';
export type ColorProfile = 'NATURAL' | 'CRISP_EDU' | 'WARM_STUDIO' | 'HIGH_CONTRAST';
export type ZoomFocus = 'center' | 'top' | 'middle' | 'bottom';

export interface TimelineMarker {
  id: string;
  timeSec: number;
  label: string;
  color: 'cyan' | 'emerald' | 'amber' | 'rose';
}

export interface MusicTrackItem {
  filename: string;
  label: string;
  sizeKb: number;
  durationSec: number;
}

export interface TimelineSegment {
  id: string;
  startSec: number;
  endSec: number;
  action: 'KEEP' | 'CUT' | 'SPEED';
  speed: number;
  source: 'AUTO' | 'MANUAL' | 'FILLER';
  label?: string;
  transition?: TransitionEffect;
  transitionDuration?: number;
  zoom?: number;
  zoomFocus?: ZoomFocus;
  freezeEndSec?: number;
  sfx?: SfxEffect;
  sfxVolume?: number;
  callout?: CalloutType;
  calloutText?: string;
  calloutDuration?: number;
  track?: 'V1' | 'V2';
  v2StartSec?: number;
  gapAfterSec?: number;
}

export interface MediaBinItem {
  id: string;
  name: string;
  filename: string;
  durationSec: number;
  sizeMb: number;
  createdAt: string;
}

export interface ChainedClip {
  id: string;
  binId: string;
  name: string;
  position: 'BEFORE' | 'AFTER';
  durationSec: number;
  trimSec: number;
}

export interface ShortClip {
  id: string;
  title: string;
  startSec: number;
  endSec: number;
  enabled: boolean;
  outputPath?: string | null;
  durationSec?: number | null;
  sizeMb?: number | null;
}

export interface AiStudioResult {
  engine: string;
  ollamaAvailable: boolean;
  generatedAt: string;
  thumbnailHook: string;
  thumbnailBadge: string;
  thumbnailTheme: 'amber' | 'crimson' | 'emerald' | 'violet';
  youtubeTitles: string[];
  youtubeDescription: string;
  hashtags: string[];
  chapters: Array<{ timeSec: number; timestamp: string; title: string }>;
}

export interface OllamaStatus {
  available: boolean;
  models: string[];
  selectedModel: string | null;
  recommendedModel: string;
}

export interface Preset {
  id: string;
  name: string;
  description: string | null;
  editMode: 'CUT' | 'SPEED_SILENCE';
  silenceThreshold: number;
  motionThreshold: number;
  useMotionDetection: boolean;
  silentSpeed: number;
  marginSec: number;
  marginBeforeSec?: number;
  marginAfterSec?: number;
  minSilenceSec?: number;
  normalizeAudio: boolean;
  denoiseAudio: boolean;
  denoiseEngine?: 'FFMPEG' | 'AI_STUDIO';
  audioProfile?: AudioProfile;
  removeFillers: boolean;
  customFillerWords?: string | null;
  outputYoutube: boolean;
  outputTiktok: boolean;
  burnSubtitles: boolean;
  subtitleTheme?: 'KARAOKE_POP' | 'PILL_BOX' | 'HORMOZI' | 'MINIMAL' | 'NEON' | 'BOXED';
  subtitlePosition?: 'TOP' | 'CENTER' | 'OBS_SAFE' | 'BOTTOM';
  useChannelLogo: boolean;
  useIntro?: boolean;
  useOutro?: boolean;
  bgMusicFile?: string | null;
  bgMusicVolume?: number;
  bgMusicAutoDuck?: boolean;
  colorProfile?: ColorProfile;
  tiktokHeaderText: string | null;
  isDefault: boolean;
}

export interface VideoJob {
  id: string;
  title: string;
  originalFilename: string;
  rawPath: string;
  rawSizeBytes: number;
  rawDurationSec: number | null;
  fps: number | null;
  timelineJson: string | null;
  subtitlesJson: string | null;
  fillerWarningsJson?: string | null;
  aiSeoJson?: string | null;
  shortsJson?: string | null;
  extraClipsJson?: string | null;
  markersJson?: string | null;
  status: 'ANALYZING' | 'REVIEW' | 'PENDING' | 'PROCESSING' | 'COMPLETED' | 'FAILED';
  progress: number;
  currentStep: string | null;
  errorMessage: string | null;
  editMode: 'CUT' | 'SPEED_SILENCE';
  silenceThreshold: number;
  motionThreshold: number;
  useMotionDetection: boolean;
  silentSpeed: number;
  marginSec: number;
  marginBeforeSec?: number;
  marginAfterSec?: number;
  minSilenceSec?: number;
  normalizeAudio: boolean;
  denoiseAudio: boolean;
  denoiseEngine?: 'FFMPEG' | 'AI_STUDIO';
  audioProfile?: AudioProfile;
  removeFillers: boolean;
  customFillerWords?: string | null;
  outputYoutube: boolean;
  outputTiktok: boolean;
  burnSubtitles: boolean;
  subtitleTheme?: 'KARAOKE_POP' | 'PILL_BOX' | 'HORMOZI' | 'MINIMAL' | 'NEON' | 'BOXED';
  subtitlePosition?: 'TOP' | 'CENTER' | 'OBS_SAFE' | 'BOTTOM';
  useChannelLogo: boolean;
  useIntro?: boolean;
  useOutro?: boolean;
  bgMusicFile?: string | null;
  bgMusicVolume?: number;
  bgMusicAutoDuck?: boolean;
  colorProfile?: ColorProfile;
  tiktokHeaderText: string | null;
  youtubePath: string | null;
  youtubeDurationSec: number | null;
  tiktokPath: string | null;
  tiktokDurationSec: number | null;
  processingMs: number | null;
  createdAt: string;
  updatedAt: string;
}
