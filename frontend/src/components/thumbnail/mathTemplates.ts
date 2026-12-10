export type MathCoverTheme = "amber" | "crimson" | "emerald" | "violet";

export interface MathTemplateDrawArgs {
  ctx: CanvasRenderingContext2D;
  W: number;
  H: number;
  isVert: boolean;
  bgImg: HTMLImageElement | null;
  theme: MathCoverTheme;
  badgeText: string;
  hookText: string;
  footerText: string;
}

const OBS_THEME_COLORS: Record<
  MathCoverTheme,
  {
    bgTop: string;
    bgBot: string;
    glow: string;
    primary: string;
    secondary: string;
    badgeBg: string;
    badgeText: string;
  }
> = {
  amber: {
    bgTop: "#0f172a",
    bgBot: "#020617",
    glow: "rgba(56, 189, 248, 0.35)",
    primary: "#38bdf8",
    secondary: "#fbbf24",
    badgeBg: "#f59e0b",
    badgeText: "#090d16",
  },
  crimson: {
    bgTop: "#2a0a10",
    bgBot: "#0d0406",
    glow: "rgba(249, 115, 22, 0.42)",
    primary: "#f97316",
    secondary: "#fb7185",
    badgeBg: "#ef4444",
    badgeText: "#ffffff",
  },
  emerald: {
    bgTop: "#052019",
    bgBot: "#020b09",
    glow: "rgba(16, 185, 129, 0.38)",
    primary: "#10b981",
    secondary: "#facc15",
    badgeBg: "#10b981",
    badgeText: "#042f2e",
  },
  violet: {
    bgTop: "#1a0b2e",
    bgBot: "#080412",
    glow: "rgba(168, 85, 247, 0.42)",
    primary: "#a855f7",
    secondary: "#22d3ee",
    badgeBg: "#9333ea",
    badgeText: "#ffffff",
  },
};

function wrapLines(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let cur = "";
  for (const w of words) {
    const test = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(test).width > maxWidth && cur) {
      lines.push(cur);
      cur = w;
    } else {
      cur = test;
    }
  }
  if (cur) lines.push(cur);
  return lines;
}

function drawRoundedImageCover(
  ctx: CanvasRenderingContext2D,
  img: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number,
  radius: number,
) {
  ctx.save();
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, radius);
  ctx.clip();

  const imgRatio = img.width / Math.max(1, img.height);
  const boxRatio = w / Math.max(1, h);
  let dw = w;
  let dh = h;
  let dx = x;
  let dy = y;
  if (imgRatio > boxRatio) {
    dh = h;
    dw = h * imgRatio;
    dx = x - (dw - w) / 2;
  } else {
    dw = w;
    dh = w / imgRatio;
    dy = y - (dh - h) / 2;
  }
  ctx.drawImage(img, dx, dy, dw, dh);
  ctx.restore();
}

/**
 * Şablon 1: Sınav Bandı (TYT / AYT + Konu)
 * Üstte net yüksek kontrastlı sınav şeridi, ortada temiz soru karesi, altta büyük kanca başlığı.
 */
