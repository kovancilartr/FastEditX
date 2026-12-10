import { Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import * as os from 'os';
import { exec } from 'child_process';
import { promisify } from 'util';
import { PrismaService } from '../prisma/prisma.service';

const execAsync = promisify(exec);

export interface ActiveMediaProcess {
  name: string;
  cpuPct: number;
  memMb: number;
}

export interface SystemMetricsSnapshot {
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
  speedFactor: number; // video seconds processed per 1 real second
}

@Injectable()
export class SystemService implements OnModuleInit, OnModuleDestroy {
  private prevCpus = os.cpus();
  private lastCpuUsagePct = 0;
  private lastPerCorePct: number[] = [];
  private timer: NodeJS.Timeout | null = null;
  private cpuModelName = os.cpus()[0]?.model?.trim() || 'CPU';

  constructor(private readonly prisma: PrismaService) {}

  async onModuleInit() {
    if (process.platform === 'darwin') {
      try {
        const { stdout } = await execAsync('sysctl -n machdep.cpu.brand_string');
        if (stdout.trim()) this.cpuModelName = stdout.trim();
      } catch {
        // fallback to os.cpus()[0].model
      }
    }

    this.timer = setInterval(() => this.sampleCpu(), 1000);
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
  }

  private sampleCpu() {
    const curr = os.cpus();
    let totalIdle = 0;
    let totalTick = 0;
    const perCore: number[] = [];

    for (let i = 0; i < curr.length; i++) {
      const prev = this.prevCpus[i] || curr[i];
      const pT = prev.times;
      const cT = curr[i].times;

      const idle = cT.idle - pT.idle;
      const total =
        cT.user -
        pT.user +
        (cT.nice - pT.nice) +
        (cT.sys - pT.sys) +
        (cT.irq - pT.irq) +
        idle;

      totalIdle += idle;
      totalTick += total;
      const corePct = total > 0 ? Math.round(((total - idle) / total) * 100) : 0;
      perCore.push(Math.min(100, Math.max(0, corePct)));
    }

    this.prevCpus = curr;
    this.lastPerCorePct = perCore;
    this.lastCpuUsagePct =
      totalTick > 0
        ? Math.min(100, Math.max(0, Math.round(((totalTick - totalIdle) / totalTick) * 100)))
        : 0;
  }

  private async getActiveMediaProcesses(): Promise<ActiveMediaProcess[]> {
    try {
      const { stdout } = await execAsync('ps -A -o pcpu=,rss=,args=');
      const map = new Map<string, ActiveMediaProcess>();

      for (const line of stdout.split('\n')) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        const match = trimmed.match(/^([\d.]+)\s+(\d+)\s+(.*)$/);
        if (!match) continue;

        const cpuPct = parseFloat(match[1]) || 0;
        const rssKb = parseInt(match[2], 10) || 0;
        const rawArgs = match[3].toLowerCase();

        if (rawArgs.includes('ps -a -o')) continue;

        let label: string | null = null;
        if (rawArgs.includes('auto-editor')) label = 'Auto-Editor';
        else if (rawArgs.includes('ffmpeg')) label = 'FFmpeg';

        if (!label) continue;

        const existing = map.get(label);
        if (existing) {
          existing.cpuPct = Number((existing.cpuPct + cpuPct).toFixed(1));
          existing.memMb = Number((existing.memMb + rssKb / 1024).toFixed(1));
        } else {
          map.set(label, {
            name: label,
            cpuPct: Number(cpuPct.toFixed(1)),
            memMb: Number((rssKb / 1024).toFixed(1)),
          });
        }
      }

      return Array.from(map.values());
    } catch {
      return [];
    }
  }

  private async getRealMemoryUsage(): Promise<{
    totalGb: number;
    usedGb: number;
    usagePct: number;
  }> {
    const totalMem = os.totalmem();
    const totalGb = Number((totalMem / 1024 ** 3).toFixed(1));

    if (process.platform === 'darwin') {
      try {
        const { stdout } = await execAsync('vm_stat');
        const pageSizeMatch = stdout.match(/page size of (\d+) bytes/);
        const pageSize = pageSizeMatch ? parseInt(pageSizeMatch[1], 10) : 16384;

        const readPages = (key: string) => {
          const m = stdout.match(new RegExp(`${key}:\\s+(\\d+)\\.`));
          return m ? parseInt(m[1], 10) : 0;
        };

        const active = readPages('Pages active');
        const wired = readPages('Pages wired down');
        const compressed = readPages('Pages occupied by compressor');
        const usedBytes = (active + wired + compressed) * pageSize;

        if (usedBytes > 0 && usedBytes <= totalMem) {
          return {
            totalGb,
            usedGb: Number((usedBytes / 1024 ** 3).toFixed(1)),
            usagePct: Math.min(100, Math.round((usedBytes / totalMem) * 100)),
          };
        }
      } catch {
        // fallback to os.freemem
      }
    }

    const usedMem = totalMem - os.freemem();
    return {
      totalGb,
      usedGb: Number((usedMem / 1024 ** 3).toFixed(1)),
      usagePct: Math.round((usedMem / totalMem) * 100),
    };
  }

  private async estimateSpeedFactor(): Promise<number> {
    const cores = os.cpus().length || 4;
    const isAppleSilicon = process.platform === 'darwin' && process.arch === 'arm64';

    // Hardware baseline (video seconds processed per 1 wall-clock second)
    let baseline = isAppleSilicon
      ? Math.min(8, Math.max(2.2, cores * 0.42))
      : Math.min(5, Math.max(1.0, cores * 0.25));

    // Blend with actual historical performance on this machine
    try {
      const recent = await this.prisma.videoJob.findMany({
        where: {
          status: 'COMPLETED',
          rawDurationSec: { gt: 5 },
          processingMs: { gt: 1000 },
        },
        orderBy: { updatedAt: 'desc' },
        take: 5,
        select: { rawDurationSec: true, processingMs: true, outputTiktok: true },
      });

      if (recent.length > 0) {
        const ratios = recent
          .map((j) => {
            const dur = j.rawDurationSec || 0;
            const sec = (j.processingMs || 1) / 1000;
            return dur / sec;
          })
          .filter((r) => r > 0.2 && r < 40);

        if (ratios.length > 0) {
          const avg = ratios.reduce((a, b) => a + b, 0) / ratios.length;
          baseline = Number((baseline * 0.25 + avg * 0.75).toFixed(2));
        }
      }
    } catch {
      // ignore DB errors
    }

    return Number(baseline.toFixed(2));
  }

  async getSnapshot(): Promise<SystemMetricsSnapshot> {
    const cores = os.cpus().length;
    const [activeProcesses, speedFactor, mem] = await Promise.all([
      this.getActiveMediaProcesses(),
      this.estimateSpeedFactor(),
      this.getRealMemoryUsage(),
    ]);

    return {
      cpuModel: this.cpuModelName,
      arch: process.arch,
      platform: process.platform,
      cores,
      cpuUsagePct: this.lastCpuUsagePct,
      perCorePct:
        this.lastPerCorePct.length > 0
          ? this.lastPerCorePct
          : Array(cores).fill(this.lastCpuUsagePct),
      memTotalGb: mem.totalGb,
      memUsedGb: mem.usedGb,
      memUsagePct: mem.usagePct,
      loadAvg1m: Number((os.loadavg()[0] || 0).toFixed(2)),
      activeProcesses,
      speedFactor,
    };
  }
}
