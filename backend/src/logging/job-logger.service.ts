import { Injectable, Logger } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';
import * as os from 'os';
import { PrismaService } from '../prisma/prisma.service';
import { StorageService } from '../storage/storage.service';

export interface LogEntryInput {
  jobId: string;
  level?: 'INFO' | 'WARN' | 'ERROR';
  step: string;
  message: string;
  durationMs?: number;
  command?: string;
  exitCode?: number;
  stderrTail?: string;
  meta?: Record<string, unknown>;
}

@Injectable()
export class JobLoggerService {
  private readonly logger = new Logger(JobLoggerService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: StorageService,
  ) {}

  async log(input: LogEntryInput): Promise<void> {
    const level = input.level || 'INFO';
    const metaJson = input.meta ? JSON.stringify(input.meta) : null;

    // 1. Persist to SQLite
    try {
      await this.prisma.jobLog.create({
        data: {
          jobId: input.jobId,
          level,
          step: input.step,
          message: input.message,
          durationMs: input.durationMs ?? null,
          command: input.command ?? null,
          exitCode: input.exitCode ?? null,
          stderrTail: input.stderrTail ? input.stderrTail.slice(-1500) : null,
          metaJson,
        },
      });
    } catch (err) {
      this.logger.warn(`Failed to write JobLog to DB: ${(err as Error).message}`);
    }

    // 2. Append to daily JSONL file in storage/logs/
    try {
      const dateStr = new Date().toISOString().slice(0, 10);
      const logFile = path.join(this.storage.logsDir, `fasteditx-${dateStr}.jsonl`);
      const line = JSON.stringify({
        ts: new Date().toISOString(),
        jobId: input.jobId,
        level,
        step: input.step,
        message: input.message,
        durationMs: input.durationMs ?? null,
        exitCode: input.exitCode ?? null,
        command: input.command ?? null,
        meta: input.meta ?? null,
        stderrTail: input.stderrTail ? input.stderrTail.slice(-500) : null,
      });
      fs.appendFileSync(logFile, line + '\n', 'utf-8');
    } catch {
      // Ignore file log errors
    }
  }

  getFileSizeMb(filePath?: string | null): number | null {
    if (!filePath) return null;
    try {
      if (fs.existsSync(filePath)) {
        return Number((fs.statSync(filePath).size / (1024 * 1024)).toFixed(2));
      }
    } catch {
      // ignore
    }
    return null;
  }

