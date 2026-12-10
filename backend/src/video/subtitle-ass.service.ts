import { Injectable } from '@nestjs/common';
import * as fs from 'fs';

export interface AssCaptionItem {
  id: string;
  startSec: number;
  endSec: number;
  text: string;
  confidence: number;
}

export interface AssSegmentInput {
  startSec: number;
  endSec: number;
  action: 'KEEP' | 'CUT' | 'SPEED';
  speed: number;
}

const TURKISH_MATH_REPLACEMENTS: Array<[RegExp, string]> = [
  [/\blogaritma\b/gi, 'logaritma'],
  [/\blogaritm[aı]\b/gi, 'logaritma'],
  [/\blog\s+aritma\b/gi, 'logaritma'],
  [/\bt\.?y\.?t\.?\b/gi, 'TYT'],
  [/\ba\.?y\.?t\.?\b/gi, 'AYT'],
  [/\by\.?k\.?s\.?\b/gi, 'YKS'],
  [/\bö\.?s\.?y\.?m\.?\b/gi, 'ÖSYM'],
  [/\bosym\b/gi, 'ÖSYM'],
  [/\bkare\s+kök\b/gi, 'karekök'],
  [/\bkü[pb]\s+kök\b/gi, 'küpkök'],
  [/\bx\s+kare\b/gi, 'x²'],
  [/\bx\s+küp\b/gi, 'x³'],
  [/\by\s+kare\b/gi, 'y²'],
  [/\ba\s+kare\b/gi, 'a²'],
  [/\bb\s+kare\b/gi, 'b²'],
  [/\bfaktöryel\b/gi, 'faktöriyel'],
  [/\btrigonametri\b/gi, 'trigonometri'],
  [/\bhipotenus\b/gi, 'hipotenüs'],
  [/\bpisagör\b/gi, 'Pisagor'],
  [/\böklit\b/gi, 'Öklid'],
  [/\bpolinöm\b/gi, 'polinom'],
  [/\bparaböl\b/gi, 'parabol'],
  [/\bsinus\b/gi, 'sinüs'],
  [/\bkosinus\b/gi, 'kosinüs'],
  [/\bintergal\b/gi, 'integral'],
  [/\btüref\b/gi, 'türev'],
  [/\bfonksyon\b/gi, 'fonksiyon'],
];

@Injectable()
export class SubtitleAssService {
  /**
   * Fixes common Whisper misrecognitions for Turkish mathematics & exam terminology.
   */
  fixTurkishMathTerms(text: string): string {
    let out = text || '';
    for (const [pattern, replacement] of TURKISH_MATH_REPLACEMENTS) {
      out = out.replace(pattern, replacement);
    }
    return out.trim();
  }

  sanitizeCaptions(captions: AssCaptionItem[]): AssCaptionItem[] {
    return (captions || []).map((c) => ({
      ...c,
      text: this.fixTurkishMathTerms(c.text),
    }));
  }

  private formatAssTime(sec: number): string {
    const safe = Math.max(0, sec);
    const h = Math.floor(safe / 3600);
    const m = Math.floor((safe % 3600) / 60);
    const s = Math.floor(safe % 60);
    const cs = Math.min(99, Math.round((safe - Math.floor(safe)) * 100));
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
  }

