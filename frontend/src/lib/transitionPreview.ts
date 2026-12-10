import { TransitionEffect } from "@/types/fasteditx";

const KEYFRAMES_MAP: Partial<Record<Exclude<TransitionEffect, "none">, Keyframe[]>> = {
  // CapCut Popular & Custom
  hblur: [
    { filter: "blur(16px) saturate(1.2)", transform: "scaleX(1.08)", opacity: 0.4 },
    { filter: "blur(0px) saturate(1)", transform: "scaleX(1)", opacity: 1 },
  ],
  hlwind: [
    { transform: "translateX(28%) skewX(-12deg)", filter: "blur(8px)", opacity: 0.25 },
    { transform: "translateX(0%) skewX(0deg)", filter: "blur(0px)", opacity: 1 },
  ],
  hrwind: [
    { transform: "translateX(-28%) skewX(12deg)", filter: "blur(8px)", opacity: 0.25 },
    { transform: "translateX(0%) skewX(0deg)", filter: "blur(0px)", opacity: 1 },
  ],
  vuwind: [
    { transform: "translateY(28%)", filter: "blur(8px)", opacity: 0.25 },
    { transform: "translateY(0%)", filter: "blur(0px)", opacity: 1 },
  ],
  vdwind: [
    { transform: "translateY(-28%)", filter: "blur(8px)", opacity: 0.25 },
    { transform: "translateY(0%)", filter: "blur(0px)", opacity: 1 },
  ],
  custom_glitch: [
    { transform: "translateX(-12px) skewX(8deg)", filter: "hue-rotate(90deg) contrast(2.2)", opacity: 0.5 },
    { transform: "translateX(10px) skewX(-6deg)", filter: "hue-rotate(-70deg) contrast(1.8)", opacity: 0.8 },
    { transform: "translateX(0px) skewX(0deg)", filter: "none", opacity: 1 },
  ],
  custom_flash: [
    { filter: "brightness(4.5) contrast(1.2)", opacity: 0.85 },
    { filter: "brightness(1) contrast(1)", opacity: 1 },
  ],
  custom_whip: [
    { transform: "translateX(45%) scaleX(1.12)", filter: "blur(10px)", opacity: 0.3 },
    { transform: "translateX(0%) scaleX(1)", filter: "blur(0px)", opacity: 1 },
  ],
  // Classic & Cinematic
  fade: [{ opacity: 0.1 }, { opacity: 1 }],
  fadefast: [{ opacity: 0.15 }, { opacity: 1 }],
  fadeblack: [
    { opacity: 0.05, filter: "brightness(0)" },
    { opacity: 1, filter: "brightness(1)" },
  ],
  fadewhite: [
    { opacity: 0.15, filter: "brightness(3.5)" },
    { opacity: 1, filter: "brightness(1)" },
  ],
  fadegrays: [
    { filter: "grayscale(1) contrast(1.3)", opacity: 0.25 },
    { filter: "grayscale(0) contrast(1)", opacity: 1 },
  ],
  dissolve: [
    { opacity: 0.15, filter: "contrast(1.4)" },
    { opacity: 1, filter: "contrast(1)" },
  ],
  // Slide & Wipe
  slideleft: [
    { transform: "translateX(35%)", opacity: 0.25 },
    { transform: "translateX(0%)", opacity: 1 },
  ],
  slideright: [
    { transform: "translateX(-35%)", opacity: 0.25 },
    { transform: "translateX(0%)", opacity: 1 },
  ],
  slideup: [
    { transform: "translateY(35%)", opacity: 0.25 },
    { transform: "translateY(0%)", opacity: 1 },
  ],
  slidedown: [
    { transform: "translateY(-35%)", opacity: 0.25 },
    { transform: "translateY(0%)", opacity: 1 },
  ],
  wipeleft: [{ clipPath: "inset(0 0 0 100%)" }, { clipPath: "inset(0 0 0 0)" }],
  wiperight: [{ clipPath: "inset(0 100% 0 0)" }, { clipPath: "inset(0 0 0 0)" }],
  wipeup: [{ clipPath: "inset(100% 0 0 0)" }, { clipPath: "inset(0 0 0 0)" }],
  wipedown: [{ clipPath: "inset(0 0 100% 0)" }, { clipPath: "inset(0 0 0 0)" }],
  smoothleft: [
    { transform: "translateX(20%)", opacity: 0.2, filter: "blur(6px)" },
    { transform: "translateX(0%)", opacity: 1, filter: "blur(0px)" },
  ],
  smoothright: [
    { transform: "translateX(-20%)", opacity: 0.2, filter: "blur(6px)" },
    { transform: "translateX(0%)", opacity: 1, filter: "blur(0px)" },
  ],
  smoothup: [
    { transform: "translateY(20%)", opacity: 0.2, filter: "blur(6px)" },
    { transform: "translateY(0%)", opacity: 1, filter: "blur(0px)" },
  ],
  smoothdown: [
    { transform: "translateY(-20%)", opacity: 0.2, filter: "blur(6px)" },
    { transform: "translateY(0%)", opacity: 1, filter: "blur(0px)" },
  ],
  // Cover & Reveal
  coverleft: [{ transform: "translateX(45%)" }, { transform: "translateX(0%)" }],
  coverright: [{ transform: "translateX(-45%)" }, { transform: "translateX(0%)" }],
  coverup: [{ transform: "translateY(45%)" }, { transform: "translateY(0%)" }],
  coverdown: [{ transform: "translateY(-45%)" }, { transform: "translateY(0%)" }],
  revealleft: [{ clipPath: "inset(0 0 0 85%)", opacity: 0.5 }, { clipPath: "inset(0 0 0 0)", opacity: 1 }],
  revealright: [{ clipPath: "inset(0 85% 0 0)", opacity: 0.5 }, { clipPath: "inset(0 0 0 0)", opacity: 1 }],
  revealup: [{ clipPath: "inset(85% 0 0 0)", opacity: 0.5 }, { clipPath: "inset(0 0 0 0)", opacity: 1 }],
  revealdown: [{ clipPath: "inset(0 0 85% 0)", opacity: 0.5 }, { clipPath: "inset(0 0 0 0)", opacity: 1 }],
  // Zoom, Diagonal & Geometric
  zoomin: [
    { transform: "scale(1.45)", opacity: 0.25 },
    { transform: "scale(1)", opacity: 1 },
  ],
  circleopen: [
    { clipPath: "circle(5% at 50% 50%)" },
    { clipPath: "circle(75% at 50% 50%)" },
  ],
  circleclose: [
    { clipPath: "circle(75% at 50% 50%)", opacity: 0.2 },
    { clipPath: "circle(100% at 50% 50%)", opacity: 1 },
  ],
  circlecrop: [
    { clipPath: "circle(8% at 50% 50%)", opacity: 0.4 },
    { clipPath: "circle(80% at 50% 50%)", opacity: 1 },
  ],
  rectcrop: [
    { clipPath: "inset(35% 35% 35% 35%)", opacity: 0.4 },
    { clipPath: "inset(0 0 0 0)", opacity: 1 },
  ],
  radial: [
    { opacity: 0.15, filter: "blur(10px)" },
    { opacity: 1, filter: "blur(0px)" },
  ],
  pixelize: [
    { filter: "blur(12px) contrast(1.8)", opacity: 0.4 },
    { filter: "blur(0px) contrast(1)", opacity: 1 },
  ],
  squeezeh: [
    { transform: "scaleX(0.15)", opacity: 0.3 },
    { transform: "scaleX(1)", opacity: 1 },
  ],
  squeezev: [
    { transform: "scaleY(0.15)", opacity: 0.3 },
    { transform: "scaleY(1)", opacity: 1 },
  ],
  diagtl: [
    { clipPath: "polygon(0 0, 15% 0, 0 15%)", opacity: 0.3 },
    { clipPath: "polygon(0 0, 100% 0, 100% 100%, 0 100%)", opacity: 1 },
  ],
  diagtr: [
    { clipPath: "polygon(85% 0, 100% 0, 100% 15%)", opacity: 0.3 },
    { clipPath: "polygon(0 0, 100% 0, 100% 100%, 0 100%)", opacity: 1 },
  ],
  diagbl: [
    { clipPath: "polygon(0 85%, 15% 100%, 0 100%)", opacity: 0.3 },
    { clipPath: "polygon(0 0, 100% 0, 100% 100%, 0 100%)", opacity: 1 },
  ],
  diagbr: [
    { clipPath: "polygon(100% 85%, 100% 100%, 85% 100%)", opacity: 0.3 },
    { clipPath: "polygon(0 0, 100% 0, 100% 100%, 0 100%)", opacity: 1 },
  ],
  horzopen: [
    { clipPath: "inset(45% 0 45% 0)", opacity: 0.25 },
    { clipPath: "inset(0 0 0 0)", opacity: 1 },
  ],
  vertopen: [
    { clipPath: "inset(0 45% 0 45%)", opacity: 0.25 },
    { clipPath: "inset(0 0 0 0)", opacity: 1 },
  ],
  hlslice: [
    { clipPath: "inset(0 0 0 100%)", filter: "blur(4px)" },
    { clipPath: "inset(0 0 0 0)", filter: "blur(0px)" },
  ],
  vuslice: [
    { clipPath: "inset(100% 0 0 0)", filter: "blur(4px)" },
    { clipPath: "inset(0 0 0 0)", filter: "blur(0px)" },
  ],
  vertblinds: [
    { clipPath: "inset(0 45% 0 45%)", opacity: 0.2 },
    { clipPath: "inset(0 0 0 0)", opacity: 1 },
  ],
};

export function runTransitionPreviewAnimation(
  el: HTMLElement | null,
  tr: TransitionEffect,
  durationSec = 0.6,
) {
  if (!el || !tr || tr === "none") return;
  el.getAnimations().forEach((a) => a.cancel());
  const frames = KEYFRAMES_MAP[tr] || [{ opacity: 0.15 }, { opacity: 1 }];
  el.animate(frames, {
    duration: Math.round(Math.max(0.18, durationSec) * 1000),
    easing: "cubic-bezier(0.22, 1, 0.36, 1)",
  });
}