  async buildDiagnosticReport(jobId: string) {
    const job = await this.prisma.videoJob.findUnique({
      where: { id: jobId },
      include: {
        logs: { orderBy: { createdAt: 'asc' } },
      },
    });
    if (!job) return null;

    // Parse segment statistics if timeline exists
    let segmentStats = {
      total: 0,
      keep: 0,
      cut: 0,
      speed: 0,
      manual: 0,
      microEditsUnder250ms: 0,
    };

    if (job.timelineJson) {
      try {
        const segs = JSON.parse(job.timelineJson) as Array<{
          startSec: number;
          endSec: number;
          action: string;
          source: string;
        }>;
        segmentStats.total = segs.length;
        for (const s of segs) {
          if (s.action === 'KEEP') segmentStats.keep++;
          else if (s.action === 'CUT') segmentStats.cut++;
          else if (s.action === 'SPEED') segmentStats.speed++;
          if (s.source === 'MANUAL') segmentStats.manual++;
          if (s.action !== 'KEEP' && s.endSec - s.startSec < 0.25) {
            segmentStats.microEditsUnder250ms++;
          }
        }
      } catch {
        // ignore
      }
    }

    const rawMb = Number((job.rawSizeBytes / (1024 * 1024)).toFixed(2));
    const ytMb = this.getFileSizeMb(job.youtubePath);
    const ttMb = this.getFileSizeMb(job.tiktokPath);

    const stepTimings = job.logs
      .filter((l) => l.durationMs !== null && l.durationMs > 0 && l.step !== 'COMPLETE')
      .map((l) => ({
        step: l.step,
        durationMs: l.durationMs as number,
        level: l.level,
      }));

    const totalLoggedMs = stepTimings.reduce((acc, s) => acc + s.durationMs, 0);
    const realtimeFactor =
      job.rawDurationSec && job.processingMs && job.processingMs > 0
        ? Number((job.rawDurationSec / (job.processingMs / 1000)).toFixed(2))
        : null;

    const hardware = {
      platform: process.platform,
      arch: process.arch,
      cores: os.cpus().length,
      ramTotalGb: Number((os.totalmem() / 1024 ** 3).toFixed(1)),
    };

    // Build AI-friendly Markdown report
    const mdLines: string[] = [
      `# FastEditX Teşhis & Performans Raporu`,
      ``,
      `## 1. Genel Özet`,
      `- **Job ID:** \`${job.id}\``,
      `- **Başlık:** ${job.title} (\`${job.originalFilename}\`)`,
      `- **Durum:** \`${job.status}\`${job.errorMessage ? ` — Hata: ${job.errorMessage}` : ''}`,
      `- **Donanım:** ${hardware.platform} / ${hardware.arch} • ${hardware.cores} çekirdek • ${hardware.ramTotalGb} GB RAM`,
      `- **Ham Video:** ${job.rawDurationSec?.toFixed(1) ?? '?'} sn • ${rawMb} MB • ${job.fps?.toFixed(2) ?? '?'} fps`,
      `- **YouTube (16:9):** ${job.youtubeDurationSec?.toFixed(1) ?? '-'} sn • ${ytMb ?? '-'} MB`,
      `- **TikTok (9:16):** ${job.tiktokDurationSec?.toFixed(1) ?? '-'} sn • ${ttMb ?? '-'} MB`,
      `- **Toplam Render Süresi:** ${job.processingMs ? `${(job.processingMs / 1000).toFixed(2)} sn` : '-'} ${realtimeFactor ? `(**${realtimeFactor}x realtime**)` : ''}`,
      ``,
      `## 2. Kurgu Ayarları & Segment Analizi`,
      `- **Mod:** \`${job.editMode}\` (Sessiz Hız: ${job.silentSpeed}x, Margin: ${job.marginSec}s, Motion: ${job.useMotionDetection})`,
      `- **Ses:** Denoise=${job.denoiseAudio}, Normalize=${job.normalizeAudio}`,
      `- **Segmentler:** Toplam ${segmentStats.total} | Koru: ${segmentStats.keep} | Kes: ${segmentStats.cut} | Hızlandır: ${segmentStats.speed} | Manuel: ${segmentStats.manual}`,
      `- **Mikro İşlemler (< 0.25 sn):** ${segmentStats.microEditsUnder250ms} adet`,
      ``,
      `## 3. Adım Bazlı Süre & Darboğaz Tablosu`,
      `| Adım | Süre | Pay | Durum | Mesaj |`,
      `|---|---:|---:|---|---|`,
      ...job.logs.map((l) => {
        const dur = l.durationMs ? `${(l.durationMs / 1000).toFixed(2)}s` : '-';
        const pct =
          l.durationMs && totalLoggedMs > 0 && l.step !== 'COMPLETE'
            ? `%${Math.round((l.durationMs / totalLoggedMs) * 100)}`
            : '-';
        return `| \`${l.step}\` | ${dur} | ${pct} | ${l.level} | ${l.message} |`;
      }),
    ];

    const commands = job.logs.filter((l) => l.command);
    if (commands.length > 0) {
      mdLines.push('', '## 4. Çalıştırılan Komutlar');
      for (const c of commands) {
        mdLines.push(`- **${c.step}** (exit: ${c.exitCode ?? 0}, ${c.durationMs ?? 0}ms):`);
        mdLines.push('```bash');
        mdLines.push(c.command || '');
        mdLines.push('```');
        if (c.stderrTail && c.level !== 'INFO') {
          mdLines.push('```text');
          mdLines.push(c.stderrTail);
          mdLines.push('```');
        }
      }
    }

    return {
      jobId: job.id,
      title: job.title,
      status: job.status,
      hardware,
      files: { rawMb, youtubeMb: ytMb, tiktokMb: ttMb },
      timing: {
        processingMs: job.processingMs,
        totalLoggedMs,
        realtimeFactor,
        steps: stepTimings,
      },
      segmentStats,
      logs: job.logs,
      markdown: mdLines.join('\n'),
    };
  }
}