  /**
   * Generates a CapCut/Hormozi-style word-by-word animated .ass subtitle file
   * remapped accurately to the cut/sped-up output timeline.
   */
  writeRemappedAssFromCaptions(
    captions: AssCaptionItem[],
    segments: AssSegmentInput[],
    outAssPath: string,
    theme = 'KARAOKE_POP',
    position = 'OBS_SAFE',
  ): number {
    const keptRanges: Array<{
      rawStart: number;
      rawEnd: number;
      outStart: number;
      speed: number;
    }> = [];
    let outCursor = 0;

    for (const seg of segments) {
      if (seg.action === 'CUT') continue;
      const spd = seg.action === 'SPEED' ? Math.max(1.1, seg.speed || 3) : 1;
      const dur = Math.max(0, seg.endSec - seg.startSec);
      keptRanges.push({
        rawStart: seg.startSec,
        rawEnd: seg.endSec,
        outStart: outCursor,
        speed: spd,
      });
      outCursor += dur / spd;
    }

    const mapRawTimeToOutput = (rawT: number): number | null => {
      for (const r of keptRanges) {
        if (rawT >= r.rawStart && rawT <= r.rawEnd) {
          return r.outStart + (rawT - r.rawStart) / r.speed;
        }
      }
      let closest: number | null = null;
      let bestDist = Infinity;
      for (const r of keptRanges) {
        const dStart = Math.abs(rawT - r.rawStart);
        const dEnd = Math.abs(rawT - r.rawEnd);
        if (dStart < bestDist) {
          bestDist = dStart;
          closest = r.outStart;
        }
        if (dEnd < bestDist) {
          bestDist = dEnd;
          closest = r.outStart + (r.rawEnd - r.rawStart) / r.speed;
        }
      }
      return bestDist <= 0.35 ? closest : null;
    };

    // OBS_SAFE places subtitles in the sweet spot above bottom-left webcam & TikTok UI
    const posMap: Record<string, { align: number; marginV: number }> = {
      TOP: { align: 8, marginV: 190 },
      CENTER: { align: 5, marginV: 0 },
      OBS_SAFE: { align: 2, marginV: 490 },
      BOTTOM: { align: 2, marginV: 290 },
    };
    const { align, marginV } = posMap[position] || posMap.OBS_SAFE;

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
        bouncePop?: boolean;
      }
    > = {
      KARAOKE_POP: {
        fontSize: 72,
        primary: '&H00FFFFFF',
        outline: '&H00080808',
        back: '&H85000000',
        borderStyle: 1,
        outlineWidth: 6,
        shadow: 3,
        activeColor: '&H0000D4FF&', // Vivid CapCut Gold-Amber
        activeScale: 115,
        bouncePop: true,
      },
      PILL_BOX: {
        fontSize: 62,
        primary: '&H00FFFFFF',
        outline: '&H990F172A',
        back: '&H990F172A',
        borderStyle: 3,
        outlineWidth: 16,
        shadow: 0,
        activeColor: '&H0022E5FF&', // Bright Yellow-Cyan Pill Accent
        activeScale: 108,
        bouncePop: true,
      },
      HORMOZI: {
        fontSize: 70,
        primary: '&H00FFFFFF',
        outline: '&H00000000',
        back: '&H80000000',
        borderStyle: 1,
        outlineWidth: 5,
        shadow: 2,
        activeColor: '&H0015CCFA&',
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
        activeColor: '&H00F8BD38&',
        activeScale: 104,
      },
      NEON: {
        fontSize: 68,
        primary: '&H00FFFFFF',
        outline: '&H00EA3393',
        back: '&H80000000',
        borderStyle: 1,
        outlineWidth: 5,
        shadow: 3,
        activeColor: '&H00F755A8&',
        activeScale: 112,
        bouncePop: true,
      },
      BOXED: {
        fontSize: 60,
        primary: '&H00FFFFFF',
        outline: '&HAA111111',
        back: '&HAA111111',
        borderStyle: 3,
        outlineWidth: 14,
        shadow: 0,
        activeColor: '&H0081B910&',
        activeScale: 105,
      },
    };
    const cfg = themeConfig[theme] || themeConfig.KARAOKE_POP;

    const header = `[Script Info]
ScriptType: v4.00+
PlayResX: 1080
PlayResY: 1920
WrapStyle: 0
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: TikTok,Arial,${cfg.fontSize},${cfg.primary},&H0000FFFF,${cfg.outline},${cfg.back},-1,0,0,0,100,100,0,0,${cfg.borderStyle},${cfg.outlineWidth},${cfg.shadow},${align},64,64,${marginV},1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
`;

    const lines: string[] = [];
    let count = 0;

    for (const cap of captions) {
      const cleanText = this.fixTurkishMathTerms(cap.text);
      if (!cleanText) continue;

      const outStart = mapRawTimeToOutput(cap.startSec);
      const outEnd = mapRawTimeToOutput(cap.endSec);
      if (outStart === null || outEnd === null || outEnd - outStart < 0.08) continue;

      const words = cleanText.split(/\s+/).filter(Boolean);
      if (words.length === 0) continue;

      const totalChars = words.reduce((acc, w) => acc + Math.max(2, w.length), 0);
      let cursor = outStart;
      const totalSpan = outEnd - outStart;

      words.forEach((_, activeIdx) => {
        const wWeight = Math.max(2, words[activeIdx].length) / totalChars;
        const wStart = cursor;
        const wEnd =
          activeIdx === words.length - 1
            ? outEnd
            : Math.min(outEnd, cursor + totalSpan * wWeight);
        cursor = wEnd;

        const formatted = words
          .map((w, j) => {
            const safe = w
              .toLocaleUpperCase('tr-TR')
              .replace(/\\/g, '\\\\')
              .replace(/\{/g, '\\{')
              .replace(/\}/g, '\\}');
            if (j === activeIdx) {
              const anim = cfg.bouncePop
                ? `\\fscx${cfg.activeScale}\\fscy${cfg.activeScale}\\t(0,110,\\fscx106\\fscy106)`
                : `\\fscx${cfg.activeScale}\\fscy${cfg.activeScale}`;
              return `{\\c${cfg.activeColor}${anim}}${safe}{\\c${cfg.primary}&\\fscx100\\fscy100}`;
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
}
