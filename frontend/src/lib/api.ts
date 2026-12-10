import {
  AiStudioResult,
  ChainedClip,
  DiagnosticReport,
  FillerWarningItem,
  MediaBinItem,
  MusicTrackItem,
  OllamaStatus,
  Preset,
  ShortClip,
  SubtitleCaption,
  SystemMetrics,
  TimelineMarker,
  TimelineSegment,
  VideoJob,
} from '@/types/fasteditx';

const API_BASE =
  process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4010/api';

export async function fetchSystemMetrics(): Promise<SystemMetrics> {
  const res = await fetch(`${API_BASE}/system/metrics`, { cache: 'no-store' });
  if (!res.ok) throw new Error('Sistem metrikleri alınamadı');
  return res.json();
}

export async function fetchPresets(): Promise<Preset[]> {
  const res = await fetch(`${API_BASE}/presets`, { cache: 'no-store' });
  if (!res.ok) throw new Error('Şablonlar yüklenemedi');
  return res.json();
}

export async function createPreset(data: Partial<Preset>): Promise<Preset> {
  const res = await fetch(`${API_BASE}/presets`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  if (!res.ok) throw new Error('Şablon kaydedilemedi');
  return res.json();
}

export async function fetchLogoStatus(): Promise<{ exists: boolean }> {
  const res = await fetch(`${API_BASE}/presets/logo/status`, {
    cache: 'no-store',
  });
  if (!res.ok) return { exists: false };
  return res.json();
}

export async function uploadChannelLogo(file: File): Promise<{ exists: boolean }> {
  const fd = new FormData();
  fd.append('logo', file);
  const res = await fetch(`${API_BASE}/presets/logo`, {
    method: 'POST',
    body: fd,
  });
  if (!res.ok) throw new Error('Logo yüklenemedi');
  return res.json();
}

export async function deleteChannelLogo(): Promise<{ exists: boolean }> {
  const res = await fetch(`${API_BASE}/presets/logo`, { method: 'DELETE' });
  if (!res.ok) throw new Error('Logo silinemedi');
  return res.json();
}

export function getChannelLogoUrl(cacheBust?: number): string {
  return `${API_BASE}/presets/logo${cacheBust ? `?v=${cacheBust}` : ''}`;
}

export function getSfxUrl(name: string): string {
  return `${API_BASE}/presets/sfx/${name}`;
}

export async function fetchMediaSlotStatus(): Promise<{
  hasIntro: boolean;
  hasOutro: boolean;
  introDurationSec?: number;
  outroDurationSec?: number;
  introTrimSec?: number;
  outroTrimSec?: number;
}> {
  const res = await fetch(`${API_BASE}/presets/media/status`, {
    cache: 'no-store',
  });
  if (!res.ok) {
    return {
      hasIntro: false,
      hasOutro: false,
      introDurationSec: 0,
      outroDurationSec: 0,
      introTrimSec: 0,
      outroTrimSec: 0,
    };
  }
  return res.json();
}

export async function updateMediaSlotTrim(
  slot: 'intro' | 'outro',
  trimSec: number,
): Promise<{
  hasIntro: boolean;
  hasOutro: boolean;
  introDurationSec?: number;
  outroDurationSec?: number;
  introTrimSec?: number;
  outroTrimSec?: number;
}> {
  const res = await fetch(`${API_BASE}/presets/media/${slot}/trim`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ trimSec }),
  });
  if (!res.ok) throw new Error('Süre güncellenemedi');
  return res.json();
}

export async function uploadMediaSlot(
  slot: 'intro' | 'outro',
  file: File,
): Promise<{ hasIntro: boolean; hasOutro: boolean }> {
  const fd = new FormData();
  fd.append('media', file);
  const res = await fetch(`${API_BASE}/presets/media/${slot}`, {
    method: 'POST',
    body: fd,
  });
  if (!res.ok) throw new Error(`${slot} videosu yüklenemedi`);
  return res.json();
}

export async function deleteMediaSlot(
  slot: 'intro' | 'outro',
): Promise<{ hasIntro: boolean; hasOutro: boolean }> {
  const res = await fetch(`${API_BASE}/presets/media/${slot}`, {
    method: 'DELETE',
  });
  if (!res.ok) throw new Error(`${slot} videosu silinemedi`);
  return res.json();
}

export function getMediaSlotStreamUrl(slot: 'intro' | 'outro'): string {
  return `${API_BASE}/presets/media/${slot}/stream`;
}

export async function fetchBinClips(): Promise<MediaBinItem[]> {
  const res = await fetch(`${API_BASE}/presets/bin`, { cache: 'no-store' });
  if (!res.ok) return [];
  return res.json();
}

export async function uploadBinClip(file: File): Promise<MediaBinItem> {
  const fd = new FormData();
  fd.append('video', file);
  const res = await fetch(`${API_BASE}/presets/bin`, {
    method: 'POST',
    body: fd,
  });
  if (!res.ok) throw new Error('Klip yüklenemedi');
  return res.json();
}

