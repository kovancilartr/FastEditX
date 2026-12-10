import { Injectable } from '@nestjs/common';

export type ColorProfile =
  | 'NATURAL'
  | 'CRISP_EDU'
  | 'WARM_STUDIO'
  | 'HIGH_CONTRAST';

@Injectable()
export class ColorFilterService {
  /**
   * Returns FFmpeg video filter chain for Mini DaVinci Color presets (eq + unsharp).
   * Designed specifically for math/geometry OBS screen+webcam recordings.
   */
  buildColorFilterChain(profile?: string | null): string[] {
    const p = (profile || 'NATURAL') as ColorProfile;
    if (p === 'CRISP_EDU') {
      // Crisp blackboard/tablet legibility + subtle vibrancy
      return [
        'eq=contrast=1.06:brightness=0.015:saturation=1.12',
        'unsharp=5:5:0.45:5:5:0.0',
      ];
    }
    if (p === 'WARM_STUDIO') {
      // Warm friendly studio skin tone + soft contrast
      return [
        'eq=contrast=1.04:brightness=0.02:saturation=1.16:gamma_r=1.04:gamma_b=0.96',
        'unsharp=3:3:0.3:3:3:0.0',
      ];
    }
    if (p === 'HIGH_CONTRAST') {
      // Punchy social-media TikTok/Reels pop
      return [
        'eq=contrast=1.12:brightness=0.01:saturation=1.22',
        'unsharp=5:5:0.55:5:5:0.0',
      ];
    }
    return [];
  }
}
