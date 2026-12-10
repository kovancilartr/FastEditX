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
  Res,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { diskStorage } from 'multer';
import { execFileSync } from 'child_process';
import * as fs from 'fs';
import * as path from 'path';
import type { Response } from 'express';
import { PresetsService } from './presets.service';
import { StorageService } from '../storage/storage.service';

@Controller('presets')
export class PresetsController {
  constructor(
    private readonly presetsService: PresetsService,
    private readonly storage: StorageService,
  ) {}

  private getLogoPath(): string {
    return path.join(this.storage.assetsDir, 'channel_logo.png');
  }

  private getMediaSlotPath(slot: string): string {
    if (slot !== 'intro' && slot !== 'outro') {
      throw new BadRequestException('Geçersiz medya slotu (intro veya outro olmalı).');
    }
    return path.join(this.storage.assetsDir, `channel_${slot}.mp4`);
  }

  @Get()
  findAll() {
    return this.presetsService.findAll();
  }

  @Post()
  create(@Body() body: any) {
    return this.presetsService.create(body);
  }

  @Get('logo/status')
  logoStatus() {
    return { exists: fs.existsSync(this.getLogoPath()) };
  }

  @Get('logo')
  getLogo(@Res() res: Response) {
    const p = this.getLogoPath();
    if (!fs.existsSync(p)) {
      throw new NotFoundException('Kanal logosu yüklenmemiş');
    }
    return res.sendFile(path.resolve(p));
  }

  @Post('logo')
  @UseInterceptors(
    FileInterceptor('logo', {
      storage: diskStorage({
        destination: (_req, _file, cb) => {
          const configured = process.env.STORAGE_DIR || '../storage';
          const base = path.isAbsolute(configured)
            ? configured
            : path.resolve(process.cwd(), configured);
          const assetsDir = path.join(base, 'assets');
          if (!fs.existsSync(assetsDir)) fs.mkdirSync(assetsDir, { recursive: true });
          cb(null, assetsDir);
        },
        filename: (_req, _file, cb) => {
          cb(null, 'channel_logo.png');
        },
      }),
      limits: { fileSize: 10 * 1024 * 1024 },
    }),
  )
  uploadLogo(@UploadedFile() file: Express.Multer.File) {
    if (!file) throw new BadRequestException('Lütfen bir logo görseli seçin.');
    return { exists: true, sizeBytes: file.size };
  }

  @Delete('logo')
  deleteLogo() {
    this.storage.deleteFileIfExists(this.getLogoPath());
    return { exists: false };
  }

  @Get('sfx/:name')
  getSfx(@Param('name') name: string, @Res() res: Response) {
    const safeName = name.replace(/[^a-z0-9_-]/gi, '');
    const sfxPath = path.join(this.storage.assetsDir, 'sfx', `${safeName}.wav`);
    if (!fs.existsSync(sfxPath)) {
      throw new NotFoundException('Ses efekti bulunamadı');
    }
    res.setHeader('Content-Type', 'audio/wav');
    return res.sendFile(path.resolve(sfxPath));
  }

  private probeDurationSec(filePath: string): number {
    if (!fs.existsSync(filePath)) return 0;
    try {
      const out = execFileSync(
        process.env.FFPROBE_BIN || 'ffprobe',
        [
          '-v',
          'error',
          '-show_entries',
          'format=duration',
          '-of',
          'default=noprint_wrappers=1:nokey=1',
          filePath,
        ],
        { encoding: 'utf-8', timeout: 4000 },
      ).trim();
      const val = parseFloat(out);
      return Number.isFinite(val) ? Number(val.toFixed(2)) : 0;
    } catch {
      return 0;
    }
  }

  private getMediaMetaPath(): string {
    return path.join(this.storage.assetsDir, 'media_meta.json');
  }

  private readMediaMeta(): { introTrimSec?: number; outroTrimSec?: number } {
    const p = this.getMediaMetaPath();
    if (!fs.existsSync(p)) return {};
    try {
      return JSON.parse(fs.readFileSync(p, 'utf-8')) as {
        introTrimSec?: number;
        outroTrimSec?: number;
      };
    } catch {
      return {};
    }
  }

