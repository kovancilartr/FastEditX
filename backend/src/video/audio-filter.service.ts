import { Injectable } from '@nestjs/common';

export type AudioProfile = 'NATURAL' | 'STUDIO_VOICE' | 'PODCAST_WARM';

export interface MasterAudioOptions {
  denoiseAudio: boolean;
  normalizeAudio: boolean;
  audioProfile?: string | null;
  useAiDenoise?: boolean;
}

@Injectable()
export class AudioFilterService {
  /**
   * Builds a Premiere-style micro De-Click envelope (15ms in / 18ms out half-sine)
   * to eliminate abrupt zero-crossing pops/clicks at cut boundaries without dipping word attacks.
   */
  buildMicroDeclickFades(outDur: number): string[] {
    if (outDur <= 0.05) return [];
    const fadeInD = Math.min(0.015, outDur * 0.2);
    const fadeOutD = Math.min(0.018, outDur * 0.22);
    const fadeOutSt = Math.max(0.005, outDur - fadeOutD);
    return [
      `afade=t=in:d=${fadeInD.toFixed(3)}:curve=hsin`,
      `afade=t=out:st=${fadeOutSt.toFixed(3)}:d=${fadeOutD.toFixed(3)}:curve=hsin`,
    ];
  }

  /**
   * Chains FFmpeg atempo filters (each atempo accepts 0.5..2.0) for arbitrary speed ratios.
   */
  buildAtempoChain(speed: number): string {
    const parts: string[] = [];
    let rem = Math.max(0.5, Math.min(16, speed));
    while (rem > 2.0) {
      parts.push('atempo=2.0');
      rem /= 2.0;
    }
    while (rem < 0.5) {
      parts.push('atempo=0.5');
      rem /= 0.5;
    }
    parts.push(`atempo=${rem.toFixed(3)}`);
    return parts.join(',');
  }

  /**
   * Builds the master FFmpeg audio filter chain according to the selected voice profile:
   * - NATURAL: Light highpass + afftdn + -14 LUFS loudness normalization
   * - STUDIO_VOICE (Eğitmen Stüdyo Sesi): Rumble cut + de-mud EQ + 3.2kHz speech clarity + broadcast compressor + -14 LUFS
   * - PODCAST_WARM: Warm low-mid body + presence + smooth dynamics + -14 LUFS
   */
  buildMasterAudioChain(opts: MasterAudioOptions): string[] {
    const profile = (opts.audioProfile || 'NATURAL') as AudioProfile;
    const filters: string[] = [];

    if (profile === 'STUDIO_VOICE') {
      if (!opts.useAiDenoise) {
        filters.push('highpass=f=85');
        if (opts.denoiseAudio) {
          filters.push('afftdn=nf=-24');
        }
      }
      // Remove boxy desk/room mud around 240Hz, add crisp teacher clarity around 3.2kHz
      filters.push(
        'equalizer=f=240:t=q:w=1.2:g=-2.5',
        'equalizer=f=3200:t=q:w=1.1:g=3.0',
        'acompressor=threshold=-18dB:ratio=3.2:attack=8:release=120:makeup=2',
      );
      if (opts.normalizeAudio && !opts.useAiDenoise) {
        filters.push('loudnorm=I=-14:TP=-1.5:LRA=8');
      }
      return filters;
    }

    if (profile === 'PODCAST_WARM') {
      if (!opts.useAiDenoise) {
        filters.push('highpass=f=70');
        if (opts.denoiseAudio) {
          filters.push('afftdn=nf=-22');
        }
      }
      filters.push(
        'equalizer=f=140:t=q:w=1.0:g=2.5',
        'equalizer=f=2800:t=q:w=1.2:g=2.0',
        'acompressor=threshold=-20dB:ratio=3.5:attack=10:release=140:makeup=2.5',
      );
      if (opts.normalizeAudio && !opts.useAiDenoise) {
        filters.push('loudnorm=I=-14:TP=-1.5:LRA=7');
      }
      return filters;
    }

    // Default NATURAL profile
    if (opts.denoiseAudio && !opts.useAiDenoise) {
      filters.push('highpass=f=80', 'afftdn=nf=-25');
    }
    if (opts.normalizeAudio && !opts.useAiDenoise) {
      filters.push('loudnorm=I=-14:TP=-1.5:LRA=11');
    }
    return filters;
  }

  /**
   * Builds FFmpeg filter_complex lines to mix a background music track (A2) under main voice (A1)
   * with optional Premiere-style Auto-Ducking via sidechaincompress:
   * whenever the teacher speaks on A1, A2 smoothly ducks down (~-14 dB) and swells back up in pauses.
   */
  buildAutoDuckingMix(
    voicePad: string,
    musicInputIdx: number,
    outPad: string,
    opts: { volume: number; autoDuck: boolean; durationSec: number },
  ): string[] {
    const vol = Math.min(0.45, Math.max(0.02, opts.volume || 0.14));
    const fadeOutStart = Math.max(0, opts.durationSec - 1.5);
    const musicPrep = `[${musicInputIdx}:a]aresample=48000,aformat=channel_layouts=stereo,volume=${vol.toFixed(3)},afade=t=in:d=0.8,afade=t=out:st=${fadeOutStart.toFixed(2)}:d=1.5[bg_prep]`;

    if (opts.autoDuck) {
      return [
        musicPrep,
        `[${voicePad}]asplit=2[v_mix][v_sc]`,
        `[bg_prep][v_sc]sidechaincompress=threshold=0.025:ratio=6:attack=40:release=420:makeup=1[bg_ducked]`,
        `[v_mix][bg_ducked]amix=inputs=2:duration=first:dropout_transition=2:normalize=0[${outPad}]`,
      ];
    }

    return [
      musicPrep,
      `[${voicePad}][bg_prep]amix=inputs=2:duration=first:dropout_transition=2:normalize=0[${outPad}]`,
    ];
  }
}
