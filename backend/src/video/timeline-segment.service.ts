import { Injectable } from '@nestjs/common';

export interface FillerWarningItem {
  id: string;
  startSec: number;
  endSec: number;
  word: string;
  kind: 'HESITATION' | 'REPEAT' | 'CUSTOM_WORD';
  contextText?: string;
}

export interface SimpleTimelineSegment {
  id: string;
  startSec: number;
  endSec: number;
  action: 'KEEP' | 'CUT' | 'SPEED';
  speed: number;
  source?: 'AUTO' | 'MANUAL' | 'FILLER';
  label?: string;
  [key: string]: any;
}

export interface SimpleCaption {
  id: string;
  startSec: number;
  endSec: number;
  text: string;
  confidence: number;
}

@Injectable()
export class TimelineSegmentService {
  private normalizeTr(text: string): string {
    return text
      .normalize('NFC')
      .replace(/I/g, 'ı')
      .replace(/İ/g, 'i')
      .toLowerCase()
      .replace(/[^\wçğıöşü\s]/g, ' ')
      .trim();
  }

  /**
   * Parses comma-separated custom watch-words (e.g. "hani, yani, şey, şimdi")
   */
  parseCustomWords(raw?: string | null): string[] {
    if (!raw || !raw.trim()) return [];
    return Array.from(
      new Set(
        raw
          .split(/[,;\n]+/)
          .map((w) => this.normalizeTr(w))
          .filter((w) => w.length >= 2),
      ),
    );
  }

  /**
   * Builds non-destructive reviewable warnings for "ııı / eee" hesitations,
   * immediate stutter repeats, and custom user watch-words.
   */
  buildFillerWarnings(
    detectedFillers: Array<{
      startSec: number;
      endSec: number;
      word: string;
      kind?: string;
    }>,
    captions: SimpleCaption[],
    words: Array<{ s: number; e: number; w: string }> | undefined,
    customWordsRaw?: string | null,
  ): FillerWarningItem[] {
    const warnings: FillerWarningItem[] = [];
    const customList = this.parseCustomWords(customWordsRaw);

    const findContext = (sec: number): string | undefined => {
      const cap = captions.find(
        (c) => sec >= c.startSec - 0.6 && sec <= c.endSec + 0.6,
      );
      return cap?.text;
    };

    for (const f of detectedFillers || []) {
      const dur = f.endSec - f.startSec;
      if (dur < 0.08) continue;
      const isRepeat =
        f.kind === 'REPEAT' || f.word.toLowerCase().startsWith('tekrar:');
      const isCustom = f.kind === 'CUSTOM_WORD';
      warnings.push({
        id: `warn_${Math.round(f.startSec * 1000)}_${Math.round(f.endSec * 1000)}`,
        startSec: Number(f.startSec.toFixed(3)),
        endSec: Number(f.endSec.toFixed(3)),
        word: f.word,
        kind: isRepeat ? 'REPEAT' : isCustom ? 'CUSTOM_WORD' : 'HESITATION',
        contextText: findContext(f.startSec),
      });
    }

    // Also scan word-level timestamps (or captions fallback) against custom watch-words
    if (customList.length > 0) {
      if (words && words.length > 0) {
        for (const w of words) {
          const norm = this.normalizeTr(w.w);
          if (customList.includes(norm)) {
            const s = Math.max(0, Number((w.s - 0.03).toFixed(3)));
            const e = Number((w.e + 0.03).toFixed(3));
            if (e - s >= 0.08) {
              warnings.push({
                id: `cwarn_${Math.round(s * 1000)}_${norm}`,
                startSec: s,
                endSec: e,
                word: w.w.trim(),
                kind: 'CUSTOM_WORD',
                contextText: findContext(s),
              });
            }
          }
        }
      } else {
        for (const cap of captions) {
          const normCap = ` ${this.normalizeTr(cap.text)} `;
          for (const cw of customList) {
            if (normCap.includes(` ${cw} `)) {
              warnings.push({
                id: `cwarn_${Math.round(cap.startSec * 1000)}_${cw}`,
                startSec: Number(cap.startSec.toFixed(3)),
                endSec: Number(cap.endSec.toFixed(3)),
                word: cw,
                kind: 'CUSTOM_WORD',
                contextText: cap.text,
              });
            }
          }
        }
      }
    }

    // Deduplicate overlapping warnings
    warnings.sort((a, b) => a.startSec - b.startSec);
    const deduped: FillerWarningItem[] = [];
    for (const w of warnings) {
      const prev = deduped[deduped.length - 1];
      if (prev && w.startSec <= prev.endSec + 0.05 && prev.word === w.word) {
        prev.endSec = Math.max(prev.endSec, w.endSec);
      } else {
        deduped.push(w);
      }
    }
    return deduped;
  }