  private writeMediaMeta(patch: { introTrimSec?: number | null; outroTrimSec?: number | null }) {
    const cur = this.readMediaMeta();
    const next: { introTrimSec?: number; outroTrimSec?: number } = { ...cur };
    if (patch.introTrimSec === null) delete next.introTrimSec;
    else if (typeof patch.introTrimSec === 'number') next.introTrimSec = patch.introTrimSec;
    if (patch.outroTrimSec === null) delete next.outroTrimSec;
    else if (typeof patch.outroTrimSec === 'number') next.outroTrimSec = patch.outroTrimSec;
    fs.writeFileSync(this.getMediaMetaPath(), JSON.stringify(next), 'utf-8');
    return next;
  }

  @Get('media/status')
  mediaStatus() {
    const introP = this.getMediaSlotPath('intro');
    const outroP = this.getMediaSlotPath('outro');
    const hasIntro = fs.existsSync(introP);
    const hasOutro = fs.existsSync(outroP);
    const introDurationSec = hasIntro ? this.probeDurationSec(introP) : 0;
    const outroDurationSec = hasOutro ? this.probeDurationSec(outroP) : 0;
    const meta = this.readMediaMeta();
    return {
      hasIntro,
      hasOutro,
      introDurationSec,
      outroDurationSec,
      introTrimSec:
        hasIntro && meta.introTrimSec
          ? Math.min(introDurationSec, Math.max(1, meta.introTrimSec))
          : introDurationSec,
      outroTrimSec:
        hasOutro && meta.outroTrimSec
          ? Math.min(outroDurationSec, Math.max(1, meta.outroTrimSec))
          : outroDurationSec,
    };
  }

  @Patch('media/:slot/trim')
  updateMediaTrim(
    @Param('slot') slot: string,
    @Body('trimSec') trimSec: number,
  ) {
    const p = this.getMediaSlotPath(slot);
    if (!fs.existsSync(p)) {
      throw new NotFoundException(`${slot} videosu bulunamadı.`);
    }
    const maxDur = this.probeDurationSec(p) || 10;
    const clamped = Number(Math.min(maxDur, Math.max(1, Number(trimSec) || maxDur)).toFixed(1));
    if (slot === 'intro') this.writeMediaMeta({ introTrimSec: clamped });
    else this.writeMediaMeta({ outroTrimSec: clamped });
    return this.mediaStatus();
  }

  @Get('media/:slot/stream')
  streamMediaSlot(@Param('slot') slot: string, @Res() res: Response) {
    const p = this.getMediaSlotPath(slot);
    if (!fs.existsSync(p)) {
      throw new NotFoundException(`${slot} videosu bulunamadı.`);
    }
    return res.sendFile(path.resolve(p));
  }

  @Post('media/:slot')
  @UseInterceptors(
    FileInterceptor('media', {
      storage: diskStorage({
        destination: (_req, _file, cb) => {
          const configured = process.env.STORAGE_DIR || '../storage';
          const base = path.isAbsolute(configured)
            ? configured
            : path.resolve(process.cwd(), configured);
          const assetsDir = path.join(base, 'assets');
          if (!fs.existsSync(assetsDir)) fs.mkdirSync(assetsDir, { recursive: true });
          cb(null, assetsDir);
        },
        filename: (req, _file, cb) => {
          const slot = req.params?.slot === 'outro' ? 'outro' : 'intro';
          cb(null, `channel_${slot}.mp4`);
        },
      }),
      limits: { fileSize: 200 * 1024 * 1024 },
    }),
  )
  uploadMediaSlot(
    @Param('slot') slot: string,
    @UploadedFile() file: Express.Multer.File,
  ) {
    this.getMediaSlotPath(slot);
    if (!file) throw new BadRequestException('Lütfen bir MP4/MOV video seçin.');
    return {
      slot,
      exists: true,
      sizeBytes: file.size,
      hasIntro: fs.existsSync(this.getMediaSlotPath('intro')),
      hasOutro: fs.existsSync(this.getMediaSlotPath('outro')),
    };
  }

