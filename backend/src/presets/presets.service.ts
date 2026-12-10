import { Injectable, OnModuleInit } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';

@Injectable()
export class PresetsService implements OnModuleInit {
  constructor(private readonly prisma: PrismaService) {}

  async onModuleInit() {
    const count = await this.prisma.preset.count();
    if (count === 0) {
      await this.prisma.preset.createMany({
        data: [
          {
            name: 'OBS Dikey Soru Çözümü (Sadece Ses, Kes)',
            description:
              'OBS 9:16 dikey soru çözüm videoları için: konuşma boşluklarını (kamera/kalem hareketine takılmadan) keser, kelime başı ve sonuna yumuşak pay bırakır.',
            editMode: 'CUT',
            silenceThreshold: 0.04,
            motionThreshold: 0.02,
            useMotionDetection: false,
            silentSpeed: 1.0,
            marginSec: 0.2,
            marginBeforeSec: 0.15,
            marginAfterSec: 0.25,
            minSilenceSec: 0.4,
            normalizeAudio: true,
            denoiseAudio: true,
            outputYoutube: false,
            outputTiktok: true,
            isDefault: true,
          },
          {
            name: 'Matematik Çözüm (Yazarken 4x Hızlandır)',
            description:
              'Konuşurken normal, sessizce işlem yazarken 4x hızlandırır. YouTube + TikTok üretir.',
            editMode: 'SPEED_SILENCE',
            silenceThreshold: 0.04,
            motionThreshold: 0.02,
            useMotionDetection: false,
            silentSpeed: 4.0,
            marginSec: 0.2,
            marginBeforeSec: 0.15,
            marginAfterSec: 0.25,
            minSilenceSec: 0.35,
            normalizeAudio: true,
            denoiseAudio: true,
            outputYoutube: true,
            outputTiktok: true,
            isDefault: false,
          },
          {
            name: 'Hızlı Kurgu (Sessizlikleri Tamamen Kes)',
            description:
              'Tüm sessiz ve hareketsiz boşlukları keser, sesi dengeler.',
            editMode: 'CUT',
            silenceThreshold: 0.04,
            motionThreshold: 0.02,
            useMotionDetection: false,
            silentSpeed: 1.0,
            marginSec: 0.18,
            marginBeforeSec: 0.15,
            marginAfterSec: 0.22,
            minSilenceSec: 0.35,
            normalizeAudio: true,
            denoiseAudio: true,
            outputYoutube: true,
            outputTiktok: false,
            isDefault: false,
          },
        ],
      });
    } else {
      // Mevcut veritabanında yoksa OBS Dikey Soru Çözümü preset'ini otomatik ekle
      const obsExists = await this.prisma.preset.findFirst({
        where: { name: { contains: 'OBS Dikey' } },
      });
      if (!obsExists) {
        await this.prisma.preset.create({
          data: {
            name: 'OBS Dikey Soru Çözümü (Sadece Ses, Kes)',
            description:
              'OBS 9:16 dikey soru çözüm videoları için: konuşma boşluklarını (kamera/kalem hareketine takılmadan) keser, kelime başı ve sonuna yumuşak pay bırakır.',
            editMode: 'CUT',
            silenceThreshold: 0.04,
            motionThreshold: 0.02,
            useMotionDetection: false,
            silentSpeed: 1.0,
            marginSec: 0.2,
            marginBeforeSec: 0.15,
            marginAfterSec: 0.25,
            minSilenceSec: 0.4,
            normalizeAudio: true,
            denoiseAudio: true,
            outputYoutube: false,
            outputTiktok: true,
            isDefault: false,
          },
        });
      }
    }
  }

  findAll() {
    return this.prisma.preset.findMany({
      orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
    });
  }

  create(data: {
    name: string;
    description?: string;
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
    removeFillers?: boolean;
    outputYoutube?: boolean;
    outputTiktok?: boolean;
    burnSubtitles?: boolean;
    subtitleTheme?: string;
    subtitlePosition?: string;
    useChannelLogo?: boolean;
    useIntro?: boolean;
    useOutro?: boolean;
    tiktokHeaderText?: string;
  }) {
    return this.prisma.preset.create({ data });
  }

  remove(id: string) {
    return this.prisma.preset.delete({ where: { id } });
  }
}