export async function deleteBinClip(clipId: string): Promise<void> {
  await fetch(`${API_BASE}/presets/bin/${clipId}`, { method: 'DELETE' });
}

export function getBinStreamUrl(clipId: string): string {
  return `${API_BASE}/presets/bin/${clipId}/stream`;
}

export function getBinThumbUrl(clipId: string): string {
  return `${API_BASE}/presets/bin/${clipId}/thumb`;
}

export async function saveChainedClips(
  jobId: string,
  clips: ChainedClip[],
): Promise<VideoJob> {
  const res = await fetch(`${API_BASE}/jobs/${jobId}/chained-clips`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ clips }),
  });
  if (!res.ok) throw new Error('Zincir klipler kaydedilemedi');
  return res.json();
}

export async function fetchJobs(): Promise<VideoJob[]> {
  const res = await fetch(`${API_BASE}/jobs`, { cache: 'no-store' });
  if (!res.ok) throw new Error('İş listesi yüklenemedi');
  return res.json();
}

export function uploadVideoJob(
  formData: FormData,
  onProgress?: (pct: number) => void,
): Promise<VideoJob> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('POST', `${API_BASE}/jobs`);

    xhr.upload.onprogress = (evt) => {
      if (evt.lengthComputable && onProgress) {
        onProgress(Math.round((evt.loaded / evt.total) * 100));
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        try {
          resolve(JSON.parse(xhr.responseText));
        } catch {
          reject(new Error('Sunucu yanıtı okunamadı'));
        }
      } else {
        reject(new Error(xhr.responseText || 'Video yüklenemedi'));
      }
    };

    xhr.onerror = () => reject(new Error('Sunucuya bağlanılamadı'));
    xhr.send(formData);
  });
}

export async function saveJobTimeline(
  id: string,
  segments: TimelineSegment[],
): Promise<VideoJob> {
  const res = await fetch(`${API_BASE}/jobs/${id}/timeline`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ segments }),
  });
  if (!res.ok) throw new Error('Timeline kaydedilemedi');
  return res.json();
}

export async function saveJobSubtitles(
  id: string,
  captions: SubtitleCaption[],
): Promise<VideoJob> {
  const res = await fetch(`${API_BASE}/jobs/${id}/subtitles`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ captions }),
  });
  if (!res.ok) throw new Error('Altyazılar kaydedilemedi');
  return res.json();
}

export async function approveJob(
  id: string,
  segments: TimelineSegment[],
): Promise<VideoJob> {
  const res = await fetch(`${API_BASE}/jobs/${id}/approve`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ segments }),
  });
  if (!res.ok) throw new Error('Onay ve kurgu başlatılamadı');
  return res.json();
}

export async function reanalyzeJob(id: string): Promise<VideoJob> {
  const res = await fetch(`${API_BASE}/jobs/${id}/reanalyze`, {
    method: 'POST',
  });
  if (!res.ok) throw new Error('Yeniden analiz başlatılamadı');
  return res.json();
}

export async function updateJobSettings(
  id: string,
  settings: Partial<{
    editMode: 'CUT' | 'SPEED_SILENCE';
    silenceThreshold: number;
    silentSpeed: number;
    useMotionDetection: boolean;
    marginSec: number;
    marginBeforeSec: number;
    marginAfterSec: number;
    minSilenceSec: number;
    denoiseAudio: boolean;
    denoiseEngine: 'FFMPEG' | 'AI_STUDIO';
    audioProfile: 'NATURAL' | 'STUDIO_VOICE' | 'PODCAST_WARM';
    normalizeAudio: boolean;
    removeFillers: boolean;
    customFillerWords: string;
    outputYoutube: boolean;
    outputTiktok: boolean;
    burnSubtitles: boolean;
    subtitleTheme: 'KARAOKE_POP' | 'PILL_BOX' | 'HORMOZI' | 'MINIMAL' | 'NEON' | 'BOXED';
    subtitlePosition: 'TOP' | 'CENTER' | 'OBS_SAFE' | 'BOTTOM';
    useChannelLogo: boolean;
    useIntro: boolean;
    useOutro: boolean;
    bgMusicFile: string;
    bgMusicVolume: number;
    bgMusicAutoDuck: boolean;
    colorProfile: 'NATURAL' | 'CRISP_EDU' | 'WARM_STUDIO' | 'HIGH_CONTRAST';
    tiktokHeaderText: string;
    skipReanalyze: boolean;
  }>,
): Promise<VideoJob> {
  const res = await fetch(`${API_BASE}/jobs/${id}/settings`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(settings),
  });
  if (!res.ok) throw new Error('Ayarlar güncellenemedi');
  return res.json();
}

export async function fetchJobWaveform(
  id: string,
): Promise<{ jobId: string; peaks: number[] }> {
  const res = await fetch(`${API_BASE}/jobs/${id}/waveform`, {
    cache: 'no-store',
  });
  if (!res.ok) throw new Error('Ses dalgası alınamadı');
  return res.json();
}