  @Delete('media/:slot')
  deleteMediaSlot(@Param('slot') slot: string) {
    const p = this.getMediaSlotPath(slot);
    this.storage.deleteFileIfExists(p);
    return {
      slot,
      exists: false,
      hasIntro: fs.existsSync(this.getMediaSlotPath('intro')),
      hasOutro: fs.existsSync(this.getMediaSlotPath('outro')),
    };
  }

  // ==================== WORKSPACE MEDIA BIN (Çalışma Alanı) ====================
  private getBinDir(): string {
    const dir = path.join(this.storage.assetsDir, 'bin');
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    return dir;
  }

  private getBinIndexPath(): string {
    return path.join(this.getBinDir(), 'bin_index.json');
  }

  private readBinIndex(): Array<{
    id: string;
    name: string;
    filename: string;
    durationSec: number;
    sizeMb: number;
    createdAt: string;
  }> {
    const idxPath = this.getBinIndexPath();
    if (!fs.existsSync(idxPath)) return [];
    try {
      const list = JSON.parse(fs.readFileSync(idxPath, 'utf-8')) as any[];
      return list.filter((item) =>
        fs.existsSync(path.join(this.getBinDir(), item.filename)),
      );
    } catch {
      return [];
    }
  }

  private writeBinIndex(list: any[]) {
    fs.writeFileSync(this.getBinIndexPath(), JSON.stringify(list, null, 2), 'utf-8');
  }

  @Get('bin')
  listBinClips() {
    return this.readBinIndex();
  }

