import { Injectable, Logger } from '@nestjs/common';
import { PrismaService } from '../prisma/prisma.service';
import { JobLoggerService } from '../logging/job-logger.service';
import type { SubtitleCaption } from '../video/video-processor.service';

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

const OLLAMA_URL = process.env.OLLAMA_URL || 'http://127.0.0.1:11434';
const PREFERRED_MODELS = [
  'qwen2.5:3b',
  'qwen2.5:7b',
  'llama3.2:3b',
  'gemma2:2b',
  'qwen2.5:1.5b',
];

@Injectable()
export class AiStudioService {
  private readonly logger = new Logger(AiStudioService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jobLogger: JobLoggerService,
  ) {}

  async getOllamaStatus(): Promise<{
    available: boolean;
    models: string[];
    selectedModel: string | null;
    recommendedModel: string;
  }> {
    try {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 1800);
      const res = await fetch(`${OLLAMA_URL}/api/tags`, {
        signal: controller.signal,
      });
      clearTimeout(timer);

      if (!res.ok) {
        return {
          available: false,
          models: [],
          selectedModel: null,
          recommendedModel: 'qwen2.5:3b',
        };
      }
      const data = (await res.json()) as {
        models?: Array<{ name: string }>;
      };
      const models = (data.models || []).map((m) => m.name);
      const selectedModel =
        PREFERRED_MODELS.find((pref) =>
          models.some((m) => m === pref || m.startsWith(pref.split(':')[0])),
        ) ||
        models[0] ||
        null;

      return {
        available: true,
        models,
        selectedModel,
        recommendedModel: 'qwen2.5:3b',
      };
    } catch {
      return {
        available: false,
        models: [],
        selectedModel: null,
        recommendedModel: 'qwen2.5:3b',
      };
    }
  }

  private formatTimestamp(sec: number): string {
    const s = Math.max(0, Math.floor(sec));
    const m = Math.floor(s / 60);
    const rem = s % 60;
    return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`;
  }

  private buildLocalFallback(
    title: string,
    captions: SubtitleCaption[],
    durationSec: number,
  ): AiStudioResult {
    const cleanTitle = title.trim() || 'Matematik Soru Çözümü';
    const fullText = captions
      .map((c) => c.text)
      .join(' ')
      .toLowerCase();

    let badge = 'TYT • AYT MATEMATİK';
    if (fullText.includes('türev')) badge = 'AYT • TÜREV';
    else if (fullText.includes('integral')) badge = 'AYT • İNTEGRAL';
    else if (fullText.includes('limit')) badge = 'AYT • LİMİT';
    else if (fullText.includes('problem')) badge = 'TYT • PROBLEMLER';
    else if (fullText.includes('üçgen') || fullText.includes('geometri'))
      badge = 'TYT • GEOMETRİ';
    else if (fullText.includes('fonksiyon')) badge = 'TYT • FONKSİYONLAR';
    else if (fullText.includes('olasılık') || fullText.includes('permütasyon'))
      badge = 'TYT • OLASILIK';

    const hookWords = cleanTitle
      .toUpperCase()
      .replace(/[^A-ZÇĞİÖŞÜ0-9 ]/g, ' ')
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 4)
      .join(' ');

    const stepSec = Math.max(30, Math.floor((durationSec || 180) / 4));
    const chapters = [
      { timeSec: 0, timestamp: '00:00', title: 'Giriş ve Sorunun İncelenmesi' },
      {
        timeSec: stepSec,
        timestamp: this.formatTimestamp(stepSec),
        title: 'Kritik Adım ve Formül Uygulaması',
      },
      {
        timeSec: stepSec * 2,
        timestamp: this.formatTimestamp(stepSec * 2),
        title: 'İşlem Çözümü ve İpuçları',
      },
      {
        timeSec: Math.max(stepSec * 3, Math.floor((durationSec || 180) * 0.8)),
        timestamp: this.formatTimestamp(
          Math.max(stepSec * 3, Math.floor((durationSec || 180) * 0.8)),
        ),
        title: 'Sonuç ve Özet',
      },
    ];

    const previewSnippet = captions
      .slice(0, 12)
      .map((c) => c.text)
      .join(' ')
      .slice(0, 220);

    return {
      engine: 'Lokal Akıllı Şablon (Ollama kapalı)',
      ollamaAvailable: false,
      generatedAt: new Date().toISOString(),
      thumbnailHook: hookWords || 'BU SORUYU KAÇIRMA!',
      thumbnailBadge: badge,
      thumbnailTheme: 'amber',
      youtubeTitles: [
        `${cleanTitle} | Adım Adım Pratik Çözüm`,
        `Sınavda Çıkar! ${cleanTitle} (${badge})`,
        `5 Dakikada ${cleanTitle} — Taktikli Anlatım`,
      ],
      youtubeDescription: `${cleanTitle} konusunu adım adım, sınavda zaman kazandıracak pratik yöntemlerle çözüyoruz.\n\n${previewSnippet ? `📌 Video Özeti: ${previewSnippet}...\n\n` : ''}⏱️ Bölümler:\n${chapters.map((c) => `${c.timestamp} ${c.title}`).join('\n')}\n\nBeğenmeyi ve abone olmayı unutmayın!`,
      hashtags: [
        '#matematik',
        '#tytmatematik',
        '#aytmatematik',
        '#yks',
        '#soruçözümü',
        '#ders',
      ],
      chapters,
    };
  }

  async generateForJob(jobId: string): Promise<AiStudioResult> {
    const job = await this.prisma.videoJob.findUnique({ where: { id: jobId } });
    if (!job) {
      throw new Error('Video işi bulunamadı');
    }

    let captions: SubtitleCaption[] = [];
    if (job.subtitlesJson) {
      try {
        captions = JSON.parse(job.subtitlesJson) as SubtitleCaption[];
      } catch {
        captions = [];
      }
    }

    const startedAt = Date.now();
    const durationSec = job.youtubeDurationSec || job.rawDurationSec || 180;
    const status = await this.getOllamaStatus();

    if (!status.available || !status.selectedModel) {
      const fallback = this.buildLocalFallback(job.title, captions, durationSec);
      await this.prisma.videoJob.update({
        where: { id: jobId },
        data: { aiSeoJson: JSON.stringify(fallback) },
      });
      await this.jobLogger.log({
        jobId,
        step: 'AI_SEO_THUMBNAIL',
        message: `Kapak & SEO lokal şablonla üretildi (Ollama kapalı): "${fallback.thumbnailHook}"`,
        durationMs: Date.now() - startedAt,
        exitCode: 0,
      });
      return fallback;
    }

    // Build a compact timestamped transcript (~2500 chars max for fast 8GB RAM inference)
    const transcriptLines = captions
      .map((c) => `[${this.formatTimestamp(c.startSec)}] ${c.text}`)
      .join('\n')
      .slice(0, 2800);

    const prompt = `Sen Türkiye'nin en başarılı TYT/AYT YouTube eğitim içerik stratejistisin.
Aşağıdaki video transkriptini DİKKATLE oku ve dersin/sorunun GERÇEK konusunu tespit et.
ÖNEMLİ KURALLAR:
- Dosya adı ("ham video", "test", "kayıt" vb.) önemsizdir; ASLA başlık veya kapakta dosya adını kullanma! Sadece transkriptteki gerçek ders konusuna odaklan.
- Tüm metinler doğal, akıcı ve dikkat çekici Türkçe olsun.
- "chapters" dizisinde transkriptteki zaman damgalarına göre EN AZ 3, EN FAZLA 5 bölüm olsun.
- SADECE geçerli JSON döndür, başka hiçbir açıklama yazma.

Toplam Süre: ${Math.round(durationSec)} saniye
Transkript:
${transcriptLines || '(Transkript yok)'}

JSON şeması (tüm değerleri SADECE yukarıdaki transkripte göre özgün üret, örnek metin kopyalama):
{
  "thumbnailHook": "3-5 kelimelik, BÜYÜK HARFLİ, transkriptteki konuya özel çarpıcı kapak başlığı",
  "thumbnailBadge": "2-3 kelimelik ders/sınav etiketi (ör: TYT MATEMATİK, AYT FİZİK vb.)",
  "thumbnailTheme": "amber veya crimson veya emerald veya violet",
  "youtubeTitles": ["Özgün Başlık 1", "Özgün Başlık 2", "Özgün Başlık 3"],
  "youtubeDescription": "Transkriptteki konuyu özetleyen 2 paragraflık SEO uyumlu Türkçe açıklama",
  "hashtags": ["#etiket1", "#etiket2", "#etiket3", "#etiket4", "#etiket5", "#etiket6"],
  "chapters": [
    {"timeSec": 0, "timestamp": "00:00", "title": "1. bölüm başlığı"},
    {"timeSec": 60, "timestamp": "01:00", "title": "2. bölüm başlığı"},
    {"timeSec": 120, "timestamp": "02:00", "title": "3. bölüm başlığı"}
  ]
}`;

    try {
      const res = await fetch(`${OLLAMA_URL}/api/generate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: status.selectedModel,
          prompt,
          format: 'json',
          stream: false,
          keep_alive: 0, // Immediately unload model from RAM after response (8GB RAM friendly!)
          options: {
            temperature: 0.4,
            num_ctx: 2048,
          },
        }),
      });

      if (!res.ok) {
        throw new Error(`Ollama HTTP ${res.status}`);
      }

      const data = (await res.json()) as { response?: string };
      const parsed = JSON.parse(data.response || '{}') as Partial<AiStudioResult>;
      const fallback = this.buildLocalFallback(job.title, captions, durationSec);

      const validThemes = ['amber', 'crimson', 'emerald', 'violet'] as const;
      const theme = validThemes.includes(parsed.thumbnailTheme as any)
        ? (parsed.thumbnailTheme as AiStudioResult['thumbnailTheme'])
        : fallback.thumbnailTheme;

      const result: AiStudioResult = {
        engine: `Ollama (${status.selectedModel})`,
        ollamaAvailable: true,
        generatedAt: new Date().toISOString(),
        thumbnailHook:
          typeof parsed.thumbnailHook === 'string' && parsed.thumbnailHook.trim()
            ? parsed.thumbnailHook.trim().toUpperCase()
            : fallback.thumbnailHook,
        thumbnailBadge:
          typeof parsed.thumbnailBadge === 'string' && parsed.thumbnailBadge.trim()
            ? parsed.thumbnailBadge.trim().toUpperCase()
            : fallback.thumbnailBadge,
        thumbnailTheme: theme,
        youtubeTitles:
          Array.isArray(parsed.youtubeTitles) && parsed.youtubeTitles.length > 0
            ? parsed.youtubeTitles.slice(0, 3).map(String)
            : fallback.youtubeTitles,
        youtubeDescription:
          typeof parsed.youtubeDescription === 'string' &&
          parsed.youtubeDescription.trim()
            ? parsed.youtubeDescription.trim()
            : fallback.youtubeDescription,
        hashtags:
          Array.isArray(parsed.hashtags) && parsed.hashtags.length > 0
            ? parsed.hashtags.slice(0, 8).map(String)
            : fallback.hashtags,
        chapters:
          Array.isArray(parsed.chapters) && parsed.chapters.length > 0
            ? parsed.chapters.map((c) => ({
                timeSec: Number(c.timeSec) || 0,
                timestamp: c.timestamp || this.formatTimestamp(Number(c.timeSec) || 0),
                title: String(c.title || 'Bölüm'),
              }))
            : fallback.chapters,
      };

      await this.prisma.videoJob.update({
        where: { id: jobId },
        data: { aiSeoJson: JSON.stringify(result) },
      });

      await this.jobLogger.log({
        jobId,
        step: 'AI_SEO_THUMBNAIL',
        message: `Ollama (${status.selectedModel}) ile kapak & SEO üretildi (keep_alive=0): "${result.thumbnailHook}"`,
        durationMs: Date.now() - startedAt,
        command: `ollama run ${status.selectedModel} (json, keep_alive=0)`,
        exitCode: 0,
        meta: {
          model: status.selectedModel,
          thumbnailHook: result.thumbnailHook,
          thumbnailBadge: result.thumbnailBadge,
          chapterCount: result.chapters.length,
        },
      });

      return result;
    } catch (err) {
      this.logger.warn(`Ollama generation failed, using local fallback: ${(err as Error).message}`);
      const fallback = this.buildLocalFallback(job.title, captions, durationSec);
      await this.prisma.videoJob.update({
        where: { id: jobId },
        data: { aiSeoJson: JSON.stringify(fallback) },
      });
      return fallback;
    }
  }

  private normalizeTrLower(text: string): string {
    return text.replace(/İ/g, 'i').replace(/I/g, 'ı').toLowerCase();
  }

  /**
   * Detects exact question boundaries from Whisper captions using:
   *  1) Turkish-normalized 2-caption sliding window regex (catches "İkinci sorumuz", "Geldim 3." + "soruya", etc.)
   *  2) Optional Ollama topic naming per detected clip (never hallucinates or truncates timestamps!)
   */
  async detectQuestionClips(jobId: string): Promise<ShortClip[]> {
    const job = await this.prisma.videoJob.findUnique({ where: { id: jobId } });
    if (!job) throw new Error('Video işi bulunamadı');

    const startedAt = Date.now();
    const totalDur = Math.max(10, job.rawDurationSec || 180);
    let captions: SubtitleCaption[] = [];
    if (job.subtitlesJson) {
      try {
        captions = JSON.parse(job.subtitlesJson) as SubtitleCaption[];
      } catch {
        captions = [];
      }
    }

    // 1) Deterministic Turkish 2-caption sliding window transition detector
    // Matches: "2. soru", "ikinci sorumuz", "geldim 3. soruya", "diğer soruya geçelim", "sıradaki soru", etc.
    const startTransitionRegex =
      /(?:^|[\s,.;:!?])((?:[2-9]|1\d)\.?|ikinci|üçüncü|dördüncü|beşinci|altıncı|yedinci|sekizinci|dokuzuncu|onuncu|diğer|sıradaki|sonraki|yeni|başka\s+bir)\s+soru(?:ya|yu|muz|muza|da|dan|nun|lar)?\b|(?:geldim|gelelim|geçtim|geçelim|geçiyoruz)\s+(?:(?:[2-9]|1\d)\.?\s+)?soru/i;

    const detectedStarts: Array<{ startSec: number; rawHint: string }> = [
      { startSec: 0, rawHint: '1. Soru' },
    ];

    for (let i = 0; i < captions.length; i++) {
      const curr = captions[i];
      if (curr.startSec < 15 || totalDur - curr.startSec < 12) continue;

      const next = i + 1 < captions.length ? captions[i + 1] : null;
      // Combine current + next caption when close in time (< 1.6s gap) so split phrases like "Geldim 3." + "soruya." match!
      const combinedRaw =
        next && next.startSec - curr.endSec <= 1.6
          ? `${curr.text} ${next.text}`
          : curr.text;
      const combined = this.normalizeTrLower(combinedRaw);

      // Ignore "soru işareti" (question mark) and closing phrases like "birinci sorumuzu hallettik"
      if (combined.includes('soru işareti')) continue;
      if (
        /(?:birinci|1\.?)\s+soru/.test(combined) &&
        /(?:hallettik|bitirdik|tamam|çözdük)/.test(combined)
      ) {
        continue;
      }

      if (startTransitionRegex.test(combined)) {
        const prev = detectedStarts[detectedStarts.length - 1];
        if (curr.startSec - prev.startSec >= 18) {
          detectedStarts.push({
            startSec: Math.max(0, Number((curr.startSec - 0.3).toFixed(1))),
            rawHint: `${detectedStarts.length + 1}. Soru`,
          });
          // Skip next caption if the phrase spanned across curr + next
          if (next && !startTransitionRegex.test(this.normalizeTrLower(curr.text))) {
            i++;
          }
        }
      }
    }

    let clips: ShortClip[] = [];
    let method = 'Whisper Türkçe Geçiş Tespiti';

    if (detectedStarts.length >= 2) {
      clips = detectedStarts.map((item, idx) => ({
        id: `short_${idx + 1}_${Date.now().toString(36)}`,
        title: item.rawHint,
        startSec: item.startSec,
        endSec:
          idx < detectedStarts.length - 1
            ? detectedStarts[idx + 1].startSec
            : Number(totalDur.toFixed(1)),
        enabled: true,
      }));
    } else {
      // Fallback: clean ~90s chunks if speaker never announced question numbers
      const targetChunk =
        totalDur > 140
          ? Math.min(95, totalDur / Math.ceil(totalDur / 90))
          : totalDur;
      const count = Math.max(1, Math.round(totalDur / targetChunk));
      const step = totalDur / count;
      for (let i = 0; i < count; i++) {
        clips.push({
          id: `short_${i + 1}_${Date.now().toString(36)}`,
          title: `${i + 1}. Soru`,
          startSec: Number((i * step).toFixed(1)),
          endSec: Number(Math.min(totalDur, (i + 1) * step).toFixed(1)),
          enabled: true,
        });
      }
      method = 'Otomatik Süre Bölümleme';
    }

    // 2) Enrich each detected clip's title with Ollama (exact timestamps preserved!)
    const status = await this.getOllamaStatus();
    if (status.available && status.selectedModel && captions.length > 0) {
      const clipSummaries = clips
        .map((c, idx) => {
          const snippet = captions
            .filter((cap) => cap.startSec >= c.startSec && cap.startSec < c.endSec)
            .map((cap) => cap.text)
            .join(' ')
            .slice(0, 380);
          return `Soru ${idx + 1} (${Math.round(c.startSec)}s-${Math.round(c.endSec)}s): ${snippet}`;
        })
        .join('\n');

      const prompt = `Aşağıda bir ders videosundaki ${clips.length} farklı sorunun konuşma metinleri var.
Her soru için KISA (3-5 kelimelik) Türkçe konu başlığı yaz (örn: "1. Soru: Tek-Çift Sayılar", "2. Soru: Bölünebilme").
SADECE geçerli JSON döndür:
{"titles": ["1. Soru: ...", "2. Soru: ..."]}

Metinler:
${clipSummaries}`;

      try {
        const res = await fetch(`${OLLAMA_URL}/api/generate`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            model: status.selectedModel,
            prompt,
            format: 'json',
            stream: false,
            keep_alive: 0,
            options: { temperature: 0.2, num_ctx: 2048 },
          }),
        });
        if (res.ok) {
          const data = (await res.json()) as { response?: string };
          const parsed = JSON.parse(data.response || '{}') as {
            titles?: string[];
          };
          if (Array.isArray(parsed.titles)) {
            clips = clips.map((c, idx) => ({
              ...c,
              title:
                typeof parsed.titles?.[idx] === 'string' &&
                parsed.titles[idx].trim()
                  ? parsed.titles[idx].trim()
                  : c.title,
            }));
            method = `${method} + Ollama (${status.selectedModel})`;
          }
        }
      } catch (err) {
        this.logger.warn(`Ollama clip title enrich skipped: ${(err as Error).message}`);
      }
    }

    await this.prisma.videoJob.update({
      where: { id: jobId },
      data: { shortsJson: JSON.stringify(clips) },
    });

    await this.jobLogger.log({
      jobId,
      step: 'SHORTS_DETECT',
      message: `${clips.length} soru klibi tespit edildi (${method})`,
      durationMs: Date.now() - startedAt,
      exitCode: 0,
      meta: {
        method,
        count: clips.length,
        clips: clips.map((c) => ({
          title: c.title,
          startSec: c.startSec,
          endSec: c.endSec,
        })),
      },
    });

    return clips;
  }
}
