import { Injectable } from '@nestjs/common';

export type TransitionEffect =
  | 'none'
  // CapCut Popular & Custom Shaders
  | 'hblur'
  | 'hlwind'
  | 'hrwind'
  | 'vuwind'
  | 'vdwind'
  | 'custom_glitch'
  | 'custom_flash'
  | 'custom_whip'
  // Classic & Cinematic
  | 'fade'
  | 'fadeblack'
  | 'fadewhite'
  | 'fadegrays'
  | 'fadefast'
  | 'dissolve'
  // Slide & Wipe
  | 'slideleft'
  | 'slideright'
  | 'slideup'
  | 'slidedown'
  | 'wipeleft'
  | 'wiperight'
  | 'wipeup'
  | 'wipedown'
  | 'smoothleft'
  | 'smoothright'
  | 'smoothup'
  | 'smoothdown'
  // Cover & Reveal
  | 'coverleft'
  | 'coverright'
  | 'coverup'
  | 'coverdown'
  | 'revealleft'
  | 'revealright'
  | 'revealup'
  | 'revealdown'
  // Zoom, Diagonal & Geometric
  | 'zoomin'
  | 'circleopen'
  | 'circleclose'
  | 'circlecrop'
  | 'rectcrop'
  | 'radial'
  | 'pixelize'
  | 'squeezeh'
  | 'squeezev'
  | 'diagtl'
  | 'diagtr'
  | 'diagbl'
  | 'diagbr'
  | 'horzopen'
  | 'vertopen'
  | 'hlslice'
  | 'vuslice'
  // Legacy alias (mapped safely to vuslice)
  | 'vertblinds';

const NATIVE_XFADE_SET = new Set<string>([
  'fade',
  'wipeleft',
  'wiperight',
  'wipeup',
  'wipedown',
  'slideleft',
  'slideright',
  'slideup',
  'slidedown',
  'circlecrop',
  'rectcrop',
  'distance',
  'fadeblack',
  'fadewhite',
  'radial',
  'smoothleft',
  'smoothright',
  'smoothup',
  'smoothdown',
  'circleopen',
  'circleclose',
  'vertopen',
  'vertclose',
  'horzopen',
  'horzclose',
  'dissolve',
  'pixelize',
  'diagtl',
  'diagtr',
  'diagbl',
  'diagbr',
  'hlslice',
  'hrslice',
  'vuslice',
  'vdslice',
  'hblur',
  'fadegrays',
  'wipetl',
  'wipetr',
  'wipebl',
  'wipebr',
  'squeezeh',
  'squeezev',
  'zoomin',
  'fadefast',
  'fadeslow',
  'hlwind',
  'hrwind',
  'vuwind',
  'vdwind',
  'coverleft',
  'coverright',
  'coverup',
  'coverdown',
  'revealleft',
  'revealright',
  'revealup',
  'revealdown',
]);

@Injectable()
export class TransitionBuilderService {
  /**
   * Builds a verified FFmpeg 9.1 xfade filter string for any built-in or custom math transition.
   */
  buildXfadeFilter(
    prevPad: string,
    nextPad: string,
    outPad: string,
    transition: string | undefined,
    durationSec: number,
    offsetSec: number,
  ): string {
    const dur = durationSec.toFixed(3);
    const off = offsetSec.toFixed(3);
    const tr = (transition || 'fade').trim();

    if (tr === 'custom_flash') {
      // Camera exposure spike white flash at midpoint P=0.5
      const expr =
        'min(255,if(lt(P,0.5),A+255*pow(P*2,2),B+255*pow((1-P)*2,2)))';
      return `[${prevPad}][${nextPad}]xfade=transition=custom:duration=${dur}:offset=${off}:expr='${expr}'[${outPad}]`;
    }

    if (tr === 'custom_glitch') {
      // Digital horizontal band slice glitch switch
      const expr =
        'if(gt(sin(Y*0.18+P*45)*0.5+0.5,1-P),B,A)';
      return `[${prevPad}][${nextPad}]xfade=transition=custom:duration=${dur}:offset=${off}:expr='${expr}'[${outPad}]`;
    }

    if (tr === 'custom_whip') {
      // Smooth cubic-eased fast horizontal whip wipe
      const expr =
        'if(lt(X/W,P*P*(3-2*P)),B,A)';
      return `[${prevPad}][${nextPad}]xfade=transition=custom:duration=${dur}:offset=${off}:expr='${expr}'[${outPad}]`;
    }

    // Legacy safe alias (vertblinds doesn't exist in FFmpeg 9.1 -> use vuslice)
    const mapped = tr === 'vertblinds' ? 'vuslice' : tr;
    const safeTransition = NATIVE_XFADE_SET.has(mapped) ? mapped : 'fade';

    return `[${prevPad}][${nextPad}]xfade=transition=${safeTransition}:duration=${dur}:offset=${off}[${outPad}]`;
  }
}