  @Post('bin')
  @UseInterceptors(
    FileInterceptor('video', {
      storage: diskStorage({
        destination: (_req, _file, cb) => {
          const configured = process.env.STORAGE_DIR || '../storage';
          const base = path.isAbsolute(configured)
            ? configured
            : path.resolve(process.cwd(), configured);
          const binDir = path.join(base, 'assets', 'bin');
          if (!fs.existsSync(binDir)) fs.mkdirSync(binDir, { recursive: true });
          cb(null, binDir);
        },
        filename: (_req, file, cb) => {
          const ext = path.extname(file.originalname) || '.mp4';
          cb(null, `bin_${Date.now()}_${Math.random().toString(36).slice(2, 6)}${ext}`);
        },
      }),
      limits: { fileSize: 1024 * 1024 * 1024 },
    }),
  )
  uploadBinClip(@UploadedFile() file: Express.Multer.File) {
    if (!file) throw new BadRequestException('Lütfen bir video dosyası seçin.');
    const durationSec = this.probeDurationSec(file.path) || 5;
    const item = {
      id: `bin_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: file.originalname.replace(/\.[^/.]+$/, '') || 'Klip',
      filename: file.filename,
      durationSec,
      sizeMb: Number((file.size / (1024 * 1024)).toFixed(2)),
      createdAt: new Date().toISOString(),
    };
    const list = [item, ...this.readBinIndex()];
    this.writeBinIndex(list);
    return item;
  }

  @Get('bin/:clipId/stream')
  streamBinClip(@Param('clipId') clipId: string, @Res() res: Response) {
    const item = this.readBinIndex().find((x) => x.id === clipId);
    if (!item) throw new NotFoundException('Klip bulunamadı.');
    const fp = path.join(this.getBinDir(), item.filename);
    if (!fs.existsSync(fp)) throw new NotFoundException('Klip dosyası bulunamadı.');
    return res.sendFile(path.resolve(fp));
  }

  @Get('bin/:clipId/thumb')
  getBinClipThumb(@Param('clipId') clipId: string, @Res() res: Response) {
    const item = this.readBinIndex().find((x) => x.id === clipId);
    if (!item) throw new NotFoundException('Klip bulunamadı.');
    const fp = path.join(this.getBinDir(), item.filename);
    const thumbPath = path.join(this.getBinDir(), `${item.id}.jpg`);
    if (!fs.existsSync(thumbPath) && fs.existsSync(fp)) {
      try {
        execFileSync(
          process.env.FFMPEG_BIN || 'ffmpeg',
          [
            '-y',
            '-nostdin',
            '-ss',
            String(Math.min(1, item.durationSec * 0.2)),
            '-i',
            fp,
            '-frames:v',
            '1',
            '-vf',
            'scale=320:-2',
            '-q:v',
            '4',
            '-loglevel',
            'error',
            thumbPath,
          ],
          { timeout: 6000 },
        );
      } catch {
        // ignore
      }
    }
    if (!fs.existsSync(thumbPath)) {
      throw new NotFoundException('Önizleme üretilemedi.');
    }
    res.setHeader('Content-Type', 'image/jpeg');
    return res.sendFile(path.resolve(thumbPath));
  }

  @Delete('bin/:clipId')
  deleteBinClip(@Param('clipId') clipId: string) {
    const list = this.readBinIndex();
    const item = list.find((x) => x.id === clipId);
    if (item) {
      this.storage.deleteFileIfExists(path.join(this.getBinDir(), item.filename));
      this.storage.deleteFileIfExists(path.join(this.getBinDir(), `${item.id}.jpg`));
      this.writeBinIndex(list.filter((x) => x.id !== clipId));
    }
    return { deleted: true, id: clipId };
  }

  private getMusicDir() {
    const dir = path.join(this.storage.assetsDir, 'music');
    if (!fs.existsSync(dir)) fs.mkdirSync(dir, { recursive: true });
    return dir;
  }

  @Get('music')
  listMusicTracks() {
    const dir = this.getMusicDir();
    const files = fs
      .readdirSync(dir)
      .filter((f) => /\.(wav|mp3|m4a|aac|ogg)$/i.test(f))
      .sort();
    return files.map((filename) => {
      const fp = path.join(dir, filename);
      const stat = fs.statSync(fp);
      const pretty = filename
        .replace(/^\d+_/, '')
        .replace(/\.[^/.]+$/, '')
        .replace(/[_-]+/g, ' ')
        .replace(/\b\w/g, (c) => c.toUpperCase());
      return {
        filename,
        label: pretty,
        sizeKb: Math.round(stat.size / 1024),
        durationSec: this.probeDurationSec(fp),
      };
    });
  }

  @Get('music/:filename/stream')
  streamMusicTrack(@Param('filename') filename: string, @Res() res: Response) {
    const safe = path.basename(filename);
    const fp = path.join(this.getMusicDir(), safe);
    if (!fs.existsSync(fp)) {
      throw new NotFoundException('Müzik dosyası bulunamadı.');
    }
    return res.sendFile(path.resolve(fp));
  }

  @Post('music')
  @UseInterceptors(
    FileInterceptor('music', {
      storage: diskStorage({
        destination: (_req, _file, cb) => {
          const configured = process.env.STORAGE_DIR || '../storage';
          const base = path.isAbsolute(configured)
            ? configured
            : path.resolve(process.cwd(), configured);
          const musicDir = path.join(base, 'assets', 'music');
          if (!fs.existsSync(musicDir)) fs.mkdirSync(musicDir, { recursive: true });
          cb(null, musicDir);
        },
        filename: (_req, file, cb) => {
          const ext = path.extname(file.originalname) || '.mp3';
          const baseName = file.originalname
            .replace(/\.[^/.]+$/, '')
            .replace(/[^a-zA-Z0-9_-]/g, '_')
            .slice(0, 40);
          cb(null, `${baseName}_${Date.now().toString(36)}${ext}`);
        },
      }),
      limits: { fileSize: 40 * 1024 * 1024 },
    }),
  )
  uploadMusicTrack(@UploadedFile() file: Express.Multer.File) {
    if (!file) throw new BadRequestException('Lütfen bir MP3/WAV ses dosyası seçin.');
    return {
      filename: file.filename,
      sizeKb: Math.round(file.size / 1024),
    };
  }

  @Delete('music/:filename')
  deleteMusicTrack(@Param('filename') filename: string) {
    const safe = path.basename(filename);
    this.storage.deleteFileIfExists(path.join(this.getMusicDir(), safe));
    return { deleted: true, filename: safe };
  }

  @Delete(':id')
  remove(@Param('id') id: string) {
    return this.presetsService.remove(id);
  }
}