export async function fetchJobLogs(id: string): Promise<DiagnosticReport> {
  const res = await fetch(`${API_BASE}/jobs/${id}/logs`, { cache: 'no-store' });
  if (!res.ok) throw new Error('İş logları alınamadı');
  return res.json();
}

export async function retryJob(id: string): Promise<VideoJob> {
  const res = await fetch(`${API_BASE}/jobs/${id}/retry`, { method: 'POST' });
  if (!res.ok) throw new Error('İş yeniden başlatılamadı');
  return res.json();
}

export async function deleteJob(id: string): Promise<void> {
  const res = await fetch(`${API_BASE}/jobs/${id}`, { method: 'DELETE' });
  if (!res.ok) throw new Error('İş silinemedi');
}

export function getStreamUrl(
  id: string,
  type: 'raw' | 'youtube' | 'tiktok',
): string {
  return `${API_BASE}/jobs/${id}/stream/${type}`;
}

export function getDownloadUrl(
  id: string,
  type: 'raw' | 'youtube' | 'tiktok',
): string {
  return `${API_BASE}/jobs/${id}/download/${type}`;
}

export async function fetchOllamaStatus(): Promise<OllamaStatus> {
  const res = await fetch(`${API_BASE}/jobs/ai/status`, { cache: 'no-store' });
  if (!res.ok) {
    return {
      available: false,
      models: [],
      selectedModel: null,
      recommendedModel: 'qwen2.5:3b',
    };
  }
  return res.json();
}

export async function generateAiStudio(id: string): Promise<AiStudioResult> {
  const res = await fetch(`${API_BASE}/jobs/${id}/ai-studio`, {
    method: 'POST',
  });
  if (!res.ok) throw new Error('AI SEO ve kapak verisi üretilemedi');
  return res.json();
}

export function getVideoFrameUrl(id: string, timeSec: number): string {
  return `${API_BASE}/jobs/${id}/frame?t=${Math.max(0, timeSec).toFixed(2)}`;
}

export async function detectQuestionShorts(id: string): Promise<ShortClip[]> {
  const res = await fetch(`${API_BASE}/jobs/${id}/shorts/detect`, {
    method: 'POST',
  });
  if (!res.ok) throw new Error('Sorular tespit edilemedi');
  return res.json();
}

export async function saveQuestionShorts(
  id: string,
  clips: ShortClip[],
): Promise<VideoJob> {
  const res = await fetch(`${API_BASE}/jobs/${id}/shorts`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ clips }),
  });
  if (!res.ok) throw new Error('Shorts listesi kaydedilemedi');
  return res.json();
}

export async function renderQuestionShorts(
  id: string,
  clips: ShortClip[],
): Promise<ShortClip[]> {
  const res = await fetch(`${API_BASE}/jobs/${id}/shorts/render`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ clips }),
  });
  if (!res.ok) throw new Error('Shorts klipleri üretilemedi');
  return res.json();
}

export function getShortDownloadUrl(jobId: string, clipId: string): string {
  return `${API_BASE}/jobs/${jobId}/shorts/${clipId}/download`;
}

export function getShortStreamUrl(jobId: string, clipId: string): string {
  return `${API_BASE}/jobs/${jobId}/shorts/${clipId}/stream`;
}

export async function scanFillerWarnings(
  jobId: string,
  customWords?: string,
): Promise<{
  warnings: FillerWarningItem[];
  captions: SubtitleCaption[];
  fromCache: boolean;
}> {
  const res = await fetch(`${API_BASE}/jobs/${jobId}/scan-fillers`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ customWords }),
  });
  if (!res.ok) throw new Error('Dolgu ve uyarı kelimeleri taranamadı');
  return res.json();
}

export async function saveJobMarkers(
  jobId: string,
  markers: TimelineMarker[],
): Promise<VideoJob> {
  const res = await fetch(`${API_BASE}/jobs/${jobId}/markers`, {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ markers }),
  });
  if (!res.ok) throw new Error('İşaretçiler kaydedilemedi');
  return res.json();
}

export async function fetchMusicTracks(): Promise<MusicTrackItem[]> {
  const res = await fetch(`${API_BASE}/presets/music`, { cache: 'no-store' });
  if (!res.ok) return [];
  return res.json();
}

export function getMusicStreamUrl(filename: string): string {
  return `${API_BASE}/presets/music/${encodeURIComponent(filename)}/stream`;
}

export async function uploadMusicTrack(
  file: File,
): Promise<{ filename: string; sizeKb: number }> {
  const fd = new FormData();
  fd.append('music', file);
  const res = await fetch(`${API_BASE}/presets/music`, {
    method: 'POST',
    body: fd,
  });
  if (!res.ok) throw new Error('Müzik dosyası yüklenemedi');
  return res.json();
}
