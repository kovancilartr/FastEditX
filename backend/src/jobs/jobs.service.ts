import { Injectable, NotFoundException, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';
import { JobLoggerService } from '../logging/job-logger.service';
import { TimelineSegment, VideoProcessorService } from '../video/video-processor.service';

export interface CreateJobOptions {
  title?: string;
  editMode?: string;
  silenceThreshold?: number;
  motionThreshold?: number;
  useMotionDetection?: boolean;
  silentSpeed?: number;
  marginSec?: number;
  marginBeforeSec?: number;
  marginAfterSec?: number;
  minSilenceSec?: number;
  normalizeAudio?: boolean;
  denoiseAudio?: boolean;
  denoiseEngine?: string;
  audioProfile?: string;
  removeFillers?: boolean;
  customFillerWords?: string;
  outputYoutube?: boolean;
  outputTiktok?: boolean;
  burnSubtitles?: boolean;
  subtitleTheme?: string;
  subtitlePosition?: string;
  useChannelLogo?: boolean;
  useIntro?: boolean;
  useOutro?: boolean;
  bgMusicFile?: string | null;
  bgMusicVolume?: number;
  bgMusicAutoDuck?: boolean;
  colorProfile?: string;
  tiktokHeaderText?: string;
  presetId?: string;
}

@Injectable()
export class JobsService implements OnModuleInit {
  private readonly queue: string[] = [];
  private isProcessingQueue = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
    private readonly processor: VideoProcessorService,
    private readonly jobLogger: JobLoggerService,
  ) {}

  async onModuleInit() {
    const pending = await this.prisma.videoJob.findMany({
      where: { status: { in: ['PENDING', 'PROCESSING'] } },
      orderBy: { createdAt: 'asc' },
    });
    for (const job of pending) {
      if (job.status === 'PROCESSING') {
        await this.prisma.videoJob.update({
          where: { id: job.id },
          data: { status: 'PENDING', progress: 0, currentStep: 'Sırada bekliyor...' },
        });
      }
      this.enqueue(job.id);
    }
  }

  private enqueue(jobId: string) {
    if (!this.queue.includes(jobId)) {
      this.queue.push(jobId);
    }
    void this.drainQueue();
  }

  private async drainQueue() {
    if (this.isProcessingQueue) return;
    this.isProcessingQueue = true;

    try {
      while (this.queue.length > 0) {
        const nextId = this.queue.shift();
        if (nextId) {
          await this.processor.processJob(nextId);
        }
      }
    } finally {
      this.isProcessingQueue = false;
    }
  }

  async createJob(file: Express.Multer.File, opts: CreateJobOptions) {
    const rawDurationSec = await this.processor.probeDuration(file.path);
    const cleanTitle =
      opts.title?.trim() ||
      file.originalname.replace(/\.[^/.]+$/, '') ||
      'Matematik Çözüm Videosu';

    const job = await this.prisma.videoJob.create({
      data: {
        title: cleanTitle,
        originalFilename: file.originalname,
        rawPath: file.path,
        rawSizeBytes: file.size,
        rawDurationSec,
        status: 'ANALYZING',
        progress: 10,
        currentStep: 'Video analiz ediliyor...',
        editMode: opts.editMode || 'SPEED_SILENCE',
        silenceThreshold: opts.silenceThreshold ?? 0.04,
        motionThreshold: opts.motionThreshold ?? 0.02,
        useMotionDetection: opts.useMotionDetection ?? true,
        silentSpeed: opts.silentSpeed ?? 4.0,
        marginSec: opts.marginSec ?? 0.2,
        marginBeforeSec: opts.marginBeforeSec ?? 0.15,
        marginAfterSec: opts.marginAfterSec ?? 0.25,
        minSilenceSec: opts.minSilenceSec ?? 0.4,
        normalizeAudio: opts.normalizeAudio ?? true,
        denoiseAudio: opts.denoiseAudio ?? true,
        denoiseEngine: opts.denoiseEngine || 'FFMPEG',
        audioProfile: opts.audioProfile || 'NATURAL',
        removeFillers: opts.removeFillers ?? false,
        customFillerWords: opts.customFillerWords || 'ııı, eee, şey, hani, yani, işte',
        outputYoutube: opts.outputYoutube ?? true,
        outputTiktok: opts.outputTiktok ?? true,
        burnSubtitles: opts.burnSubtitles ?? false,
        subtitleTheme: opts.subtitleTheme || 'HORMOZI',
        subtitlePosition: opts.subtitlePosition || 'BOTTOM',
        useChannelLogo: opts.useChannelLogo ?? false,
        useIntro: opts.useIntro ?? false,
        useOutro: opts.useOutro ?? false,
        bgMusicFile: opts.bgMusicFile || null,
        bgMusicVolume: opts.bgMusicVolume ?? 0.14,
        bgMusicAutoDuck: opts.bgMusicAutoDuck ?? true,
        colorProfile: opts.colorProfile || 'NATURAL',
        tiktokHeaderText: opts.tiktokHeaderText || null,
        presetId: opts.presetId || null,
      },
    });

    await this.jobLogger.log({
      jobId: job.id,
      step: 'UPLOAD',
      message: `Ham video yüklendi: ${file.originalname} (${(file.size / (1024 * 1024)).toFixed(1)} MB)`,
      meta: {
        rawDurationSec,
        editMode: job.editMode,
        silentSpeed: job.silentSpeed,
        marginSec: job.marginSec,
        outputYoutube: job.outputYoutube,
        outputTiktok: job.outputTiktok,
      },
    });

    // Run lightweight analysis asynchronously so UI gets immediate response & polls
    void this.processor.analyzeJob(job.id);
    return job;
  }

  async updateTimeline(id: string, segments: TimelineSegment[]) {
    await this.findOne(id);
    // Preserve user's custom drag-and-drop clip order!
    const valid = [...segments].filter((s) => s.endSec > s.startSec);

    return this.prisma.videoJob.update({
      where: { id },
      data: {
        timelineJson: JSON.stringify(valid),
      },
    });
  }

  async updateSubtitles(id: string, captions: any[]) {
    await this.findOne(id);
    return this.prisma.videoJob.update({
      where: { id },
      data: {
        subtitlesJson: JSON.stringify(captions || []),
      },
    });
  }

  async updateShorts(id: string, clips: any[]) {
    await this.findOne(id);
    return this.prisma.videoJob.update({
      where: { id },
      data: {
        shortsJson: JSON.stringify(clips || []),
      },
    });
  }

  async updateChainedClips(id: string, clips: any[]) {
    await this.findOne(id);
    return this.prisma.videoJob.update({
      where: { id },
      data: {
        extraClipsJson: JSON.stringify(clips || []),
      },
    });
  }

  async updateMarkers(id: string, markers: any[]) {
    await this.findOne(id);
    return this.prisma.videoJob.update({
      where: { id },
      data: {
        markersJson: JSON.stringify(markers || []),
      },
    });
  }

  async renderShorts(id: string, clips?: any[]) {
    const job = await this.findOne(id);
    let targetClips = clips;
    if (!targetClips || !Array.isArray(targetClips)) {
      targetClips = job.shortsJson ? JSON.parse(job.shortsJson) : [];
    }
    return this.processor.renderShortClips(id, targetClips || []);
  }

  async approveAndRender(id: string, segments?: TimelineSegment[]) {
    const job = await this.findOne(id);
    let timelineJson = job.timelineJson;
    if (segments && Array.isArray(segments)) {
      const valid = [...segments].filter((s) => s.endSec > s.startSec);
      timelineJson = JSON.stringify(valid);
    }

    const updated = await this.prisma.videoJob.update({
      where: { id },
      data: {
        timelineJson,
        status: 'PENDING',
        progress: 5,
        currentStep: 'Onaylandı, kurgu sırasına alındı...',
        errorMessage: null,
      },
    });
    await this.jobLogger.log({
      jobId: updated.id,
      step: 'APPROVE',
      message: `Kullanıcı timeline'ı onayladı (${segments?.length ?? 0} segment)`,
      meta: {
        manualEdits: segments?.filter((s) => s.source === 'MANUAL').length ?? 0,
      },
    });
    this.enqueue(updated.id);
    return updated;
  }

  async getDiagnosticReport(id: string) {
    const report = await this.jobLogger.buildDiagnosticReport(id);
    if (!report) throw new NotFoundException('Video işi bulunamadı');
    return report;
  }

  async getWaveform(id: string) {
    const job = await this.findOne(id);
    const peaks = await this.processor.getOrGenerateWaveform(job.id, job.rawPath);
    return { jobId: job.id, peaks };
  }

  async scanFillerWarnings(id: string, customWords?: string) {
    await this.findOne(id);
    return this.processor.scanFillerWarnings(id, customWords);
  }

  async reanalyzeJob(id: string) {
    await this.findOne(id);
    const updated = await this.prisma.videoJob.update({
      where: { id },
      data: {
        status: 'ANALYZING',
        progress: 10,
        currentStep: 'Yeniden analiz ediliyor...',
        errorMessage: null,
      },
    });
    void this.processor.analyzeJob(id);
    return updated;
  }

  async updateSettingsAndReanalyze(
    id: string,
    opts: CreateJobOptions & { skipReanalyze?: boolean },
  ) {
    const job = await this.findOne(id);
    const updated = await this.prisma.videoJob.update({
      where: { id },
      data: {
        editMode: opts.editMode ?? job.editMode,
        silenceThreshold: opts.silenceThreshold ?? job.silenceThreshold,
        motionThreshold: opts.motionThreshold ?? job.motionThreshold,
        useMotionDetection: opts.useMotionDetection ?? job.useMotionDetection,
        silentSpeed: opts.silentSpeed ?? job.silentSpeed,
        marginSec: opts.marginSec ?? job.marginSec,
        marginBeforeSec: opts.marginBeforeSec ?? job.marginBeforeSec,
        marginAfterSec: opts.marginAfterSec ?? job.marginAfterSec,
        minSilenceSec: opts.minSilenceSec ?? job.minSilenceSec,
        normalizeAudio: opts.normalizeAudio ?? job.normalizeAudio,
        denoiseAudio: opts.denoiseAudio ?? job.denoiseAudio,
        denoiseEngine: opts.denoiseEngine ?? job.denoiseEngine,
        audioProfile: opts.audioProfile ?? job.audioProfile,
        removeFillers: opts.removeFillers ?? job.removeFillers,
        customFillerWords:
          opts.customFillerWords !== undefined
            ? opts.customFillerWords
            : job.customFillerWords,
        outputYoutube: opts.outputYoutube ?? job.outputYoutube,
        outputTiktok: opts.outputTiktok ?? job.outputTiktok,
        burnSubtitles: opts.burnSubtitles ?? job.burnSubtitles,
        subtitleTheme: opts.subtitleTheme ?? job.subtitleTheme,
        subtitlePosition: opts.subtitlePosition ?? job.subtitlePosition,
        useChannelLogo: opts.useChannelLogo ?? job.useChannelLogo,
        useIntro: opts.useIntro ?? job.useIntro,
        useOutro: opts.useOutro ?? job.useOutro,
        bgMusicFile:
          opts.bgMusicFile !== undefined ? opts.bgMusicFile || null : job.bgMusicFile,
        bgMusicVolume: opts.bgMusicVolume ?? job.bgMusicVolume,
        bgMusicAutoDuck: opts.bgMusicAutoDuck ?? job.bgMusicAutoDuck,
        colorProfile: opts.colorProfile ?? job.colorProfile,
        tiktokHeaderText:
          opts.tiktokHeaderText !== undefined
            ? opts.tiktokHeaderText || null
            : job.tiktokHeaderText,
        ...(opts.skipReanalyze
          ? {}
          : {
              status: 'ANALYZING',
              progress: 10,
              currentStep: 'Yeni ayarlarla analiz ediliyor...',
              errorMessage: null,
            }),
      },
    });
    if (!opts.skipReanalyze) {
      void this.processor.analyzeJob(id);
    }
    return updated;
  }

  async findAll() {
    return this.prisma.videoJob.findMany({
      orderBy: { createdAt: 'desc' },
    });
  }

  async findOne(id: string) {
    const job = await this.prisma.videoJob.findUnique({ where: { id } });
    if (!job) throw new NotFoundException('Video işi bulunamadı');
    return job;
  }

  async retryJob(id: string) {
    const job = await this.findOne(id);
    const updated = await this.prisma.videoJob.update({
      where: { id: job.id },
      data: {
        status: 'PENDING',
        progress: 0,
        currentStep: 'Tekrar sıraya alındı...',
        errorMessage: null,
      },
    });
    await this.jobLogger.log({
      jobId: updated.id,
      step: 'RETRY',
      message: 'Kullanıcı işi tekrar sıraya aldı',
    });
    this.enqueue(updated.id);
    return updated;
  }

  async remove(id: string) {
    const job = await this.findOne(id);
    this.storage.deleteFileIfExists(job.rawPath);
    this.storage.deleteFileIfExists(job.youtubePath);
    this.storage.deleteFileIfExists(job.tiktokPath);
    this.storage.deleteFileIfExists(
      this.storage.getProcessedPath(`wf_${job.id}.json`),
    );
    await this.prisma.videoJob.delete({ where: { id } });
    return { deleted: true, id };
  }
}