export function renderExamBandMathTemplate({
  ctx,
  W,
  H,
  isVert,
  bgImg,
  theme,
  badgeText,
  hookText,
  footerText,
}: MathTemplateDrawArgs) {
  const c = OBS_THEME_COLORS[theme];

  // Background gradient
  const grad = ctx.createLinearGradient(0, 0, 0, H);
  grad.addColorStop(0, c.bgTop);
  grad.addColorStop(1, c.bgBot);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, W, H);

  // Subtle math grid pattern
  ctx.strokeStyle = "rgba(255,255,255,0.04)";
  ctx.lineWidth = 2;
  const step = isVert ? 60 : 48;
  for (let gx = 0; gx < W; gx += step) {
    ctx.beginPath();
    ctx.moveTo(gx, 0);
    ctx.lineTo(gx, H);
    ctx.stroke();
  }
  for (let gy = 0; gy < H; gy += step) {
    ctx.beginPath();
    ctx.moveTo(0, gy);
    ctx.lineTo(W, gy);
    ctx.stroke();
  }

  // Top Exam Band
  const bandH = isVert ? 190 : 108;
  ctx.fillStyle = c.badgeBg;
  ctx.fillRect(0, 0, W, bandH);
  ctx.fillStyle = c.badgeText;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `900 ${isVert ? 64 : 42}px -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif`;
  ctx.fillText(
    (badgeText || "AYT MATEMATİK • +1 NET").trim().toUpperCase(),
    W / 2,
    bandH / 2 + 2,
  );

  // Middle Framed Question Video Snapshot
  const frameX = isVert ? 56 : 70;
  const frameY = isVert ? bandH + 54 : bandH + 26;
  const frameW = W - frameX * 2;
  const frameH = isVert ? 1040 : 350;

  ctx.save();
  ctx.shadowColor = c.glow;
  ctx.shadowBlur = 40;
  ctx.fillStyle = "#0b0f17";
  ctx.beginPath();
  ctx.roundRect(frameX, frameY, frameW, frameH, 32);
  ctx.fill();
  ctx.restore();

  if (bgImg) {
    drawRoundedImageCover(ctx, bgImg, frameX, frameY, frameW, frameH, 32);
  }
  ctx.strokeStyle = c.primary;
  ctx.lineWidth = isVert ? 8 : 5;
  ctx.beginPath();
  ctx.roundRect(frameX, frameY, frameW, frameH, 32);
  ctx.stroke();

  // Bottom Hook Title
  const hookYBase = frameY + frameH + (isVert ? 115 : 70);
  const titleStr = (hookText || "1 DAKİKADA GARANTİ +1 NET").trim().toUpperCase();
  let fontSize = isVert ? 86 : 56;
  let lines: string[] = [];
  for (const s of isVert ? [86, 74, 64, 54] : [56, 48, 40]) {
    fontSize = s;
    ctx.font = `900 ${s}px -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif`;
    lines = wrapLines(ctx, titleStr, W - 110);
    if (lines.length <= 2) break;
  }
  const lh = Math.round(fontSize * 1.18);
  lines.slice(0, 3).forEach((line, i) => {
    const ly = hookYBase + i * lh;
    ctx.lineWidth = isVert ? 14 : 9;
    ctx.strokeStyle = "#020617";
    ctx.lineJoin = "round";
    ctx.strokeText(line, W / 2, ly);
    ctx.fillStyle = i === 0 ? "#ffffff" : c.secondary;
    ctx.fillText(line, W / 2, ly);
  });

  // Footer Brand Strip
  ctx.font = `800 ${isVert ? 38 : 24}px -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif`;
  ctx.fillStyle = "rgba(226, 232, 240, 0.85)";
  ctx.fillText(
    (footerText || "KOVANCILAR MATEMATİK").trim().toUpperCase(),
    W / 2,
    H - (isVert ? 82 : 34),
  );
}

/**
 * Şablon 2: Soru Odaklı Minimal (Instagram Reels Grid Uyumlu)
 */
export function renderQuestionMinimalTemplate({
  ctx,
  W,
  H,
  isVert,
  bgImg,
  theme,
  badgeText,
  hookText,
  footerText,
}: MathTemplateDrawArgs) {
  const c = OBS_THEME_COLORS[theme];

  // Clean dark slate studio canvas
  ctx.fillStyle = "#0b0f17";
  ctx.fillRect(0, 0, W, H);

  // Full video snapshot in clean center card
  const padX = isVert ? 44 : 56;
  const padTop = isVert ? 240 : 120;
  const padBot = isVert ? 350 : 150;
  const boxW = W - padX * 2;
  const boxH = H - padTop - padBot;

  if (bgImg) {
    drawRoundedImageCover(ctx, bgImg, padX, padTop, boxW, boxH, 36);
  }
  ctx.strokeStyle = "rgba(255,255,255,0.22)";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.roundRect(padX, padTop, boxW, boxH, 36);
  ctx.stroke();

  // Top floating pill badge
  const pillStr = `⚡ ${(badgeText || "60 SANİYEDE ÇÖZÜM").trim().toUpperCase()}`;
  ctx.font = `900 ${isVert ? 44 : 30}px -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif`;
  const pillW = Math.min(W - 90, ctx.measureText(pillStr).width + 72);
  const pillH = isVert ? 92 : 60;
  const pillY = isVert ? 100 : 32;

  ctx.fillStyle = c.badgeBg;
  ctx.beginPath();
  ctx.roundRect((W - pillW) / 2, pillY, pillW, pillH, 999);
  ctx.fill();
  ctx.fillStyle = c.badgeText;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(pillStr, W / 2, pillY + pillH / 2 + 2);

  // Clean bottom headline card
  const titleStr = (hookText || "ÖSYM TARZI ÇÖZÜM").trim().toUpperCase();
  ctx.font = `900 ${isVert ? 68 : 44}px -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif`;
  const lines = wrapLines(ctx, titleStr, W - 120).slice(0, 2);
  const startY = padTop + boxH + (isVert ? 95 : 52);
  lines.forEach((line, i) => {
    ctx.fillStyle = i === 0 ? "#ffffff" : c.primary;
    ctx.fillText(line, W / 2, startY + i * (isVert ? 82 : 52));
  });

  ctx.font = `700 ${isVert ? 32 : 20}px -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif`;
  ctx.fillStyle = "#94a3b8";
  ctx.fillText(
    (footerText || "KOVANCILAR MATEMATİK").trim().toUpperCase(),
    W / 2,
    H - (isVert ? 68 : 26),
  );
}

