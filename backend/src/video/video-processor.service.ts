import { Injectable, Logger } from '@nestjs/common';
import { spawn } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import { JobLoggerService } from '../logging/job-logger.service';
import { AudioFilterService } from './audio-filter.service';
import {
  FillerWarningItem,
  TimelineSegmentService,
} from './timeline-segment.service';

export type TransitionEffect =
  | 'none'
  | 'fade'
  | 'fadeblack'
  | 'fadewhite'
  | 'dissolve'
  | 'slideleft'
  | 'slideright'
  | 'slideup'
  | 'wipeleft'
  | 'wiperight'
  | 'smoothleft'
  | 'coverleft'
  | 'zoomin'
  | 'circleopen'
  | 'circleclose'
  | 'radial'
  | 'pixelize'
  | 'squeezeh'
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

export interface TimelineSegment {
  id: string;
  startSec: number;
  endSec: number;
  action: 'KEEP' | 'CUT' | 'SPEED';
  speed: number;
  source: 'AUTO' | 'MANUAL' | 'FILLER';
  label?: string;
  transition?: TransitionEffect;
  transitionDuration?: number; // seconds, default 0.8
  zoom?: number; // 1.0 | 1.15 | 1.25 | 1.35 | 1.5
  sfx?: SfxEffect;
  sfxVolume?: number; // 0.15 .. 1.0, default 0.45
  callout?: CalloutType;
  calloutText?: string;
  calloutDuration?: number; // seconds, default 4.5
  track?: 'V1' | 'V2';
  v2StartSec?: number; // timeline position when placed on V2 overlay track
  gapAfterSec?: number; // optional black/silent gap after this segment when Magnet is off
}

