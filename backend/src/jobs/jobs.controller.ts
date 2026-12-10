import {
  BadRequestException,
  Body,
  Controller,
  Delete,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  Put,
  Query,
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import * as path from 'path';
import * as fs from 'fs';
import type { Response } from 'express';
import { JobsService } from './jobs.service';
import { AiStudioService } from './ai-studio.service';
import { StorageService } from '../storage/storage.service';
import { VideoProcessorService } from '../video/video-processor.service';

@Controller('jobs')
export class JobsController {
  constructor(
    private readonly jobsService: JobsService,
    private readonly aiStudio: AiStudioService,
    private readonly storage: StorageService,
    private readonly processor: VideoProcessorService,
  ) {}

  @Get('ai/status')
  getAiStatus() {
    return this.aiStudio.getOllamaStatus();
  }

  @Post()
  @UseInterceptors(
    FileInterceptor('video', {
      storage: diskStorage({
        destination: (_req, _file, cb) => {
          const configured = process.env.STORAGE_DIR || '../storage';
          const base = path.isAbsolute(configured)
            ? configured
            : path.resolve(process.cwd(), configured);
          const rawDir = path.join(base, 'raw');
          if (!fs.existsSync(rawDir)) fs.mkdirSync(rawDir, { recursive: true });
          cb(null, rawDir);
        },
        filename: (_req, file, cb) => {
          const ext = path.extname(file.originalname) || '.mp4';
          cb(null, `raw_${Date.now()}_${Math.random().toString(36).slice(2, 7)}${ext}`);
        },
      }),
      limits: { fileSize: 2 * 1024 * 1024 * 1024 }, // 2 GB
    }),
  )
  async uploadAndCreate(
    @UploadedFile() file: Express.Multer.File,
    @Body() body: Record<string, string>,
  ) {
    if (!file) {
      throw new BadRequestException('Lütfen bir video dosyası yükleyin.');
    }

    const parseBool = (val: string | undefined, fallback: boolean) => {
      if (val === undefined) return fallback;
      return val === 'true' || val === '1';
    };

    const parseNum = (val: string | undefined, fallback: number) => {
      if (val === undefined) return fallback;
      const num = Number(val);
      return Number.isFinite(num) ? num : fallback;
    };

    return this.jobsService.createJob(file, {
      title: body.title,
      editMode: body.editMode || 'SPEED_SILENCE',
      silenceThreshold: parseNum(body.silenceThreshold, 0.04),
      motionThreshold: parseNum(body.motionThreshold, 0.02),
      useMotionDetection: parseBool(body.useMotionDetection, true),
      silentSpeed: parseNum(body.silentSpeed, 4.0),
      marginSec: parseNum(body.marginSec, 0.2),
      marginBeforeSec:
        body.marginBeforeSec !== undefined ? parseNum(body.marginBeforeSec, 0.15) : undefined,
      marginAfterSec:
        body.marginAfterSec !== undefined ? parseNum(body.marginAfterSec, 0.25) : undefined,
      minSilenceSec:
        body.minSilenceSec !== undefined ? parseNum(body.minSilenceSec, 0.4) : undefined,
      normalizeAudio: parseBool(body.normalizeAudio, true),
      denoiseAudio: parseBool(body.denoiseAudio, true),
      denoiseEngine: body.denoiseEngine || 'FFMPEG',
      audioProfile: body.audioProfile || 'NATURAL',
      removeFillers: parseBool(body.removeFillers, false),
      customFillerWords: body.customFillerWords,
      outputYoutube: parseBool(body.outputYoutube, true),
      outputTiktok: parseBool(body.outputTiktok, true),
      burnSubtitles: parseBool(body.burnSubtitles, false),
      subtitleTheme: body.subtitleTheme || 'HORMOZI',
      subtitlePosition: body.subtitlePosition || 'BOTTOM',
      useChannelLogo: parseBool(body.useChannelLogo, false),
      useIntro: parseBool(body.useIntro, false),
      useOutro: parseBool(body.useOutro, false),
      bgMusicFile: body.bgMusicFile || undefined,
      bgMusicVolume:
        body.bgMusicVolume !== undefined ? parseNum(body.bgMusicVolume, 0.14) : undefined,
      bgMusicAutoDuck:
        body.bgMusicAutoDuck !== undefined ? parseBool(body.bgMusicAutoDuck, true) : undefined,
      colorProfile: body.colorProfile || 'NATURAL',
      tiktokHeaderText: body.tiktokHeaderText,
      presetId: body.presetId,
    });
  }

  @Get()
  findAll() {
    return this.jobsService.findAll();
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.jobsService.findOne(id);
  }

  @Get(':id/logs')
  getLogs(@Param('id') id: string) {
    return this.jobsService.getDiagnosticReport(id);
  }

  @Get(':id/waveform')
  getWaveform(@Param('id') id: string) {
    return this.jobsService.getWaveform(id);
  }

  @Post(':id/scan-fillers')
  scanFillers(
    @Param('id') id: string,
    @Body() body: { customWords?: string },
  ) {
    return this.jobsService.scanFillerWarnings(id, body?.customWords);
  }

  @Put(':id/markers')
  updateMarkers(@Param('id') id: string, @Body('markers') markers: any[]) {
    return this.jobsService.updateMarkers(id, markers);
  }

  @Post(':id/ai-studio')
  generateAiStudio(@Param('id') id: string) {
    return this.aiStudio.generateForJob(id);
  }

  @Post(':id/shorts/detect')
  detectShorts(@Param('id') id: string) {
    return this.aiStudio.detectQuestionClips(id);
  }

  @Put(':id/shorts')
  updateShorts(@Param('id') id: string, @Body('clips') clips: any[]) {
    return this.jobsService.updateShorts(id, clips || []);
  }

  @Put(':id/chained-clips')
  updateChainedClips(@Param('id') id: string, @Body('clips') clips: any[]) {
    return this.jobsService.updateChainedClips(id, clips || []);
  }

  @Post(':id/shorts/render')
  renderShorts(@Param('id') id: string, @Body('clips') clips?: any[]) {
    return this.jobsService.renderShorts(id, clips);
  }

  @Get(':id/shorts/:clipId/stream')
  async streamShortClip(
    @Param('id') id: string,
    @Param('clipId') clipId: string,
    @Res() res: Response,
  ) {
    const job = await this.jobsService.findOne(id);
    const clips = job.shortsJson ? (JSON.parse(job.shortsJson) as any[]) : [];
    const clip = clips.find((c) => c.id === clipId);
    if (!clip?.outputPath || !fs.existsSync(clip.outputPath)) {
      throw new NotFoundException('Shorts klibi bulunamadı.');
    }
    return res.sendFile(path.resolve(clip.outputPath));
  }

  @Get(':id/shorts/:clipId/download')
  async downloadShortClip(
    @Param('id') id: string,
    @Param('clipId') clipId: string,
    @Res() res: Response,
  ) {
    const job = await this.jobsService.findOne(id);
    const clips = job.shortsJson ? (JSON.parse(job.shortsJson) as any[]) : [];
    const clip = clips.find((c) => c.id === clipId);
    if (!clip?.outputPath || !fs.existsSync(clip.outputPath)) {
      throw new NotFoundException('Shorts klibi bulunamadı.');
    }
    const safeTitle = String(clip.title || 'Soru')
      .replace(/[^a-zA-Z0-9-_ğüşöçıİĞÜŞÖÇ ]/g, '')
      .trim() || 'Soru';
    return res.download(path.resolve(clip.outputPath), `${safeTitle}_Shorts_9x16.mp4`);
  }

  @Get(':id/frame')
  async getVideoFrame(
    @Param('id') id: string,
    @Query('t') t: string | undefined,
    @Res() res: Response,
  ) {
    const job = await this.jobsService.findOne(id);
    if (!fs.existsSync(job.rawPath)) {
      throw new NotFoundException('Video dosyası bulunamadı.');
    }
    const timeSec = Number(t);
    const jpeg = await this.processor.extractThumbnailFrame(
      job.rawPath,
      Number.isFinite(timeSec) ? timeSec : 1,
    );
    res.setHeader('Content-Type', 'image/jpeg');
    res.setHeader('Cache-Control', 'no-store');
    return res.send(jpeg);
  }

  @Post(':id/retry')
  retry(@Param('id') id: string) {
    return this.jobsService.retryJob(id);
  }

  @Put(':id/timeline')
  updateTimeline(
    @Param('id') id: string,
    @Body('segments') segments: any[],
  ) {
    return this.jobsService.updateTimeline(id, segments || []);
  }

  @Put(':id/subtitles')
  updateSubtitles(
    @Param('id') id: string,
    @Body('captions') captions: any[],
  ) {
    return this.jobsService.updateSubtitles(id, captions || []);
  }

  @Post(':id/approve')
  approve(
    @Param('id') id: string,
    @Body('segments') segments?: any[],
  ) {
    return this.jobsService.approveAndRender(id, segments);
  }

  @Post(':id/reanalyze')
  reanalyze(@Param('id') id: string) {
    return this.jobsService.reanalyzeJob(id);
  }

  @Patch(':id/settings')
  updateSettings(@Param('id') id: string, @Body() body: Record<string, any>) {
    return this.jobsService.updateSettingsAndReanalyze(id, {
      editMode: body.editMode,
      silenceThreshold:
        body.silenceThreshold !== undefined ? Number(body.silenceThreshold) : undefined,
      motionThreshold:
        body.motionThreshold !== undefined ? Number(body.motionThreshold) : undefined,
      useMotionDetection: body.useMotionDetection,
      silentSpeed:
        body.silentSpeed !== undefined ? Number(body.silentSpeed) : undefined,
      marginSec:
        body.marginSec !== undefined ? Number(body.marginSec) : undefined,
      marginBeforeSec:
        body.marginBeforeSec !== undefined ? Number(body.marginBeforeSec) : undefined,
      marginAfterSec:
        body.marginAfterSec !== undefined ? Number(body.marginAfterSec) : undefined,
      minSilenceSec:
        body.minSilenceSec !== undefined ? Number(body.minSilenceSec) : undefined,
      normalizeAudio: body.normalizeAudio,
      denoiseAudio: body.denoiseAudio,
      denoiseEngine: body.denoiseEngine,
      removeFillers: body.removeFillers,
      outputYoutube: body.outputYoutube,
      outputTiktok: body.outputTiktok,
      burnSubtitles: body.burnSubtitles,
      subtitleTheme: body.subtitleTheme,
      subtitlePosition: body.subtitlePosition,
      useChannelLogo: body.useChannelLogo,
      useIntro: body.useIntro,
      useOutro: body.useOutro,
      tiktokHeaderText: body.tiktokHeaderText,
      skipReanalyze: body.skipReanalyze === true,
    });
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.jobsService.remove(id);
  }

  @Get(':id/stream/:type')
  async streamVideo(
    @Param('id') id: string,
    @Param('type') type: 'raw' | 'youtube' | 'tiktok',
    @Res() res: Response,
  ) {
    const filePath = await this.resolveMediaPath(id, type);
    return res.sendFile(path.resolve(filePath));
  }

  @Get(':id/download/:type')
  async downloadVideo(
    @Param('id') id: string,
    @Param('type') type: 'raw' | 'youtube' | 'tiktok',
    @Res() res: Response,
  ) {
    const job = await this.jobsService.findOne(id);
    const filePath = await this.resolveMediaPath(id, type);
    const safeTitle = job.title.replace(/[^a-zA-Z0-9-_ğüşöçıİĞÜŞÖÇ ]/g, '').trim() || 'video';
    const suffix = type === 'youtube' ? 'YouTube_16x9' : type === 'tiktok' ? 'TikTok_9x16' : 'Ham';
    return res.download(path.resolve(filePath), `${safeTitle}_${suffix}.mp4`);
  }

  private async resolveMediaPath(
    id: string,
    type: 'raw' | 'youtube' | 'tiktok',
  ): Promise<string> {
    const job = await this.jobsService.findOne(id);
    const target =
      type === 'youtube'
        ? job.youtubePath
        : type === 'tiktok'
          ? job.tiktokPath
          : job.rawPath;

    if (!target || !fs.existsSync(target)) {
      throw new NotFoundException('Video dosyası bulunamadı.');
    }
    return target;
  }
}