/**
 * Şablon 3: OBS Neon Tema Uyumlu (Kızıl / Mor / Zümrüt / Mavi)
 */
export function renderObsNeonTemplate({
  ctx,
  W,
  H,
  isVert,
  bgImg,
  theme,
  badgeText,
  hookText,
  footerText,
}: MathTemplateDrawArgs) {
  const c = OBS_THEME_COLORS[theme];

  // Radial neon glow background matching OBS overlays
  const bgGrad = ctx.createLinearGradient(0, 0, W, H);
  bgGrad.addColorStop(0, c.bgTop);
  bgGrad.addColorStop(1, c.bgBot);
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, W, H);

  const orb = ctx.createRadialGradient(
    W * 0.5,
    H * 0.45,
    40,
    W * 0.5,
    H * 0.45,
    W * 0.75,
  );
  orb.addColorStop(0, c.glow);
  orb.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = orb;
  ctx.fillRect(0, 0, W, H);

  // Subtle floating math symbols in corners
  ctx.fillStyle = "rgba(255,255,255,0.06)";
  ctx.font = `900 ${isVert ? 150 : 100}px Georgia, serif`;
  ctx.textAlign = "left";
  ctx.fillText("∑", 40, isVert ? 200 : 120);
  ctx.textAlign = "right";
  ctx.fillText("∫", W - 40, H - (isVert ? 120 : 60));

  // Glowing frame around question frame
  const fx = isVert ? 60 : 80;
  const fy = isVert ? 310 : 130;
  const fw = W - fx * 2;
  const fh = isVert ? 1050 : 370;

  ctx.save();
  ctx.shadowColor = c.primary;
  ctx.shadowBlur = 45;
  ctx.strokeStyle = c.primary;
  ctx.lineWidth = isVert ? 10 : 6;
  ctx.beginPath();
  ctx.roundRect(fx, fy, fw, fh, 38);
  ctx.stroke();
  ctx.restore();

  if (bgImg) {
    drawRoundedImageCover(ctx, bgImg, fx, fy, fw, fh, 38);
  }

  // Top Neon Badge
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = `900 ${isVert ? 58 : 38}px -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif`;
  ctx.fillStyle = c.secondary;
  ctx.shadowColor = c.primary;
  ctx.shadowBlur = 18;
  ctx.fillText(
    (badgeText || "TYT • AYT MATEMATİK").trim().toUpperCase(),
    W / 2,
    isVert ? 175 : 68,
  );
  ctx.shadowBlur = 0;

  // Bottom Neon Hook
  const titleStr = (hookText || "BU SORU ÇIKAR!").trim().toUpperCase();
  ctx.font = `900 ${isVert ? 82 : 52}px -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif`;
  const lines = wrapLines(ctx, titleStr, W - 120).slice(0, 2);
  const baseY = fy + fh + (isVert ? 120 : 68);
  lines.forEach((line, i) => {
    const y = baseY + i * (isVert ? 96 : 60);
    ctx.lineWidth = isVert ? 14 : 9;
    ctx.strokeStyle = "#020617";
    ctx.lineJoin = "round";
    ctx.strokeText(line, W / 2, y);
    ctx.fillStyle = "#ffffff";
    ctx.fillText(line, W / 2, y);
  });

  // Glowing bottom bar + brand
  ctx.fillStyle = c.primary;
  ctx.fillRect(W * 0.28, H - (isVert ? 135 : 54), W * 0.44, 5);
  ctx.font = `900 ${isVert ? 40 : 24}px -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif`;
  ctx.fillStyle = "#e2e8f0";
  ctx.fillText(
    (footerText || "KOVANCILAR MATEMATİK").trim().toUpperCase(),
    W / 2,
    H - (isVert ? 78 : 26),
  );
}