  injectFillerCuts<T extends SimpleTimelineSegment>(
    segments: T[],
    fillers: Array<{ startSec: number; endSec: number; word: string }>,
  ): T[] {
    let current = [...segments];

    for (const filler of fillers) {
      const fStart = filler.startSec;
      const fEnd = filler.endSec;
      if (fEnd - fStart < 0.08) continue;

      const next: T[] = [];
      for (const seg of current) {
        if (seg.action === 'CUT' || seg.endSec <= fStart || seg.startSec >= fEnd) {
          next.push(seg);
          continue;
        }
        if (seg.startSec < fStart) {
          next.push({
            ...seg,
            id: `${seg.id}_fl_${Math.random().toString(36).slice(2, 5)}`,
            endSec: Number(fStart.toFixed(3)),
          });
        }
        const cutStart = Math.max(seg.startSec, fStart);
        const cutEnd = Math.min(seg.endSec, fEnd);
        if (cutEnd > cutStart) {
          next.push({
            ...seg,
            id: `filler_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 5)}`,
            startSec: Number(cutStart.toFixed(3)),
            endSec: Number(cutEnd.toFixed(3)),
            action: 'CUT',
            speed: 0,
            source: 'FILLER',
            label: filler.word,
          });
        }
        if (seg.endSec > fEnd) {
          next.push({
            ...seg,
            id: `${seg.id}_fr_${Math.random().toString(36).slice(2, 5)}`,
            startSec: Number(fEnd.toFixed(3)),
          });
        }
      }
      current = next;
    }

    return current.sort((a, b) => a.startSec - b.startSec);
  }

  /**
   * Preserves user manual edits (source === 'MANUAL') across re-analysis runs.
   */
  preserveManualSegments<T extends SimpleTimelineSegment>(
    autoSegments: T[],
    previousTimelineJson: string | null | undefined,
  ): { segments: T[]; preservedCount: number } {
    if (!previousTimelineJson) {
      return { segments: autoSegments, preservedCount: 0 };
    }
    let prev: T[] = [];
    try {
      prev = JSON.parse(previousTimelineJson) as T[];
    } catch {
      return { segments: autoSegments, preservedCount: 0 };
    }
    const manuals = prev.filter(
      (s) => s && s.source === 'MANUAL' && s.endSec - s.startSec >= 0.05,
    );
    if (manuals.length === 0) {
      return { segments: autoSegments, preservedCount: 0 };
    }

    let current = [...autoSegments];
    for (const m of manuals) {
      const mStart = m.startSec;
      const mEnd = m.endSec;
      const next: T[] = [];
      let inserted = false;

      for (const seg of current) {
        if (seg.endSec <= mStart || seg.startSec >= mEnd) {
          next.push(seg);
          continue;
        }
        if (seg.startSec < mStart) {
          next.push({
            ...seg,
            id: `${seg.id}_ml_${Math.random().toString(36).slice(2, 5)}`,
            endSec: Number(mStart.toFixed(3)),
          });
        }
        if (!inserted) {
          next.push({
            ...m,
            startSec: Number(mStart.toFixed(3)),
            endSec: Number(mEnd.toFixed(3)),
            source: 'MANUAL',
          });
          inserted = true;
        }
        if (seg.endSec > mEnd) {
          next.push({
            ...seg,
            id: `${seg.id}_mr_${Math.random().toString(36).slice(2, 5)}`,
            startSec: Number(mEnd.toFixed(3)),
          });
        }
      }
      if (!inserted) {
        next.push({ ...m, source: 'MANUAL' });
      }
      current = next.filter((s) => s.endSec - s.startSec >= 0.02);
    }

    return {
      segments: current.sort((a, b) => a.startSec - b.startSec),
      preservedCount: manuals.length,
    };
  }
}
