import { Injectable, OnModuleInit } from '@nestjs/common';
import * as fs from 'fs';
import * as path from 'path';

@Injectable()
export class StorageService implements OnModuleInit {
  private readonly baseDir: string;
  public readonly rawDir: string;
  public readonly processedDir: string;
  public readonly assetsDir: string;
  public readonly logsDir: string;

  constructor() {
    const configured = process.env.STORAGE_DIR || '../storage';
    this.baseDir = path.isAbsolute(configured)
      ? configured
      : path.resolve(process.cwd(), configured);
    this.rawDir = path.join(this.baseDir, 'raw');
    this.processedDir = path.join(this.baseDir, 'processed');
    this.assetsDir = path.join(this.baseDir, 'assets');
    this.logsDir = path.join(this.baseDir, 'logs');
  }

  onModuleInit() {
    for (const dir of [this.rawDir, this.processedDir, this.assetsDir, this.logsDir]) {
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
    }
  }

  getRawPath(filename: string): string {
    return path.join(this.rawDir, filename);
  }

  getProcessedPath(filename: string): string {
    return path.join(this.processedDir, filename);
  }

  deleteFileIfExists(filePath?: string | null): void {
    if (!filePath) return;
    try {
      if (fs.existsSync(filePath)) {
        fs.unlinkSync(filePath);
      }
    } catch {
      // Ignore cleanup errors
    }
  }
}