@Injectable()
export class VideoProcessorService {
  private readonly logger = new Logger(VideoProcessorService.name);
  private readonly autoEditorBin: string;
  private readonly pythonBin: string;
  private readonly fillerScriptPath: string;
  private readonly subtitleScriptPath: string;
  private readonly denoiseScriptPath: string;
  private readonly ffmpegBin: string;
  private readonly ffprobeBin: string;

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly jobLogger: JobLoggerService,
    private readonly audioFilter: AudioFilterService,
    private readonly timelineSegments: TimelineSegmentService,
  ) {
    const configuredAe = process.env.AUTO_EDITOR_BIN || './venv/bin/auto-editor';
    this.autoEditorBin = path.isAbsolute(configuredAe)
      ? configuredAe
      : path.resolve(process.cwd(), configuredAe);
    this.pythonBin = path.resolve(process.cwd(), './venv/bin/python3');
    this.fillerScriptPath = path.resolve(process.cwd(), './scripts/detect_fillers.py');
    this.subtitleScriptPath = path.resolve(process.cwd(), './scripts/generate_subtitles.py');
    this.denoiseScriptPath = path.resolve(process.cwd(), './scripts/denoise_ai.py');
    this.ffmpegBin = process.env.FFMPEG_BIN || 'ffmpeg';
    this.ffprobeBin = process.env.FFPROBE_BIN || 'ffprobe';
  }

  async extractThumbnailFrame(rawPath: string, timeSec: number): Promise<Buffer> {
    const safeSec = Math.max(0, Number.isFinite(timeSec) ? timeSec : 0);
    return new Promise<Buffer>((resolve, reject) => {
      const proc = spawn(
        this.ffmpegBin,
        [
          '-nostdin',
          '-ss',
          safeSec.toFixed(3),
          '-i',
          rawPath,
          '-frames:v',
          '1',
          '-q:v',
          '2',
          '-f',
          'image2pipe',
          '-vcodec',
          'mjpeg',
          '-loglevel',
          'error',
          'pipe:1',
        ],
        { stdio: ['ignore', 'pipe', 'pipe'] },
      );
      const chunks: Buffer[] = [];
      let stderr = '';
      proc.stdout.on('data', (c: Buffer) => chunks.push(c));
      proc.stderr.on('data', (c: Buffer) => {
        stderr += c.toString();
      });
      proc.on('error', reject);
      proc.on('close', (code) => {
        if (code === 0 && chunks.length > 0) {
          resolve(Buffer.concat(chunks));
        } else {
          reject(new Error(`Frame capture failed (${code}): ${stderr.slice(-200)}`));
        }
      });
    });
  }

  /**
   * On-demand Whisper + acoustic "ııı / eee" & custom watch-word scanner.
   * Uses Whisper JSON cache when available so changing custom watch-words is instant!
   */
  async scanFillerWarnings(
    jobId: string,
    customWordsOverride?: string,
  ): Promise<{ warnings: FillerWarningItem[]; captions: SubtitleCaption[]; fromCache: boolean }> {
    const job = await this.prisma.videoJob.findUnique({ where: { id: jobId } });
    if (!job) throw new Error('Video işi bulunamadı');

    const customWords =
      customWordsOverride !== undefined
        ? customWordsOverride
        : (job.customFillerWords ?? 'ııı, eee, şey, hani, yani, işte');

    const whisperCachePath = this.storage.getProcessedPath(
      `whisper_${path.basename(job.rawPath)}.json`,
    );

    type WhisperScanResult = {
      engine?: string;
      wordCount?: number;
      fillers?: Array<{ startSec: number; endSec: number; word: string; kind?: string }>;
      captions?: SubtitleCaption[];
      words?: Array<{ s: number; e: number; w: string }>;
    };

    let fillerResult: WhisperScanResult | null = null;
    let fromCache = false;

    if (fs.existsSync(whisperCachePath)) {
      try {
        fillerResult = JSON.parse(
          fs.readFileSync(whisperCachePath, 'utf-8'),
        ) as WhisperScanResult;
        fromCache = true;
      } catch {
        fillerResult = null;
      }
    }

    if (!fillerResult) {
      const whisperModelArg = process.env.WHISPER_MODEL || 'small';
      const res = await this.runCommand(
        this.pythonBin,
        [this.fillerScriptPath, job.rawPath, whisperModelArg, '--cpu'],
        'whisper-scan-warnings',
      );
      fillerResult = JSON.parse(res.stdout.trim()) as WhisperScanResult;
      try {
        fs.writeFileSync(
          whisperCachePath,
          JSON.stringify(fillerResult),
          'utf-8',
        );
      } catch {
        // ignore cache write failure
      }
    }

    const parsed: WhisperScanResult = fillerResult || {};
    const captions = parsed.captions || [];
    const warnings = this.timelineSegments.buildFillerWarnings(
      parsed.fillers || [],
      captions,
      parsed.words,
      customWords,
    );

    await this.prisma.videoJob.update({
      where: { id: jobId },
      data: {
        customFillerWords: customWords,
        fillerWarningsJson: JSON.stringify(warnings),
        ...(job.subtitlesJson ? {} : { subtitlesJson: JSON.stringify(captions) }),
      },
    });

    return { warnings, captions, fromCache };
  }

  private runCommand(
    cmd: string,
    args: string[],
    label: string,
    onProgressPct?: (pct: number) => void,
    expectedDurationSec?: number,
  ): Promise<{ stdout: string; stderr: string }> {
    return new Promise((resolve, reject) => {
      this.logger.log(`[${label}] ${cmd} ${args.join(' ')}`);
      const proc = spawn(cmd, args, { stdio: ['ignore', 'pipe', 'pipe'] });

      let stdout = '';
      let stderr = '';
      let lastReport = 0;

      const inspectChunk = (text: string) => {
        if (!onProgressPct) return;
        const now = Date.now();
        if (now - lastReport < 900) return;

        // Parse auto-editor percentage (e.g. "42.5%")
        const pctMatch = text.match(/(\d{1,3}(?:\.\d+)?)%/);
        if (pctMatch) {
          const pct = Math.min(100, Math.max(0, parseFloat(pctMatch[1])));
          lastReport = now;
          onProgressPct(pct);
          return;
        }

        // Parse ffmpeg time=HH:MM:SS.xx
        if (expectedDurationSec && expectedDurationSec > 0) {
          const timeMatch = text.match(/time=(\d{2}):(\d{2}):(\d{2}\.\d+)/);
          if (timeMatch) {
            const secs =
              parseInt(timeMatch[1], 10) * 3600 +
              parseInt(timeMatch[2], 10) * 60 +
              parseFloat(timeMatch[3]);
            const pct = Math.min(100, Math.max(0, (secs / expectedDurationSec) * 100));
            lastReport = now;
            onProgressPct(pct);
          }
        }
      };

      proc.stdout.on('data', (chunk) => {
        const text = chunk.toString();
        stdout += text;
        inspectChunk(text);
      });

      proc.stderr.on('data', (chunk) => {
        const text = chunk.toString();
        stderr += text;
        inspectChunk(text);
      });

      proc.on('error', (err) => {
        reject(new Error(`${label} başlatılamadı: ${err.message}`));
      });

      proc.on('close', (code) => {
        if (code === 0) {
          resolve({ stdout, stderr });
        } else {
          const tail = stderr.slice(-800) || stdout.slice(-800);
          reject(new Error(`${label} hata kodu ${code}: ${tail}`));
        }
      });
    });
  }

  /**
   * Generates a lightweight 1200-bin normalized audio peak waveform (0..1) via FFmpeg
   * and caches it on disk (~0.25s for a 5-min video, ~6 KB JSON).
   */
  async getOrGenerateWaveform(
    jobId: string,
    rawPath: string,
    bins = 1200,
  ): Promise<number[]> {
    const cachePath = this.storage.getProcessedPath(`wf_${jobId}.json`);
    if (fs.existsSync(cachePath)) {
      try {
        return JSON.parse(fs.readFileSync(cachePath, 'utf-8')) as number[];
      } catch {
        // Regenerate if corrupt
      }
    }

    const pcmBuffer = await new Promise<Buffer>((resolve, reject) => {
      const proc = spawn(
        this.ffmpegBin,
        [
          '-nostdin',
          '-i',
          rawPath,
          '-ac',
          '1',
          '-ar',
          '2000',
          '-f',
          's16le',
          '-loglevel',
          'error',
          'pipe:1',
        ],
        { stdio: ['ignore', 'pipe', 'pipe'] },
      );

      const chunks: Buffer[] = [];
      let stderr = '';
      proc.stdout.on('data', (c: Buffer) => chunks.push(c));
      proc.stderr.on('data', (c: Buffer) => {
        stderr += c.toString();
      });
      proc.on('error', reject);
      proc.on('close', (code) => {
        if (code === 0) resolve(Buffer.concat(chunks));
        else reject(new Error(`ffmpeg waveform failed (${code}): ${stderr.slice(-300)}`));
      });
    });

    const totalSamples = Math.floor(pcmBuffer.length / 2);
    if (totalSamples === 0) return [];

    const samplesPerBin = Math.max(1, Math.floor(totalSamples / bins));
    const actualBins = Math.min(bins, Math.ceil(totalSamples / samplesPerBin));
    const peaks: number[] = new Array(actualBins);
    let maxPeak = 1;

    for (let b = 0; b < actualBins; b++) {
      const start = b * samplesPerBin;
      const end = Math.min(totalSamples, start + samplesPerBin);
      let peak = 0;
      for (let s = start; s < end; s++) {
        const val = Math.abs(pcmBuffer.readInt16LE(s * 2));
        if (val > peak) peak = val;
      }
      peaks[b] = peak;
      if (peak > maxPeak) maxPeak = peak;
    }

    const normalized = peaks.map((p) => Number((p / maxPeak).toFixed(3)));
    try {
      fs.writeFileSync(cachePath, JSON.stringify(normalized), 'utf-8');
    } catch {
      // ignore cache write failure
    }
    return normalized;
  }

  async probeDuration(filePath: string): Promise<number | null> {
    try {
      const { stdout } = await this.runCommand(
        this.ffprobeBin,
        [
          '-v',
          'error',
          '-show_entries',
          'format=duration',
          '-of',
          'default=noprint_wrappers=1:nokey=1',
          filePath,
        ],
        'ffprobe',
      );
      const val = parseFloat(stdout.trim());
      return Number.isFinite(val) ? val : null;
    } catch (err) {
      this.logger.warn(`ffprobe duration failed: ${(err as Error).message}`);
      return null;
    }
  }

  async probeVideoInfo(
    filePath: string,
  ): Promise<{ durationSec: number | null; fps: number; width: number; height: number }> {
    const durationSec = await this.probeDuration(filePath);
    let fps = 30;
    let width = 1920;
    let height = 1080;
    try {
      const { stdout } = await this.runCommand(
        this.ffprobeBin,
        [
          '-v',
          'error',
          '-select_streams',
          'v:0',
          '-show_entries',
          'stream=width,height,r_frame_rate',
          '-of',
          'json',
          filePath,
        ],
        'ffprobe-info',
      );
      const parsed = JSON.parse(stdout) as {
        streams?: Array<{ width?: number; height?: number; r_frame_rate?: string }>;
      };
      const st = parsed.streams?.[0];
      if (st?.width && st.width > 0) width = st.width;
      if (st?.height && st.height > 0) height = st.height;
      const raw = (st?.r_frame_rate || '').trim();
      if (raw.includes('/')) {
        const [num, den] = raw.split('/').map(Number);
        if (num > 0 && den > 0) fps = num / den;
      } else {
        const p = parseFloat(raw);
        if (Number.isFinite(p) && p > 0) fps = p;
      }
    } catch {
      // Fallback to 1920x1080 @ 30fps
    }
    return { durationSec, fps, width, height };
  }

  /**
   * Probes the video's maximum audio peak amplitude as a linear factor (0.05..1.0)
   * so silence detection adapts automatically to quiet or loud microphone recordings.
   */
  async probeAudioPeakLinear(filePath: string): Promise<number> {
    try {
      const { stderr } = await this.runCommand(
        this.ffmpegBin,
        ['-v', 'info', '-i', filePath, '-af', 'volumedetect', '-vn', '-f', 'null', '-'],
        'ffmpeg-volumedetect',
      );
      const match = stderr.match(/max_volume:\s*(-?\d+(?:\.\d+)?)\s*dB/i);
      if (match) {
        const maxDb = parseFloat(match[1]);
        if (Number.isFinite(maxDb) && maxDb <= 0) {
          const linear = Math.pow(10, maxDb / 20);
          return Math.min(1.0, Math.max(0.05, linear));
        }
      }
    } catch (err) {
      this.logger.warn(`volumedetect failed, falling back to 1.0: ${(err as Error).message}`);
    }
    return 1.0;
  }

  /**
   * Analyzes raw video using auto-editor (--export v1) without rendering,
   * producing an editable timeline JSON for user review before rendering.
   */
  async analyzeJob(jobId: string): Promise<void> {
    const job = await this.prisma.videoJob.findUnique({ where: { id: jobId } });
    if (!job) return;

    const tmpJsonPath = this.storage.getProcessedPath(`tmp_analyze_${jobId}.json`);

    try {
      await this.prisma.videoJob.update({
        where: { id: jobId },
        data: {
          status: 'ANALYZING',
          progress: 25,
          currentStep: 'Ses seviyesi ve sessizlik analizi yapılıyor...',
          errorMessage: null,
        },
      });

      const [{ durationSec, fps }, peakLinear] = await Promise.all([
        this.probeVideoInfo(job.rawPath),
        this.probeAudioPeakLinear(job.rawPath),
      ]);

      // Normalize silence threshold against the recording's actual peak volume
      // so quiet mic recordings (e.g. -17 dB peak) never have spoken words clipped!
      const effectiveThreshold = Math.min(
        0.25,
        Math.max(0.002, Number((job.silenceThreshold * peakLinear).toFixed(4))),
      );

      const editExpr = job.useMotionDetection
        ? `(or audio:${effectiveThreshold} motion:${job.motionThreshold})`
        : `audio:${effectiveThreshold}`;

      // Speech-aware asymmetric margin: ayrı pre-padding (kelime başı) ve post-padding (cümle sonu)
      const marginBefore = Math.max(
        0.04,
        Number((job.marginBeforeSec ?? Math.max(0.15, job.marginSec * 0.85)).toFixed(2)),
      );
      const marginAfter = Math.max(
        0.05,
        Number((job.marginAfterSec ?? Math.max(0.22, job.marginSec * 1.25)).toFixed(2)),
      );

      const aeArgs = [
        job.rawPath,
        '--edit',
        editExpr,
        '--margin',
        `${marginBefore}sec,${marginAfter}sec`,
        '--export',
        'v1',
        '--output',
        tmpJsonPath,
        '--no-open',
      ];

      if (job.editMode === 'SPEED_SILENCE') {
        aeArgs.push('--when-silent', `speed:${job.silentSpeed}`);
      }

      const analyzeStart = Date.now();
      await this.runCommand(this.autoEditorBin, aeArgs, 'auto-editor-analyze');
      const analyzeMs = Date.now() - analyzeStart;

      const rawJson = fs.readFileSync(tmpJsonPath, 'utf-8');
      const parsed = JSON.parse(rawJson) as { chunks?: [number, number, number][] };
      const chunks = parsed.chunks || [];

      const rawSegments: TimelineSegment[] = chunks
        .filter(([s, e]) => e > s)
        .map(([startFrame, endFrame, speed], idx) => {
          const isCut = speed >= 9999;
          const isSpeed = !isCut && speed > 1.05;
          return {
            id: `seg_${idx}_${Date.now().toString(36)}`,
            startSec: Number((startFrame / fps).toFixed(3)),
            endSec: Number((endFrame / fps).toFixed(3)),
            action: isCut ? 'CUT' : isSpeed ? 'SPEED' : 'KEEP',
            speed: isCut ? 0 : isSpeed ? Number(speed.toFixed(2)) : 1,
            source: 'AUTO',
          };
        });

      // Filter out micro-cuts (< minSilenceSec remaining after margin) so short breaths/pauses stay intact
      const minEditSec = Math.max(0.1, Number((job.minSilenceSec ?? 0.4).toFixed(2)));
      const filteredMicroCount = rawSegments.filter(
        (s) => s.action !== 'KEEP' && s.endSec - s.startSec < minEditSec,
      ).length;

      const cleaned = rawSegments.map((s) =>
        s.action !== 'KEEP' && s.endSec - s.startSec < minEditSec
          ? { ...s, action: 'KEEP' as const, speed: 1 }
          : s,
      );

      const segments: TimelineSegment[] = [];
      for (const seg of cleaned) {
        const prev = segments[segments.length - 1];
        if (prev && prev.action === seg.action && prev.speed === seg.speed) {
          prev.endSec = seg.endSec;
        } else {
          segments.push({ ...seg });
        }
      }

      const editCount = segments.filter((s) => s.action !== 'KEEP').length;
      const microCount = segments.filter(
        (s) => s.action !== 'KEEP' && s.endSec - s.startSec < 0.25,
      ).length;

      await this.jobLogger.log({
        jobId,
        step: 'ANALYZE',
        message: `Analiz tamamlandı: ${segments.length} temiz blok (${editCount} işlem, ${filteredMicroCount} mikro-kesim elendi)`,
        durationMs: analyzeMs,
        command: `${path.basename(this.autoEditorBin)} ${aeArgs.join(' ')}`,
        exitCode: 0,
        meta: {
          fps,
          durationSec,
          rawSegments: rawSegments.length,
          totalSegments: segments.length,
          editCount,
          filteredMicroCount,
          microCount,
        },
      });

      let finalSegments = segments;
      let subtitlesJson: string | null = job.subtitlesJson ?? null;
      let fillerWarningsJson: string | null = job.fillerWarningsJson ?? null;

      // Unified Local AI Whisper Pass (Filler detection + Editable Turkish Captions)
      if (
        (job.removeFillers || job.burnSubtitles) &&
        fs.existsSync(this.fillerScriptPath)
      ) {
        await this.prisma.videoJob.update({
          where: { id: jobId },
          data: {
            progress: 55,
            currentStep:
              'Lokal Whisper AI ile dolgu kelimeler ve altyazılar çıkarılıyor...',
          },
        });

        const fillerStart = Date.now();
        const whisperCachePath = this.storage.getProcessedPath(
          `whisper_${path.basename(job.rawPath)}.json`,
        );
        try {
          let fillerResult: {
            engine?: string;
            wordCount?: number;
            fillers?: Array<{ startSec: number; endSec: number; word: string; kind?: string }>;
            captions?: SubtitleCaption[];
            words?: Array<{ s: number; e: number; w: string }>;
          } | null = null;
          let fromCache = false;

          if (fs.existsSync(whisperCachePath)) {
            try {
              fillerResult = JSON.parse(
                fs.readFileSync(whisperCachePath, 'utf-8'),
              ) as typeof fillerResult;
              fromCache = true;
            } catch {
              fillerResult = null;
            }
          }

          // Use crash-free int8 CPU faster-whisper (small) by default on 8GB Macs to avoid MLX Metal SIGTRAP popups
          const whisperModelArg = process.env.WHISPER_MODEL || 'small';
          const useMlxEnv = process.env.USE_MLX_WHISPER === 'true';

          if (!fillerResult) {
            let stdout = '';
            if (useMlxEnv) {
              try {
                const res = await this.runCommand(
                  this.pythonBin,
                  [this.fillerScriptPath, job.rawPath, whisperModelArg],
                  'whisper-fillers',
                );
                stdout = res.stdout;
              } catch (mlxProcErr) {
                this.logger.warn(
                  `whisper-fillers GPU pass failed (${(mlxProcErr as Error).message.slice(0, 100)}), retrying with CPU faster-whisper`,
                );
                const fallbackRes = await this.runCommand(
                  this.pythonBin,
                  [this.fillerScriptPath, job.rawPath, 'small', '--cpu'],
                  'whisper-fillers-cpu',
                );
                stdout = fallbackRes.stdout;
              }
            } else {
              const res = await this.runCommand(
                this.pythonBin,
                [this.fillerScriptPath, job.rawPath, whisperModelArg, '--cpu'],
                'whisper-fillers-cpu',
              );
              stdout = res.stdout;
            }
            fillerResult = JSON.parse(stdout.trim()) as {
              engine?: string;
              wordCount?: number;
              fillers?: Array<{ startSec: number; endSec: number; word: string }>;
              captions?: SubtitleCaption[];
            };
            try {
              fs.writeFileSync(
                whisperCachePath,
                JSON.stringify(fillerResult),
                'utf-8',
              );
            } catch {
              // ignore cache write failure
            }
          }

          const found = fillerResult.fillers || [];
          const captions = fillerResult.captions || [];
          const engineLabel = fillerResult.engine || 'whisper';

          const warnings = this.timelineSegments.buildFillerWarnings(
            found,
            captions,
            fillerResult.words,
            job.customFillerWords ?? 'ııı, eee, şey, hani, yani, işte',
          );
          fillerWarningsJson = JSON.stringify(warnings);

          if (job.removeFillers && found.length > 0) {
            finalSegments = this.timelineSegments.injectFillerCuts(segments, found);
          }
          // Preserve user's manual subtitle edits if already present
          if (!subtitlesJson && captions.length > 0) {
            subtitlesJson = JSON.stringify(captions);
          }

          const lowConfCount = captions.filter((c) => c.confidence < 0.55).length;

          await this.jobLogger.log({
            jobId,
            step: 'FILLER_DETECT',
            message: fromCache
              ? `Lokal Whisper önbellekten yüklendi (${engineLabel}): ${found.length} dolgu, ${captions.length} altyazı satırı (${lowConfCount} düşük güven, 0s)`
              : `Lokal Whisper bitti (${engineLabel}): ${found.length} dolgu, ${captions.length} altyazı satırı (${lowConfCount} düşük güven)`,
            durationMs: Date.now() - fillerStart,
            command: fromCache
              ? `cache: ${path.basename(whisperCachePath)}`
              : `python3 detect_fillers.py <raw> ${whisperModelArg}`,
            exitCode: 0,
            meta: {
              engine: engineLabel,
              fromCache,
              detectedFillers: found.length,
              captionCount: captions.length,
              lowConfCount,
            },
          });
        } catch (fillerErr) {
          this.logger.warn(`Whisper analyze skipped: ${(fillerErr as Error).message}`);
          await this.jobLogger.log({
            jobId,
            level: 'WARN',
            step: 'FILLER_DETECT',
            message: `Whisper taraması atlandı: ${(fillerErr as Error).message.slice(0, 180)}`,
            durationMs: Date.now() - fillerStart,
          });
        }
      }

      // Önceki manuel düzenlemeleri (source === 'MANUAL') yeni analiz sonucunun üzerinde koru
      const preserved = this.timelineSegments.preserveManualSegments(
        finalSegments,
        job.timelineJson,
      );
      finalSegments = preserved.segments;
      if (preserved.preservedCount > 0) {
        await this.jobLogger.log({
          jobId,
          step: 'PRESERVE_MANUAL',
          message: `${preserved.preservedCount} manuel düzenleme yeniden analizde korundu`,
          exitCode: 0,
        });
      }

      await this.prisma.videoJob.update({
        where: { id: jobId },
        data: {
          status: 'REVIEW',
          progress: 100,
          currentStep: 'Timeline hazır — onay bekleniyor',
          fps,
          rawDurationSec: durationSec ?? job.rawDurationSec,
          timelineJson: JSON.stringify(finalSegments),
          subtitlesJson,
          fillerWarningsJson,
        },
      });
    } catch (err) {
      this.logger.error(`Analyze ${jobId} failed: ${(err as Error).message}`);
      await this.prisma.videoJob.update({
        where: { id: jobId },
        data: {
          status: 'FAILED',
          currentStep: 'Analiz sırasında hata oluştu',
          errorMessage: (err as Error).message,
        },
      });
    } finally {
      this.storage.deleteFileIfExists(tmpJsonPath);
    }
  }

  private formatAssTime(sec: number): string {
    const safe = Math.max(0, sec);
    const h = Math.floor(safe / 3600);
    const m = Math.floor((safe % 3600) / 60);
    const s = Math.floor(safe % 60);
    const cs = Math.min(99, Math.round((safe - Math.floor(safe)) * 100));
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
  }

  private writeRemappedAssFromCaptions(
    captions: SubtitleCaption[],
    timelineSegments: TimelineSegment[],
    outAssPath: string,
    defaultSpeed: number,
    theme: string = 'HORMOZI',
    position: string = 'BOTTOM',
  ): number {
    const kept = timelineSegments.filter(
      (s) => s.action !== 'CUT' && s.endSec - s.startSec >= 0.04,
    );

    const mapRawTimeToOutput = (rawT: number): number | null => {
      let acc = 0;
      for (const seg of kept) {
        const spd =
          seg.action === 'SPEED' ? Math.max(1.1, seg.speed || defaultSpeed) : 1.0;
        const outDur = (seg.endSec - seg.startSec) / spd;
        if (rawT >= seg.startSec && rawT <= seg.endSec) {
          return acc + (rawT - seg.startSec) / spd;
        }
        if (rawT < seg.startSec) {
          return acc;
        }
        acc += outDur;
      }
      return null;
    };

    const align = position === 'TOP' ? 8 : position === 'CENTER' ? 5 : 2;
    const marginV = position === 'TOP' ? 250 : position === 'CENTER' ? 0 : 340;

    // Theme presets (ASS colors are &HAABBGGRR&)
    const themeConfig: Record<
      string,
      {
        fontSize: number;
        primary: string;
        outline: string;
        back: string;
        borderStyle: number;
        outlineWidth: number;
        shadow: number;
        activeColor: string;
        activeScale: number;
      }
    > = {
      HORMOZI: {
        fontSize: 70,
        primary: '&H00FFFFFF',
        outline: '&H00000000',
        back: '&H80000000',
        borderStyle: 1,
        outlineWidth: 5,
        shadow: 2,
        activeColor: '&H0015CCFA&', // Yellow-Amber
        activeScale: 108,
      },
      MINIMAL: {
        fontSize: 58,
        primary: '&H00FFFFFF',
        outline: '&H00181818',
        back: '&H40000000',
        borderStyle: 1,
        outlineWidth: 3,
        shadow: 1,
        activeColor: '&H00F8BD38&', // Soft Sky Blue
        activeScale: 104,
      },
      NEON: {
        fontSize: 68,
        primary: '&H00FFFFFF',
        outline: '&H00EA3393', // Neon Purple glow
        back: '&H80000000',
        borderStyle: 1,
        outlineWidth: 5,
        shadow: 3,
        activeColor: '&H00F755A8&', // Electric Violet/Pink
        activeScale: 110,
      },
      BOXED: {
        fontSize: 60,
        primary: '&H00FFFFFF',
        outline: '&HAA111111',
        back: '&HAA111111',
        borderStyle: 3, // Opaque box background
        outlineWidth: 14,
        shadow: 0,
        activeColor: '&H0081B910&', // Emerald Green
        activeScale: 105,
      },
    };
    const cfg = themeConfig[theme] || themeConfig.HORMOZI;

    const header = `[Script Info]
ScriptType: v4.00+
PlayResX: 1080
PlayResY: 1920
WrapStyle: 0
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: TikTok,Arial,${cfg.fontSize},${cfg.primary},&H0000FFFF,${cfg.outline},${cfg.back},-1,0,0,0,100,100,0,0,${cfg.borderStyle},${cfg.outlineWidth},${cfg.shadow},${align},60,60,${marginV},1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`;

    const lines: string[] = [];
    let count = 0;

    for (const cap of captions) {
      const cleanText = cap.text?.trim();
      if (!cleanText) continue;

      const outStart = mapRawTimeToOutput(cap.startSec);
      const outEnd = mapRawTimeToOutput(cap.endSec);
      if (outStart === null || outEnd === null || outEnd - outStart < 0.08) continue;

      const words = cleanText.split(/\s+/).filter(Boolean);
      if (words.length === 0) continue;

      const step = (outEnd - outStart) / words.length;
      words.forEach((_, activeIdx) => {
        const wStart = outStart + activeIdx * step;
        const wEnd = outStart + (activeIdx + 1) * step;
        const formatted = words
          .map((w, j) => {
            const safe = w
              .toUpperCase()
              .replace(/\\/g, '\\\\')
              .replace(/\{/g, '\\{')
              .replace(/\}/g, '\\}');
            if (j === activeIdx) {
              return `{\\c${cfg.activeColor}\\fscx${cfg.activeScale}\\fscy${cfg.activeScale}}${safe}{\\c${cfg.primary}&\\fscx100\\fscy100}`;
            }
            return safe;
          })
          .join(' ');
        lines.push(
          `Dialogue: 0,${this.formatAssTime(wStart)},${this.formatAssTime(wEnd)},TikTok,,0,0,0,,${formatted}`,
        );
      });
      count++;
    }

    fs.writeFileSync(outAssPath, header + lines.join('\n') + '\n', 'utf-8');
    return count;
  }

  private buildAtempoChain(speed: number): string {
    const parts: string[] = [];
    let rem = Math.max(0.5, speed);
    while (rem > 2.0) {
      parts.push('atempo=2.0');
      rem /= 2.0;
    }
    if (Math.abs(rem - 1.0) > 0.01) {
      parts.push(`atempo=${rem.toFixed(3)}`);
    }
    return parts.length > 0 ? parts.join(',') : 'anull';
  }

  async processJob(jobId: string): Promise<void> {
    const startedAt = Date.now();
    const job = await this.prisma.videoJob.findUnique({ where: { id: jobId } });
    if (!job) return;

    const tmpFilterPath = this.storage.getProcessedPath(`tmp_fc_${jobId}.txt`);
    const tmpAssPath = this.storage.getProcessedPath(`tmp_sub_${jobId}.ass`);
    const tempCutPath = this.storage.getProcessedPath(`tmp_cut_${jobId}.mp4`);
    const tempAudioPath = this.storage.getProcessedPath(`tmp_audio_${jobId}.mp4`);

    try {
      await this.prisma.videoJob.update({
        where: { id: jobId },
        data: {
          status: 'PROCESSING',
          progress: 12,
          currentStep: 'FFmpeg donanım hızlandırmalı kurgu başlatılıyor...',
          errorMessage: null,
        },
      });

      const isMac = process.platform === 'darwin';
      const srcInfo = await this.probeVideoInfo(job.rawPath);
      const srcW = srcInfo.width || 1920;
      const srcH = srcInfo.height || 1080;
      const isAlreadyVertical = srcH > srcW;

      // Dynamic bitrate: OBS ekran kayıtlarında keskin soru metinleri için min 4500k, max 10000k
      const rawKbps =
        job.rawDurationSec && job.rawDurationSec > 0
          ? Math.round((job.rawSizeBytes * 8) / (job.rawDurationSec * 1000))
          : 4000;
      const targetKbps = Math.min(10000, Math.max(4500, Math.round(rawKbps * 1.8)));

      let workingPath = tempCutPath;
      let audioAlreadyFiltered = false;

      // Step 1: Ultra-fast single-pass native FFmpeg timeline render + inline audio cleanup
      if (job.timelineJson) {
        const segments = (JSON.parse(job.timelineJson) as TimelineSegment[]).filter(
          (seg) => seg.action !== 'CUT' && seg.endSec - seg.startSec >= 0.04,
        );
        const activeV2 = segments.filter((s) => s.track === 'V2');

        if (segments.length === 0) {
          throw new Error(
            'Videonun tamamı kesilmiş görünüyor. Lütfen en az bir bölümü koruyun.',
          );
        }

        const expectedOutSec = segments.reduce((sum, s) => {
          const len = s.endSec - s.startSec;
          return (
            sum +
            (s.action === 'SPEED' ? len / Math.max(1.1, s.speed || 4) : len)
          );
        }, 0);

        const filterLines: string[] = [];
        const targetFps = Math.min(60, Math.max(24, Math.round(job.fps || srcInfo.fps || 30)));
        const hasAnyTransition = segments.some(
          (seg, idx) => idx > 0 && seg.transition && seg.transition !== 'none',
        );

        const segDurations: number[] = [];

        segments.forEach((seg, idx) => {
          const s = seg.startSec.toFixed(3);
          const e = seg.endSec.toFixed(3);
          const spd =
            seg.action === 'SPEED'
              ? Math.max(1.1, seg.speed || job.silentSpeed || 4.0)
              : 1.0;
          const outDur = (seg.endSec - seg.startSec) / spd;
          segDurations.push(outDur);

          const isLiftedToV2 = seg.track === 'V2';

          // Video chain: trim -> setpts -> black gap if lifted to V2, else optional punch-in zoom -> normalize fps/pix_fmt for xfade
          const vChain: string[] = [
            `trim=start=${s}:end=${e}`,
            spd > 1.01
              ? `setpts=(PTS-STARTPTS)/${spd.toFixed(3)}`
              : `setpts=PTS-STARTPTS`,
          ];

          if (isLiftedToV2) {
            vChain.push(`drawbox=x=0:y=0:w=iw:h=ih:color=black:t=fill`);
          } else if (seg.zoom && seg.zoom > 1.02) {
            const z = Math.min(1.6, Math.max(1.05, seg.zoom)).toFixed(2);
            vChain.push(`scale=iw*${z}:ih*${z}`, `crop=iw/${z}:ih/${z}`);
          }

          if (hasAnyTransition) {
            vChain.push(`fps=${targetFps}`, `format=yuv420p`, `settb=1/${targetFps}`);
          }

          filterLines.push(`[0:v]${vChain.join(',')}[v${idx}]`);

          // Audio chain: silent gap if lifted to V2, else atrim -> asetpts -> optional atempo -> 15ms De-Click micro-fade
          const aChain: string[] = [`atrim=start=${s}:end=${e}`, `asetpts=PTS-STARTPTS`];
          if (spd > 1.01) {
            aChain.push(this.audioFilter.buildAtempoChain(spd));
          }
          if (isLiftedToV2) {
            aChain.push(`volume=0`);
          } else if (!hasAnyTransition) {
            aChain.push(...this.audioFilter.buildMicroDeclickFades(outDur));
          }
          filterLines.push(`[0:a]${aChain.join(',')}[a${idx}]`);
        });

        const segOutStartSec: number[] = new Array(segments.length).fill(0);

        // Append optional black/silent pause pads for segments with gapAfterSec > 0
        const hasAnyGap = segments.some((s) => (s.gapAfterSec || 0) >= 0.1);
        if (hasAnyGap && !hasAnyTransition) {
          const concatParts: string[] = [];
          let running = 0;
          segments.forEach((seg, idx) => {
            segOutStartSec[idx] = running;
            running += segDurations[idx];
            concatParts.push(`[v${idx}][a${idx}]`);
            const gDur = seg.gapAfterSec || 0;
            if (gDur >= 0.1) {
              filterLines.push(
                `color=c=black:s=${srcW}x${srcH}:r=${targetFps}:d=${gDur.toFixed(3)},format=yuv420p[gv${idx}]`,
                `anullsrc=channel_layout=stereo:sample_rate=48000,atrim=0:${gDur.toFixed(3)}[ga${idx}]`,
              );
              concatParts.push(`[gv${idx}][ga${idx}]`);
              running += gDur;
            }
          });
          // Normalize v0..vN to source dimensions (preserves 1080x1920 vertical!) so black gap concats cleanly
          for (let idx = 0; idx < segments.length; idx++) {
            filterLines.push(
              `[v${idx}]scale=${srcW}:${srcH}:force_original_aspect_ratio=decrease,pad=${srcW}:${srcH}:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=${targetFps},format=yuv420p[vn${idx}]`,
              `[a${idx}]aresample=48000,aformat=channel_layouts=stereo[an${idx}]`,
            );
          }
          const normalizedParts = concatParts.map((p) =>
            p.replace(/^\[v(\d+)\]\[a(\d+)\]$/, '[vn$1][an$2]'),
          );
          filterLines.push(
            `${normalizedParts.join('')}concat=n=${normalizedParts.length}:v=1:a=1[vout][acat]`,
          );
        } else if (hasAnyTransition && segments.length > 1) {
          // Chain xfade + acrossfade across segments
          let accDur = segDurations[0];
          let prevV = 'v0';
          let prevA = 'a0';

          for (let i = 1; i < segments.length; i++) {
            const tr = segments[i].transition;
            const hasTr = tr && tr !== 'none';
            const desiredDur = hasTr ? (segments[i].transitionDuration || 0.8) : 0.04;
            const maxSafeDur = Math.min(accDur * 0.45, segDurations[i] * 0.45);
            const d = Math.max(0.02, Math.min(desiredDur, maxSafeDur));
            const offset = Math.max(0.01, accDur - d);
            segOutStartSec[i] = offset;
            const xfadeType = hasTr ? tr : 'fade';
            const outV = i === segments.length - 1 ? 'vout' : `vx${i}`;
            const outA = i === segments.length - 1 ? 'acat' : `ax${i}`;

            filterLines.push(
              `[${prevV}][v${i}]xfade=transition=${xfadeType}:duration=${d.toFixed(3)}:offset=${offset.toFixed(3)}[${outV}]`,
            );
            filterLines.push(
              `[${prevA}][a${i}]acrossfade=d=${d.toFixed(3)}:c1=tri:c2=tri[${outA}]`,
            );

            accDur = offset + segDurations[i];
            prevV = outV;
            prevA = outA;
          }
        } else {
          let running = 0;
          for (let i = 0; i < segments.length; i++) {
            segOutStartSec[i] = running;
            running += segDurations[i];
          }
          const concatInputs = segments.map((_, idx) => `[v${idx}][a${idx}]`).join('');
          filterLines.push(
            `${concatInputs}concat=n=${segments.length}:v=1:a=1[vcat][acat]`,
          );
          if (job.fps && job.fps > 35) {
            filterLines.push(`[vcat]fps=30[vout]`);
          } else {
            filterLines.push(`[vcat]null[vout]`);
          }
        }

        const useAiDenoise =
          job.denoiseAudio &&
          job.denoiseEngine === 'AI_STUDIO' &&
          fs.existsSync(this.denoiseScriptPath);

        // Collect segment SFX cues
        const sfxInputs: Array<{ path: string; delayMs: number; volume: number }> = [];
        for (let i = 0; i < segments.length; i++) {
          const sfx = segments[i].sfx;
          if (!sfx || sfx === 'none') continue;
          const sfxPath = path.join(this.storage.assetsDir, 'sfx', `${sfx}.wav`);
          if (fs.existsSync(sfxPath)) {
            sfxInputs.push({
              path: sfxPath,
              delayMs: Math.max(0, Math.round(segOutStartSec[i] * 1000)),
              volume: Math.min(1, Math.max(0.1, segments[i].sfxVolume ?? 0.45)),
            });
          }
        }

        const audioFilters = this.audioFilter.buildMasterAudioChain({
          denoiseAudio: job.denoiseAudio,
          normalizeAudio: job.normalizeAudio,
          audioProfile: job.audioProfile,
          useAiDenoise,
        });

        const needsAudioMix = sfxInputs.length > 0 || activeV2.length > 0;
        const baseAudioPad = needsAudioMix ? 'abase' : 'aout';
        if (audioFilters.length > 0) {
          filterLines.push(`[acat]${audioFilters.join(',')}[${baseAudioPad}]`);
          audioAlreadyFiltered = true;
        } else {
          filterLines.push(`[acat]anull[${baseAudioPad}]`);
        }

        if (needsAudioMix) {
          const mixPads = [`[${baseAudioPad}]`];
          sfxInputs.forEach((sItem, k) => {
            const inIdx = 1 + k;
            filterLines.push(
              `[${inIdx}:a]aresample=48000,volume=${sItem.volume.toFixed(2)},adelay=${sItem.delayMs}|${sItem.delayMs}[sfx${k}]`,
            );
            mixPads.push(`[sfx${k}]`);
          });
          activeV2.forEach((v2Seg, k) => {
            const s = v2Seg.startSec.toFixed(3);
            const e = v2Seg.endSec.toFixed(3);
            const v2DelayMs = Math.max(
              0,
              Math.round((v2Seg.v2StartSec ?? v2Seg.startSec) * 1000),
            );
            filterLines.push(
              `[0:a]atrim=start=${s}:end=${e},asetpts=PTS-STARTPTS,aresample=48000,adelay=${v2DelayMs}|${v2DelayMs}[v2a_${k}]`,
            );
            mixPads.push(`[v2a_${k}]`);
          });
          filterLines.push(
            `${mixPads.join('')}amix=inputs=${mixPads.length}:duration=first:dropout_transition=0:normalize=0[aout]`,
          );
        }

        // Apply optional on-screen Callout banners (Abone Ol, ÖSYM Tuzağı, +1 Net, Pratik İpucu)
        const calloutSegments = segments
          .map((seg, idx) => ({
            seg,
            start: segOutStartSec[idx],
            end:
              segOutStartSec[idx] +
              Math.min(segDurations[idx], Math.max(1.0, seg.calloutDuration ?? 4.5)),
          }))
          .filter((item) => item.seg.callout && item.seg.callout !== 'none');

        let finalVideoPad = 'vout';

        // Composite any dragged V2 overlay clips ON TOP of V1 (top layer wins!)
        if (activeV2.length > 0) {
          let curV = finalVideoPad;
          activeV2.forEach((v2Seg, k) => {
            const s = v2Seg.startSec.toFixed(3);
            const e = v2Seg.endSec.toFixed(3);
            const dur = Math.max(0.1, v2Seg.endSec - v2Seg.startSec);
            const ovStart = Math.max(0, v2Seg.v2StartSec ?? v2Seg.startSec);
            const ovEnd = ovStart + dur;
            const nextV = `v2ov_${k}`;
            filterLines.push(
              `[0:v]trim=start=${s}:end=${e},setpts=PTS-STARTPTS+${ovStart.toFixed(3)}/TB,fps=30,format=yuv420p[v2src_${k}]`,
              `[${curV}][v2src_${k}]overlay=0:0:eof_action=pass:enable='between(t,${ovStart.toFixed(3)},${ovEnd.toFixed(3)})'[${nextV}]`,
            );
            curV = nextV;
          });
          finalVideoPad = curV;
        }

        if (calloutSegments.length > 0) {
          const fontPath = fs.existsSync('/System/Library/Fonts/Supplemental/Arial Bold.ttf')
            ? '/System/Library/Fonts/Supplemental/Arial Bold.ttf'
            : '/System/Library/Fonts/Helvetica.ttc';
          const escFont = fontPath.replace(/:/g, '\\:').replace(/'/g, "\\'");

          const calloutMeta: Record<
            Exclude<CalloutType, 'none'>,
            { bg: string; defaultText: string }
          > = {
            subscribe: { bg: '0xdc2626@0.92', defaultText: 'ABONE OL & BEGEN' },
            trap: { bg: '0xd97706@0.94', defaultText: 'OSYM TUZAGINA DIKKAT!' },
            plus1net: { bg: '0x2563eb@0.92', defaultText: '+1 NET GARANTI KURAL' },
            tip: { bg: '0x059669@0.92', defaultText: 'PRATIK COZUM IPUCU' },
          };

          const drawChain: string[] = [];
          for (const item of calloutSegments) {
            const cType = item.seg.callout as Exclude<CalloutType, 'none'>;
            const cfg = calloutMeta[cType] || calloutMeta.tip;
            const rawText = (item.seg.calloutText?.trim() || cfg.defaultText).toUpperCase();
            const safeText = rawText
              .replace(/\\/g, '\\\\')
              .replace(/:/g, '\\:')
              .replace(/'/g, "\\'");
            const s = item.start;
            const e = Math.max(s + 1.0, item.end);
            const animD = 0.4;
            const sInEnd = (s + animD).toFixed(2);
            const sOutStart = (e - animD).toFixed(2);
            const en = `between(t,${s.toFixed(2)},${e.toFixed(2)})`;
            // Smooth slide-in from left (0.4s), hold at x=48, smooth slide-out to left (0.4s)
            const xExpr = `if(lt(t,${sInEnd}),-text_w+(text_w+48)*(t-${s.toFixed(2)})/${animD},if(gt(t,${sOutStart}),48-(text_w+48)*(t-${sOutStart})/${animD},48))`;
            drawChain.push(
              `drawtext=fontfile='${escFont}':text='${safeText}':fontcolor=white:fontsize=30:box=1:boxcolor=${cfg.bg}:boxborderw=18:x='${xExpr}':y=h-104:shadowcolor=black@0.5:shadowx=2:shadowy=2:enable='${en}'`,
            );
          }
          filterLines.push(`[${finalVideoPad}]${drawChain.join(',')}[vcall]`);
          finalVideoPad = 'vcall';
        }

        fs.writeFileSync(tmpFilterPath, filterLines.join(';\n'), 'utf-8');

        // Apple Silicon ARM64 NEON üzerinde libx264 CRF-19 veryfast:
        // Hareketsiz soru kağıdında sıfır israf (~83 MB -> ~12 MB), SSIM 0.998+ görsel kayıpsız netlik ve ~8x hız!
        const videoEncArgs = [
          '-c:v',
          'libx264',
          '-preset',
          'veryfast',
          '-crf',
          '19',
          '-profile:v',
          'high',
          '-pix_fmt',
          'yuv420p',
        ];

        const ffArgs = [
          '-y',
          '-i',
          job.rawPath,
          ...sfxInputs.flatMap((sItem) => ['-i', sItem.path]),
          '-/filter_complex',
          tmpFilterPath,
          '-map',
          `[${finalVideoPad}]`,
          '-map',
          '[aout]',
          ...videoEncArgs,
          '-c:a',
          'aac',
          '-b:a',
          '192k',
          '-movflags',
          '+faststart',
          tempCutPath,
        ];

        const renderStart = Date.now();
        await this.runCommand(
          this.ffmpegBin,
          ffArgs,
          'ffmpeg-timeline-render',
          (pct) => {
            const mapped = Math.round(12 + pct * (job.outputTiktok ? 0.58 : 0.84));
            void this.prisma.videoJob.update({
              where: { id: jobId },
              data: { progress: mapped },
            });
          },
          expectedOutSec,
        );

        await this.jobLogger.log({
          jobId,
          step: 'FFMPEG_TIMELINE_RENDER',
          message: `Tek geçişli FFmpeg render + ses temizliği tamamlandı (${segments.length} blok, libx264 CRF-19 akıllı sıkıştırma)`,
          durationMs: Date.now() - renderStart,
          command: `${this.ffmpegBin} ${ffArgs.join(' ')}`,
          exitCode: 0,
          meta: {
            keptSegments: segments.length,
            targetKbps,
            outputMb: this.jobLogger.getFileSizeMb(tempCutPath),
          },
        });
      } else {
        const editExpr = job.useMotionDetection
          ? `(or audio:${job.silenceThreshold} motion:${job.motionThreshold})`
          : `audio:${job.silenceThreshold}`;

        const aeCodecArgs = isMac
          ? ['--video-codec', 'h264_videotoolbox', '--video-bitrate', `${targetKbps}k`]
          : ['--video-codec', 'libx264'];

        const aeArgs = [
          job.rawPath,
          '--edit',
          editExpr,
          '--margin',
          `${job.marginSec}sec`,
          '--no-seek',
          ...aeCodecArgs,
          '--output',
          tempCutPath,
          '--no-open',
        ];

        if (job.editMode === 'SPEED_SILENCE') {
          aeArgs.push('--when-silent', `speed:${job.silentSpeed}`);
        }

        await this.runCommand(this.autoEditorBin, aeArgs, 'auto-editor');
      }

      // Step 2: AI Studio Audio Denoise (DeepFilterNet3 / Spectral AI) OR FFmpeg fallback
      if (!audioAlreadyFiltered && (job.denoiseAudio || job.normalizeAudio)) {
        const useAiDenoise =
          job.denoiseAudio &&
          job.denoiseEngine === 'AI_STUDIO' &&
          fs.existsSync(this.denoiseScriptPath);

        if (useAiDenoise) {
          await this.prisma.videoJob.update({
            where: { id: jobId },
            data: {
              progress: 58,
              currentStep: 'AI Stüdyo ses temizliği uygulanıyor...',
            },
          });
          const aiAudioStart = Date.now();
          const tmpAiWav = this.storage.getProcessedPath(`tmp_ai_audio_${jobId}.wav`);
          try {
            const { stdout } = await this.runCommand(
              this.pythonBin,
              [this.denoiseScriptPath, workingPath, tmpAiWav],
              'ai-denoise',
            );
            const aiRes = JSON.parse(stdout.trim()) as { engine?: string };
            const postFilters = [
              'highpass=f=85',
              'equalizer=f=220:t=q:w=1.2:g=1.8',
              'equalizer=f=3200:t=q:w=1.5:g=2.2',
              ...(job.normalizeAudio ? ['loudnorm=I=-14:TP=-1.5:LRA=11'] : []),
            ];
            const muxArgs = [
              '-y',
              '-i',
              workingPath,
              '-i',
              tmpAiWav,
              '-map',
              '0:v:0',
              '-map',
              '1:a:0',
              '-c:v',
              'copy',
              '-af',
              postFilters.join(','),
              '-c:a',
              'aac',
              '-b:a',
              '192k',
              '-movflags',
              '+faststart',
              tempAudioPath,
            ];
            await this.runCommand(this.ffmpegBin, muxArgs, 'ffmpeg-ai-audio-mux');
            await this.jobLogger.log({
              jobId,
              step: 'AI_STUDIO_AUDIO',
              message: `AI Stüdyo ses temizliği tamamlandı (${aiRes.engine || 'AI'} + stüdyo EQ)`,
              durationMs: Date.now() - aiAudioStart,
              command: `python3 denoise_ai.py <cut> <wav>`,
              exitCode: 0,
            });
            workingPath = tempAudioPath;
          } catch (aiAudioErr) {
            this.logger.warn(`AI denoise failed, falling back to FFmpeg: ${(aiAudioErr as Error).message}`);
            await this.jobLogger.log({
              jobId,
              level: 'WARN',
              step: 'AI_STUDIO_AUDIO',
              message: `AI ses temizliği atlandı (FFmpeg yedeğine geçildi): ${(aiAudioErr as Error).message.slice(0, 140)}`,
              durationMs: Date.now() - aiAudioStart,
            });
          } finally {
            this.storage.deleteFileIfExists(tmpAiWav);
          }
        }

        if (workingPath !== tempAudioPath) {
          await this.prisma.videoJob.update({
            where: { id: jobId },
            data: {
              progress: 58,
              currentStep: 'Ses temizleniyor ve dengeleniyor...',
            },
          });

          const audioFilters = this.audioFilter.buildMasterAudioChain({
            denoiseAudio: job.denoiseAudio,
            normalizeAudio: job.normalizeAudio,
            audioProfile: job.audioProfile,
            useAiDenoise: false,
          });

          const audioStart = Date.now();
          const audioArgs = [
            '-y',
            '-fflags',
            '+genpts',
            '-i',
            workingPath,
            '-c:v',
            'copy',
            '-af',
            audioFilters.join(','),
            '-c:a',
            'aac',
            '-b:a',
            '192k',
            '-movflags',
            '+faststart',
            tempAudioPath,
          ];
          await this.runCommand(this.ffmpegBin, audioArgs, 'ffmpeg-audio');
          await this.jobLogger.log({
            jobId,
            step: 'FFMPEG_AUDIO',
            message: `Ses temizleme/dengeleme tamamlandı (${audioFilters.join(', ')})`,
            durationMs: Date.now() - audioStart,
            command: `${this.ffmpegBin} ${audioArgs.join(' ')}`,
            exitCode: 0,
          });
          workingPath = tempAudioPath;
        }
      }

      let youtubePath: string | null = null;
      let youtubeDurationSec: number | null = null;
      let tiktokPath: string | null = null;
      let tiktokDurationSec: number | null = null;

      // Step 3: YouTube 16:9 export (with optional bottom-right logo + Intro/Outro + Chained Workspace Clips)
      if (job.outputYoutube) {
        const ytLogoPath = path.join(this.storage.assetsDir, 'channel_logo.png');
        const introPath = path.join(this.storage.assetsDir, 'channel_intro.mp4');
        const outroPath = path.join(this.storage.assetsDir, 'channel_outro.mp4');
        const applyYtLogo = Boolean(job.useChannelLogo && fs.existsSync(ytLogoPath));
        const applyIntro = Boolean(job.useIntro && fs.existsSync(introPath));
        const applyOutro = Boolean(job.useOutro && fs.existsSync(outroPath));

        // Resolve chained Media Bin clips attached to this job
        const binDir = path.join(this.storage.assetsDir, 'bin');
        const binIdxPath = path.join(binDir, 'bin_index.json');
        let binItems: Array<{ id: string; filename: string }> = [];
        if (fs.existsSync(binIdxPath)) {
          try {
            binItems = JSON.parse(fs.readFileSync(binIdxPath, 'utf-8'));
          } catch {
            binItems = [];
          }
        }
        let chainedClips: Array<{
          id: string;
          binId: string;
          name: string;
          position: 'BEFORE' | 'AFTER';
          trimSec?: number;
        }> = [];
        if (job.extraClipsJson) {
          try {
            chainedClips = JSON.parse(job.extraClipsJson);
          } catch {
            chainedClips = [];
          }
        }
        const resolveBinClipPath = (binId: string): string | null => {
          const item = binItems.find((b) => b.id === binId);
          if (!item) return null;
          const fp = path.join(binDir, item.filename);
          return fs.existsSync(fp) ? fp : null;
        };
        const beforeClips = chainedClips
          .filter((c) => c.position === 'BEFORE')
          .map((c) => ({ ...c, path: resolveBinClipPath(c.binId) }))
          .filter((c): c is typeof c & { path: string } => Boolean(c.path));
        const afterClips = chainedClips
          .filter((c) => c.position === 'AFTER')
          .map((c) => ({ ...c, path: resolveBinClipPath(c.binId) }))
          .filter((c): c is typeof c & { path: string } => Boolean(c.path));

        const hasChained = beforeClips.length > 0 || afterClips.length > 0;
        const needsReencode = applyYtLogo || applyIntro || applyOutro || hasChained;

        await this.prisma.videoJob.update({
          where: { id: jobId },
          data: {
            progress: 65,
            currentStep:
              hasChained || applyIntro || applyOutro
                ? 'YouTube (16:9) çoklu klip zinciri birleştiriliyor...'
                : applyYtLogo
                  ? 'YouTube (16:9) çıktısına kanal logosu ekleniyor...'
                  : 'YouTube (16:9) çıktısı hazırlanıyor...',
          },
        });

        const ytStart = Date.now();
        youtubePath = this.storage.getProcessedPath(`yt_${jobId}.mp4`);
        const ytVideoEncArgs = [
          '-c:v',
          'libx264',
          '-preset',
          'veryfast',
          '-crf',
          '19',
          '-profile:v',
          'high',
          '-pix_fmt',
          'yuv420p',
        ];

        let ytArgs: string[];
        if (!needsReencode) {
          ytArgs = [
            '-y',
            '-i',
            workingPath,
            '-c',
            'copy',
            '-movflags',
            '+faststart',
            youtubePath,
          ];
        } else if (!applyIntro && !applyOutro && !hasChained && applyYtLogo) {
          ytArgs = [
            '-y',
            '-i',
            workingPath,
            '-i',
            ytLogoPath,
            '-filter_complex',
            `[1:v]scale=130:-1,format=rgba,colorchannelmixer=aa=0.88[ylogo];[0:v][ylogo]overlay=W-w-32:H-h-32[vout]`,
            '-map',
            '[vout]',
            '-map',
            '0:a?',
            ...ytVideoEncArgs,
            '-c:a',
            'copy',
            '-movflags',
            '+faststart',
            youtubePath,
          ];
        } else {
          // Stitch Intro + Main (+ optional logo) + Outro normalized to 1920x1080 30fps stereo 48kHz
          const probeHasAudio = async (fp: string): Promise<boolean> => {
            try {
              const { stdout } = await this.runCommand(
                this.ffprobeBin,
                [
                  '-v', 'error',
                  '-select_streams', 'a',
                  '-show_entries', 'stream=codec_type',
                  '-of', 'default=noprint_wrappers=1:nokey=1',
                  fp,
                ],
                'ffprobe-audio',
              );
              return stdout.trim().length > 0;
            } catch {
              return false;
            }
          };

          const inputs: string[] = [];
          const fc: string[] = [];
          const concatPads: string[] = [];
          let nextIdx = 0;

          const addClipNormalized = async (
            fp: string,
            tag: string,
            withLogo: boolean,
            logoIdx?: number,
            trimSec?: number,
          ) => {
            const idx = nextIdx++;
            if (trimSec && trimSec > 0.5) {
              inputs.push('-t', trimSec.toFixed(3));
            }
            inputs.push('-i', fp);
            const hasA = await probeHasAudio(fp);
            const rawDur = (await this.probeDuration(fp)) || 3;
            const dur = trimSec && trimSec > 0.5 ? Math.min(rawDur, trimSec) : rawDur;
            const vBase = `${tag}vb`;
            fc.push(
              `[${idx}:v]scale=1920:1080:force_original_aspect_ratio=decrease,pad=1920:1080:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=30,format=yuv420p[${vBase}]`,
            );
            if (withLogo && logoIdx !== undefined) {
              fc.push(
                `[${logoIdx}:v]scale=130:-1,format=rgba,colorchannelmixer=aa=0.88[ylogo]`,
                `[${vBase}][ylogo]overlay=W-w-32:H-h-32[${tag}v]`,
              );
            } else {
              fc.push(`[${vBase}]null[${tag}v]`);
            }
            if (hasA) {
              fc.push(
                `[${idx}:a]aresample=48000,aformat=channel_layouts=stereo[${tag}a]`,
              );
            } else {
              fc.push(
                `anullsrc=channel_layout=stereo:sample_rate=48000,atrim=0:${dur.toFixed(3)}[${tag}a]`,
              );
            }
            concatPads.push(`[${tag}v][${tag}a]`);
          };

          let mediaTrimMeta: { introTrimSec?: number; outroTrimSec?: number } = {};
          const metaPath = path.join(this.storage.assetsDir, 'media_meta.json');
          if (fs.existsSync(metaPath)) {
            try {
              mediaTrimMeta = JSON.parse(fs.readFileSync(metaPath, 'utf-8'));
            } catch {
              mediaTrimMeta = {};
            }
          }

          let logoInputIdx: number | undefined;
          if (applyYtLogo) {
            logoInputIdx = nextIdx++;
            inputs.push('-i', ytLogoPath);
          }
          if (applyIntro) {
            await addClipNormalized(
              introPath,
              'in',
              false,
              undefined,
              mediaTrimMeta.introTrimSec,
            );
          }
          for (let b = 0; b < beforeClips.length; b++) {
            await addClipNormalized(
              beforeClips[b].path,
              `pre${b}`,
              false,
              undefined,
              beforeClips[b].trimSec,
            );
          }
          await addClipNormalized(workingPath, 'main', applyYtLogo, logoInputIdx);
          for (let a = 0; a < afterClips.length; a++) {
            await addClipNormalized(
              afterClips[a].path,
              `post${a}`,
              false,
              undefined,
              afterClips[a].trimSec,
            );
          }
          if (applyOutro) {
            await addClipNormalized(
              outroPath,
              'out',
              false,
              undefined,
              mediaTrimMeta.outroTrimSec,
            );
          }

          fc.push(
            `${concatPads.join('')}concat=n=${concatPads.length}:v=1:a=1[vout][aout]`,
          );

          ytArgs = [
            '-y',
            ...inputs,
            '-filter_complex',
            fc.join(';'),
            '-map',
            '[vout]',
            '-map',
            '[aout]',
            ...ytVideoEncArgs,
            '-c:a',
            'aac',
            '-b:a',
            '192k',
            '-movflags',
            '+faststart',
            youtubePath,
          ];
        }

        const workingDur = needsReencode
          ? (await this.probeDuration(workingPath)) ?? undefined
          : undefined;
        await this.runCommand(
          this.ffmpegBin,
          ytArgs,
          'ffmpeg-youtube',
          needsReencode
            ? (pct) => {
                const mapped = Math.round(65 + pct * (job.outputTiktok ? 0.08 : 0.3));
                void this.prisma.videoJob.update({
                  where: { id: jobId },
                  data: { progress: mapped },
                });
              }
            : undefined,
          workingDur,
        );
        youtubeDurationSec = await this.probeDuration(youtubePath);
        const ytExtras = [
          applyIntro ? 'Intro' : null,
          applyOutro ? 'Outro' : null,
          applyYtLogo ? 'Logo' : null,
        ].filter(Boolean);
        await this.jobLogger.log({
          jobId,
          step: 'FFMPEG_YOUTUBE',
          message:
            ytExtras.length > 0
              ? `YouTube 16:9 çıktısı (${ytExtras.join(' + ')}) hazır (${youtubeDurationSec?.toFixed(1) ?? '?'} sn)`
              : `YouTube 16:9 çıktısı hazır (${youtubeDurationSec?.toFixed(1) ?? '?'} sn)`,
          durationMs: Date.now() - ytStart,
          command: `${this.ffmpegBin} ${ytArgs.join(' ')}`,
          exitCode: 0,
          meta: {
            applyYtLogo,
            applyIntro,
            applyOutro,
            durationSec: youtubeDurationSec,
            outputMb: this.jobLogger.getFileSizeMb(youtubePath),
          },
        });
      }

      // Step 4: TikTok / Reels 9:16 vertical export (+ optional Karaoke Turkish Subtitles)
      if (job.outputTiktok) {
        let assFilterSuffix = '';
        if (job.burnSubtitles) {
          const subStart = Date.now();
          let builtFromEdited = false;

          // Fast path: use user-edited subtitlesJson remapped to approved timeline (0.01s instead of 27s!)
          if (job.subtitlesJson && job.timelineJson) {
            try {
              const captions = JSON.parse(job.subtitlesJson) as SubtitleCaption[];
              const tlSegs = JSON.parse(job.timelineJson) as TimelineSegment[];
              if (captions.length > 0 && tlSegs.length > 0) {
                const count = this.writeRemappedAssFromCaptions(
                  captions,
                  tlSegs,
                  tmpAssPath,
                  job.silentSpeed || 4,
                  job.subtitleTheme || 'HORMOZI',
                  job.subtitlePosition || 'BOTTOM',
                );
                if (count > 0 && fs.existsSync(tmpAssPath)) {
                  const escapedAss = tmpAssPath
                    .replace(/\\/g, '/')
                    .replace(/:/g, '\\:')
                    .replace(/'/g, "\\'");
                  assFilterSuffix = `,ass='${escapedAss}'`;
                  builtFromEdited = true;
                  await this.jobLogger.log({
                    jobId,
                    step: 'WHISPER_SUBTITLES',
                    message: `Düzenlenen altyazılar anında senkronize edildi (${count} satır, 0s yeniden tarama)`,
                    durationMs: Date.now() - subStart,
                    exitCode: 0,
                  });
                }
              }
            } catch {
              // fallback to whisper script
            }
          }

          if (!builtFromEdited && fs.existsSync(this.subtitleScriptPath)) {
            await this.prisma.videoJob.update({
              where: { id: jobId },
              data: {
                progress: 72,
                currentStep: 'TikTok için Türkçe karaoke altyazı üretiliyor...',
              },
            });

            try {
              const { stdout } = await this.runCommand(
                this.pythonBin,
                [this.subtitleScriptPath, workingPath, tmpAssPath, 'base'],
                'whisper-subtitles',
              );
              const subRes = JSON.parse(stdout.trim()) as {
                wordCount?: number;
                captionGroups?: number;
              };
              if (fs.existsSync(tmpAssPath) && (subRes.captionGroups || 0) > 0) {
                const escapedAss = tmpAssPath
                  .replace(/\\/g, '/')
                  .replace(/:/g, '\\:')
                  .replace(/'/g, "\\'");
                assFilterSuffix = `,ass='${escapedAss}'`;
              }
              await this.jobLogger.log({
                jobId,
                step: 'WHISPER_SUBTITLES',
                message: `Türkçe karaoke altyazı üretildi (${subRes.captionGroups ?? 0} satır, ${subRes.wordCount ?? 0} kelime)`,
                durationMs: Date.now() - subStart,
                command: `python3 generate_subtitles.py <cut> <out.ass> base`,
                exitCode: 0,
              });
            } catch (subErr) {
              this.logger.warn(`Subtitle generation skipped: ${(subErr as Error).message}`);
              await this.jobLogger.log({
                jobId,
                level: 'WARN',
                step: 'WHISPER_SUBTITLES',
                message: `Altyazı atlandı: ${(subErr as Error).message.slice(0, 180)}`,
                durationMs: Date.now() - subStart,
              });
            }
          }
        }

        await this.prisma.videoJob.update({
          where: { id: jobId },
          data: {
            progress: 82,
            currentStep: 'TikTok / Shorts (9:16) dikey format hazırlanıyor...',
          },
        });

        tiktokPath = this.storage.getProcessedPath(`tt_${jobId}.mp4`);

        const ttLogoPath = path.join(this.storage.assetsDir, 'channel_logo.png');
        const ttIntroPath = path.join(this.storage.assetsDir, 'channel_intro.mp4');
        const ttOutroPath = path.join(this.storage.assetsDir, 'channel_outro.mp4');
        const applyTtLogo = Boolean(
          job.useChannelLogo && fs.existsSync(ttLogoPath),
        );
        const applyTtIntro = Boolean(job.useIntro && fs.existsSync(ttIntroPath));
        const applyTtOutro = Boolean(job.useOutro && fs.existsSync(ttOutroPath));

        // Resolve chained Media Bin clips (BEFORE / AFTER) for 9:16 TikTok/Reels export too!
        const ttBinDir = path.join(this.storage.assetsDir, 'bin');
        const ttBinIdxPath = path.join(ttBinDir, 'bin_index.json');
        let ttBinItems: Array<{ id: string; filename: string }> = [];
        if (fs.existsSync(ttBinIdxPath)) {
          try {
            ttBinItems = JSON.parse(fs.readFileSync(ttBinIdxPath, 'utf-8'));
          } catch {
            ttBinItems = [];
          }
        }
        let ttChained: Array<{
          id: string;
          binId: string;
          name: string;
          position: 'BEFORE' | 'AFTER';
          trimSec?: number;
        }> = [];
        if (job.extraClipsJson) {
          try {
            ttChained = JSON.parse(job.extraClipsJson);
          } catch {
            ttChained = [];
          }
        }
        const resolveTtBinPath = (binId: string): string | null => {
          const item = ttBinItems.find((b) => b.id === binId);
          if (!item) return null;
          const fp = path.join(ttBinDir, item.filename);
          return fs.existsSync(fp) ? fp : null;
        };
        const ttBeforeClips = ttChained
          .filter((c) => c.position === 'BEFORE')
          .map((c) => ({ ...c, path: resolveTtBinPath(c.binId) }))
          .filter((c): c is typeof c & { path: string } => Boolean(c.path));
        const ttAfterClips = ttChained
          .filter((c) => c.position === 'AFTER')
          .map((c) => ({ ...c, path: resolveTtBinPath(c.binId) }))
          .filter((c): c is typeof c & { path: string } => Boolean(c.path));

        const hasTtExtras =
          applyTtIntro ||
          applyTtOutro ||
          ttBeforeClips.length > 0 ||
          ttAfterClips.length > 0;
        const hasHeaderText = Boolean(job.tiktokHeaderText && job.tiktokHeaderText.trim().length > 0);
        const hasSubtitles = assFilterSuffix.length > 0;
        const canDirectCopyVertical =
          isAlreadyVertical &&
          !applyTtLogo &&
          !hasHeaderText &&
          !hasSubtitles &&
          !hasTtExtras;

        const ttStart = Date.now();
        let ttArgs: string[];

        if (canDirectCopyVertical) {
          // Video zaten 9:16 dikey (ör. OBS 1080x1920) ve ek katman/klip yok → 0.2s kayıpsız kopya!
          ttArgs = [
            '-y',
            '-i',
            workingPath,
            '-c',
            'copy',
            '-movflags',
            '+faststart',
            tiktokPath,
          ];
        } else if (hasTtExtras) {
          // Intro + Before + Main (9:16 + altyazı/başlık/logo) + After + Outro tek geçişte 1080x1920 birleştirme
          const ttFps = Math.min(60, Math.max(24, Math.round(job.fps || srcInfo.fps || 30)));
          const probeHasAudioTt = async (fp: string): Promise<boolean> => {
            try {
              const { stdout } = await this.runCommand(
                this.ffprobeBin,
                [
                  '-v', 'error',
                  '-select_streams', 'a',
                  '-show_entries', 'stream=codec_type',
                  '-of', 'default=noprint_wrappers=1:nokey=1',
                  fp,
                ],
                'ffprobe-audio-tt',
              );
              return stdout.trim().length > 0;
            } catch {
              return false;
            }
          };

          let ttTrimMeta: { introTrimSec?: number; outroTrimSec?: number } = {};
          const ttMetaPath = path.join(this.storage.assetsDir, 'media_meta.json');
          if (fs.existsSync(ttMetaPath)) {
            try {
              ttTrimMeta = JSON.parse(fs.readFileSync(ttMetaPath, 'utf-8'));
            } catch {
              ttTrimMeta = {};
            }
          }

          const ttInputs: string[] = [];
          const ttFc: string[] = [];
          const ttConcatPads: string[] = [];
          let nextIdx = 0;

          let logoIdx: number | undefined;
          if (applyTtLogo) {
            logoIdx = nextIdx++;
            ttInputs.push('-i', ttLogoPath);
          }

          const addTtClip = async (
            fp: string,
            tag: string,
            isMain: boolean,
            trimSec?: number,
          ) => {
            const idx = nextIdx++;
            if (trimSec && trimSec > 0.5) {
              ttInputs.push('-t', trimSec.toFixed(3));
            }
            ttInputs.push('-i', fp);
            const hasA = await probeHasAudioTt(fp);
            const rawDur = (await this.probeDuration(fp)) || 3;
            const dur = trimSec && trimSec > 0.5 ? Math.min(rawDur, trimSec) : rawDur;

            if (isMain) {
              if (isAlreadyVertical) {
                let mainChain = `[${idx}:v]scale=1080:1920:force_original_aspect_ratio=decrease,pad=1080:1920:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=${ttFps},format=yuv420p`;
                if (hasHeaderText) {
                  const safeText = job.tiktokHeaderText!
                    .trim()
                    .replace(/\\/g, '\\\\')
                    .replace(/:/g, '\\:')
                    .replace(/'/g, "\\'");
                  mainChain += `,drawtext=text='${safeText}':fontcolor=white:fontsize=54:box=1:boxcolor=black@0.6:boxborderw=18:x=(w-text_w)/2:y=160`;
                }
                mainChain += `${assFilterSuffix}[${tag}vb]`;
                ttFc.push(mainChain);
              } else {
                ttFc.push(
                  `[${idx}:v]scale=135:240:force_original_aspect_ratio=increase,crop=135:240,boxblur=4:2,scale=1080:1920:flags=bilinear,eq=brightness=-0.18[${tag}bg]`,
                  `[${idx}:v]scale=1080:-2:force_original_aspect_ratio=decrease[${tag}fg]`,
                );
                let ov = `[${tag}bg][${tag}fg]overlay=(W-w)/2:(H-h)/2`;
                if (hasHeaderText) {
                  const safeText = job.tiktokHeaderText!
                    .trim()
                    .replace(/\\/g, '\\\\')
                    .replace(/:/g, '\\:')
                    .replace(/'/g, "\\'");
                  ov += `,drawtext=text='${safeText}':fontcolor=white:fontsize=54:box=1:boxcolor=black@0.6:boxborderw=18:x=(w-text_w)/2:y=160`;
                }
                ov += `${assFilterSuffix},fps=${ttFps},format=yuv420p[${tag}vb]`;
                ttFc.push(ov);
              }

              if (applyTtLogo && logoIdx !== undefined) {
                ttFc.push(
                  `[${logoIdx}:v]scale=150:-1,format=rgba,colorchannelmixer=aa=0.88[tlogo]`,
                  `[${tag}vb][tlogo]overlay=W-w-40:80[${tag}v]`,
                );
              } else {
                ttFc.push(`[${tag}vb]null[${tag}v]`);
              }
            } else {
              ttFc.push(
                `[${idx}:v]scale=1080:1920:force_original_aspect_ratio=decrease,pad=1080:1920:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=${ttFps},format=yuv420p[${tag}v]`,
              );
            }

            if (hasA) {
              ttFc.push(
                `[${idx}:a]aresample=48000,aformat=channel_layouts=stereo[${tag}a]`,
              );
            } else {
              ttFc.push(
                `anullsrc=channel_layout=stereo:sample_rate=48000,atrim=0:${dur.toFixed(3)}[${tag}a]`,
              );
            }
            ttConcatPads.push(`[${tag}v][${tag}a]`);
          };

          if (applyTtIntro) {
            await addTtClip(ttIntroPath, 'tin', false, ttTrimMeta.introTrimSec);
          }
          for (let b = 0; b < ttBeforeClips.length; b++) {
            await addTtClip(ttBeforeClips[b].path, `tpre${b}`, false, ttBeforeClips[b].trimSec);
          }
          await addTtClip(workingPath, 'tmain', true);
          for (let a = 0; a < ttAfterClips.length; a++) {
            await addTtClip(ttAfterClips[a].path, `tpost${a}`, false, ttAfterClips[a].trimSec);
          }
          if (applyTtOutro) {
            await addTtClip(ttOutroPath, 'tout', false, ttTrimMeta.outroTrimSec);
          }

          ttFc.push(
            `${ttConcatPads.join('')}concat=n=${ttConcatPads.length}:v=1:a=1[vout][aout]`,
          );

          const ffmpegVideoArgs = [
            '-c:v',
            'libx264',
            '-preset',
            'veryfast',
            '-crf',
            '19',
            '-profile:v',
            'high',
            '-pix_fmt',
            'yuv420p',
          ];

          ttArgs = [
            '-y',
            ...ttInputs,
            '-filter_complex',
            ttFc.join(';'),
            '-map',
            '[vout]',
            '-map',
            '[aout]',
            ...ffmpegVideoArgs,
            '-c:a',
            'aac',
            '-b:a',
            '192k',
            '-movflags',
            '+faststart',
            tiktokPath,
          ];
        } else {
          let filterComplex: string;
          if (isAlreadyVertical) {
            // Zaten dikey: bulanık arka plan (boxblur) olmadan doğrudan 1080x1920 üstüne altyazı/başlık/logo bas
            filterComplex = `[0:v]scale=1080:1920:force_original_aspect_ratio=decrease,pad=1080:1920:(ow-iw)/2:(oh-ih)/2,setsar=1`;
            if (hasHeaderText) {
              const safeText = job.tiktokHeaderText!
                .trim()
                .replace(/\\/g, '\\\\')
                .replace(/:/g, '\\:')
                .replace(/'/g, "\\'");
              filterComplex += `,drawtext=text='${safeText}':fontcolor=white:fontsize=54:box=1:boxcolor=black@0.6:boxborderw=18:x=(w-text_w)/2:y=160`;
            }
            filterComplex += `${assFilterSuffix}[vbase]`;
          } else {
            // Yatay (16:9) -> Dikey (9:16): ultra-hızlı bulanık arka plan + ortada keskin video
            filterComplex =
              '[0:v]scale=135:240:force_original_aspect_ratio=increase,crop=135:240,boxblur=4:2,scale=1080:1920:flags=bilinear,eq=brightness=-0.18[bg];' +
              '[0:v]scale=1080:-2:force_original_aspect_ratio=decrease[fg];' +
              `[bg][fg]overlay=(W-w)/2:(H-h)/2${assFilterSuffix}[vbase]`;

            if (hasHeaderText) {
              const safeText = job.tiktokHeaderText!
                .trim()
                .replace(/\\/g, '\\\\')
                .replace(/:/g, '\\:')
                .replace(/'/g, "\\'");
              filterComplex =
                '[0:v]scale=135:240:force_original_aspect_ratio=increase,crop=135:240,boxblur=4:2,scale=1080:1920:flags=bilinear,eq=brightness=-0.22[bg];' +
                '[0:v]scale=1080:-2:force_original_aspect_ratio=decrease[fg];' +
                `[bg][fg]overlay=(W-w)/2:(H-h)/2,drawtext=text='${safeText}':fontcolor=white:fontsize=54:box=1:boxcolor=black@0.6:boxborderw=18:x=(w-text_w)/2:y=160${assFilterSuffix}[vbase]`;
            }
          }

          if (applyTtLogo) {
            filterComplex +=
              ';[1:v]scale=150:-1,format=rgba,colorchannelmixer=aa=0.88[tlogo];[vbase][tlogo]overlay=W-w-40:80[vout]';
          } else {
            filterComplex += ';[vbase]null[vout]';
          }

          const ffmpegVideoArgs = [
            '-c:v',
            'libx264',
            '-preset',
            'veryfast',
            '-crf',
            '19',
            '-profile:v',
            'high',
            '-pix_fmt',
            'yuv420p',
          ];

          ttArgs = [
            '-y',
            '-i',
            workingPath,
            ...(applyTtLogo ? ['-i', ttLogoPath] : []),
            '-filter_complex',
            filterComplex,
            '-map',
            '[vout]',
            '-map',
            '0:a?',
            ...ffmpegVideoArgs,
            '-c:a',
            'copy',
            '-movflags',
            '+faststart',
            tiktokPath,
          ];
        }

        await this.runCommand(
          this.ffmpegBin,
          ttArgs,
          'ffmpeg-tiktok',
          (pct) => {
            const mapped = Math.round(75 + pct * 0.24);
            void this.prisma.videoJob.update({
              where: { id: jobId },
              data: { progress: mapped },
            });
          },
          youtubeDurationSec || job.rawDurationSec || undefined,
        );
        tiktokDurationSec = await this.probeDuration(tiktokPath);
        await this.jobLogger.log({
          jobId,
          step: 'FFMPEG_TIKTOK',
          message: `TikTok 9:16 çıktısı hazır (${tiktokDurationSec?.toFixed(1) ?? '?'} sn)`,
          durationMs: Date.now() - ttStart,
          command: `${this.ffmpegBin} ${ttArgs.join(' ')}`,
          exitCode: 0,
          meta: {
            durationSec: tiktokDurationSec,
            outputMb: this.jobLogger.getFileSizeMb(tiktokPath),
          },
        });
      }

      const processingMs = Date.now() - startedAt;

      await this.prisma.videoJob.update({
        where: { id: jobId },
        data: {
          status: 'COMPLETED',
          progress: 100,
          currentStep: 'Tamamlandı!',
          youtubePath,
          youtubeDurationSec,
          tiktokPath,
          tiktokDurationSec,
          processingMs,
        },
      });
      await this.jobLogger.log({
        jobId,
        step: 'COMPLETE',
        message: `Tüm kurgu işlemleri ${(processingMs / 1000).toFixed(2)} saniyede tamamlandı`,
        durationMs: processingMs,
        exitCode: 0,
      });
    } catch (err) {
      this.logger.error(`Job ${jobId} failed: ${(err as Error).message}`);
      await this.jobLogger.log({
        jobId,
        level: 'ERROR',
        step: 'ERROR',
        message: `Render başarısız: ${(err as Error).message.slice(0, 220)}`,
        exitCode: 1,
        stderrTail: (err as Error).message,
      });
      await this.prisma.videoJob.update({
        where: { id: jobId },
        data: {
          status: 'FAILED',
          currentStep: 'Hata oluştu',
          errorMessage: (err as Error).message,
        },
      });
    } finally {
      this.storage.deleteFileIfExists(tmpFilterPath);
      this.storage.deleteFileIfExists(tmpAssPath);
      this.storage.deleteFileIfExists(tempCutPath);
      this.storage.deleteFileIfExists(tempAudioPath);
    }
  }

  /**
   * Renders enabled per-question ShortClip ranges into individual 9:16 vertical MP4s
   * with time-shifted karaoke subtitles and optional channel logo.
   */
  async renderShortClips(
    jobId: string,
    clips: Array<{
      id: string;
      title: string;
      startSec: number;
      endSec: number;
      enabled: boolean;
      outputPath?: string | null;
      durationSec?: number | null;
      sizeMb?: number | null;
    }>,
  ) {
    const job = await this.prisma.videoJob.findUnique({ where: { id: jobId } });
    if (!job) throw new Error('Video işi bulunamadı');

    const startedAt = Date.now();
    const isMac = process.platform === 'darwin';
    const useCutMaster = Boolean(job.youtubePath && fs.existsSync(job.youtubePath));
    const srcPath = useCutMaster ? job.youtubePath! : job.rawPath;

    let timelineSegments: TimelineSegment[] = [];
    if (job.timelineJson) {
      try {
        timelineSegments = JSON.parse(job.timelineJson) as TimelineSegment[];
      } catch {
        timelineSegments = [];
      }
    }

    let captions: SubtitleCaption[] = [];
    if (job.subtitlesJson) {
      try {
        captions = JSON.parse(job.subtitlesJson) as SubtitleCaption[];
      } catch {
        captions = [];
      }
    }

    const kept = timelineSegments.filter(
      (s) => s.action !== 'CUT' && s.endSec - s.startSec >= 0.04,
    );
    const defaultSpeed = job.silentSpeed || 4;

    const mapRawToMaster = (rawT: number): number => {
      if (!useCutMaster || kept.length === 0) return rawT;
      let acc = 0;
      for (const seg of kept) {
        const spd =
          seg.action === 'SPEED' ? Math.max(1.1, seg.speed || defaultSpeed) : 1.0;
        const outDur = (seg.endSec - seg.startSec) / spd;
        if (rawT >= seg.startSec && rawT <= seg.endSec) {
          return acc + (rawT - seg.startSec) / spd;
        }
        if (rawT < seg.startSec) return acc;
        acc += outDur;
      }
      return acc;
    };

    const logoPath = path.join(this.storage.assetsDir, 'channel_logo.png');
    const applyLogo = Boolean(job.useChannelLogo && fs.existsSync(logoPath));
    const ffmpegVideoArgs = isMac
      ? ['-c:v', 'h264_videotoolbox', '-q:v', '65']
      : ['-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20'];

    const updatedClips = [...clips];
    const totalEnabled = updatedClips.filter(
      (c) => c.enabled && c.endSec - c.startSec >= 2,
    ).length;
    let renderedCount = 0;

    if (totalEnabled > 0) {
      await this.prisma.videoJob.update({
        where: { id: jobId },
        data: {
          progress: 2,
          currentStep: `Shorts hazırlanıyor (0/${totalEnabled})...`,
        },
      });
    }

    try {
      for (let i = 0; i < updatedClips.length; i++) {
        const clip = updatedClips[i];
        if (!clip.enabled || clip.endSec - clip.startSec < 2) continue;

        const clipOrder = renderedCount + 1;
        await this.prisma.videoJob.update({
          where: { id: jobId },
          data: {
            progress: Math.max(2, Math.round((renderedCount / totalEnabled) * 100)),
            currentStep: `Shorts üretiliyor (${clipOrder}/${totalEnabled}): ${clip.title}`,
          },
        });

      const outStart = Math.max(0, mapRawToMaster(clip.startSec));
      const outEnd = Math.max(outStart + 1, mapRawToMaster(clip.endSec));
      const outDur = outEnd - outStart;

      const clipOutPath = this.storage.getProcessedPath(
        `short_${jobId}_${i + 1}.mp4`,
      );
      const tmpClipAss = this.storage.getProcessedPath(
        `tmp_short_sub_${jobId}_${i + 1}.ass`,
      );

      let assSuffix = '';
      if (job.burnSubtitles && captions.length > 0) {
        // Build shifted captions for this clip (0-based timing)
        const clipCaptions: SubtitleCaption[] = [];
        for (const cap of captions) {
          if (cap.endSec < clip.startSec || cap.startSec > clip.endSec) continue;
          const cStart = Math.max(0, mapRawToMaster(cap.startSec) - outStart);
          const cEnd = Math.min(outDur, mapRawToMaster(cap.endSec) - outStart);
          if (cEnd - cStart >= 0.08) {
            clipCaptions.push({
              ...cap,
              startSec: cStart,
              endSec: cEnd,
            });
          }
        }
        if (clipCaptions.length > 0) {
          const identityTimeline: TimelineSegment[] = [
            {
              id: 'clip_full',
              startSec: 0,
              endSec: outDur + 1,
              action: 'KEEP',
              speed: 1,
              source: 'AUTO',
            },
          ];
          this.writeRemappedAssFromCaptions(
            clipCaptions,
            identityTimeline,
            tmpClipAss,
            1,
            job.subtitleTheme || 'HORMOZI',
            job.subtitlePosition || 'BOTTOM',
          );
          if (fs.existsSync(tmpClipAss)) {
            const escapedAss = tmpClipAss
              .replace(/\\/g, '/')
              .replace(/:/g, '\\:')
              .replace(/'/g, "\\'");
            assSuffix = `,ass='${escapedAss}'`;
          }
        }
      }

      let filterComplex =
        `[0:v]scale=135:240:force_original_aspect_ratio=increase,crop=135:240,boxblur=4:2,scale=1080:1920:flags=bilinear,eq=brightness=-0.18[bg];` +
        `[0:v]scale=1080:-2:force_original_aspect_ratio=decrease[fg];` +
        `[bg][fg]overlay=(W-w)/2:(H-h)/2${assSuffix}[vbase]`;

      if (applyLogo) {
        filterComplex +=
          ';[1:v]scale=150:-1,format=rgba,colorchannelmixer=aa=0.88[tlogo];[vbase][tlogo]overlay=W-w-40:80[vout]';
      } else {
        filterComplex += ';[vbase]null[vout]';
      }

      const args = [
        '-y',
        '-ss',
        outStart.toFixed(3),
        '-t',
        outDur.toFixed(3),
        '-i',
        srcPath,
        ...(applyLogo ? ['-i', logoPath] : []),
        '-filter_complex',
        filterComplex,
        '-map',
        '[vout]',
        '-map',
        '0:a?',
        ...ffmpegVideoArgs,
        '-c:a',
        'aac',
        '-b:a',
        '192k',
        '-movflags',
        '+faststart',
        clipOutPath,
      ];

      try {
        const baseDone = renderedCount;
        await this.runCommand(
          this.ffmpegBin,
          args,
          `ffmpeg-short-${i + 1}`,
          (pct) => {
            const overall = Math.min(
              99,
              Math.round(((baseDone + pct / 100) / Math.max(1, totalEnabled)) * 100),
            );
            void this.prisma.videoJob.update({
              where: { id: jobId },
              data: { progress: overall },
            });
          },
          outDur,
        );
        const dur = await this.probeDuration(clipOutPath);
        updatedClips[i] = {
          ...clip,
          outputPath: clipOutPath,
          durationSec: dur ? Number(dur.toFixed(1)) : Number(outDur.toFixed(1)),
          sizeMb: this.jobLogger.getFileSizeMb(clipOutPath),
        };
        renderedCount++;
      } finally {
        this.storage.deleteFileIfExists(tmpClipAss);
      }
      }
    } finally {
      await this.prisma.videoJob.update({
        where: { id: jobId },
        data: {
          shortsJson: JSON.stringify(updatedClips),
          progress: 100,
          currentStep:
            job.status === 'COMPLETED'
              ? 'Tamamlandı!'
              : job.currentStep || 'Timeline hazır — onay bekleniyor',
        },
      });
    }

    await this.jobLogger.log({
      jobId,
      step: 'SHORTS_RENDER',
      message: `${renderedCount} adet soru bazlı 9:16 Shorts klibi üretildi (${useCutMaster ? 'kurgulu master' : 'ham video'})`,
      durationMs: Date.now() - startedAt,
      exitCode: 0,
      meta: { renderedCount, useCutMaster },
    });

    return updatedClips;
  }
}
