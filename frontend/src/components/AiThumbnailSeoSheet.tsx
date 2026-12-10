"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import {
  Download,
  Image as ImageIcon,
  Wand2,
  Upload,
  Trash2,
  MonitorPlay,
  Smartphone,
  Maximize2,
  X,
} from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { VideoJob } from "@/types/fasteditx";
import {
  deleteChannelLogo,
  fetchLogoStatus,
  getChannelLogoUrl,
  getVideoFrameUrl,
  uploadChannelLogo,
} from "@/lib/api";
import {
  renderExamBandMathTemplate,
  renderObsNeonTemplate,
  renderQuestionMinimalTemplate,
} from "@/components/thumbnail/mathTemplates";

interface AiThumbnailSeoSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  job: VideoJob | null;
  currentVideoTime: number;
  defaultVertical?: boolean;
}

type CoverTheme = "amber" | "crimson" | "emerald" | "violet";
type CoverFormat = "youtube" | "vertical";
type CoverTemplate =
  | "video"
  | "kovancilar"
  | "exam_band"
  | "question_minimal"
  | "obs_neon";

const THEME_PALETTES: Record<
  CoverTheme,
  {
    label: string;
    badgeBg: string;
    badgeText: string;
    accent: string;
    gradStart: string;
    dot: string;
  }
> = {
  amber: {
    label: "Sarı / Siyah",
    badgeBg: "#f59e0b",
    badgeText: "#090d16",
    accent: "#fbbf24",
    gradStart: "rgba(10, 14, 24, 0.92)",
    dot: "bg-amber-400",
  },
  crimson: {
    label: "Kırmızı / Vurgu",
    badgeBg: "#ef4444",
    badgeText: "#ffffff",
    accent: "#f87171",
    gradStart: "rgba(24, 8, 12, 0.92)",
    dot: "bg-rose-500",
  },
  emerald: {
    label: "Zümrüt / Eğitim",
    badgeBg: "#10b981",
    badgeText: "#052e16",
    accent: "#34d399",
    gradStart: "rgba(6, 22, 18, 0.92)",
    dot: "bg-emerald-400",
  },
  violet: {
    label: "Neon Mor",
    badgeBg: "#a855f7",
    badgeText: "#ffffff",
    accent: "#c084fc",
    gradStart: "rgba(18, 10, 32, 0.92)",
    dot: "bg-violet-400",
  },
};

function wrapCanvasText(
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

export function AiThumbnailSeoSheet({
  open,
  onOpenChange,
  job,
  currentVideoTime,
  defaultVertical = false,
}: AiThumbnailSeoSheetProps) {
  const [template, setTemplate] = useState<CoverTemplate>(
    defaultVertical ? "exam_band" : "video",
  );
  const [format, setFormat] = useState<CoverFormat>(
    defaultVertical ? "vertical" : "youtube",
  );
  const [frameSec, setFrameSec] = useState(5);
  const [hookText, setHookText] = useState("");
  const [badgeText, setBadgeText] = useState("TYT • AYT MATEMATİK");
  const [footerText, setFooterText] = useState("KOVANCILAR MATEMATİK  •  +1 NET");
  const [theme, setTheme] = useState<CoverTheme>("amber");

  const [hasLogo, setHasLogo] = useState(false);
  const [logoVersion, setLogoVersion] = useState(1);
  const [uploadingLogo, setUploadingLogo] = useState(false);
  const [logoSize, setLogoSize] = useState(210);
  const [logoRight, setLogoRight] = useState(24);
  const [logoTop, setLogoTop] = useState(16);
  const [logoCircleMask, setLogoCircleMask] = useState(true);
  const [lightboxSrc, setLightboxSrc] = useState<string | null>(null);

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const logoInputRef = useRef<HTMLInputElement>(null);

  // Restore saved preferences from localStorage
  useEffect(() => {
    try {
      const raw = localStorage.getItem("fasteditx_thumb_logo_cfg");
      if (raw) {
        const cfg = JSON.parse(raw) as {
          size?: number;
          right?: number;
          top?: number;
          circle?: boolean;
          badge?: string;
          footer?: string;
          theme?: CoverTheme;
        };
        if (typeof cfg.size === "number") setLogoSize(cfg.size);
        if (typeof cfg.right === "number") setLogoRight(cfg.right);
        if (typeof cfg.top === "number") setLogoTop(cfg.top);
        if (typeof cfg.circle === "boolean") setLogoCircleMask(cfg.circle);
        if (typeof cfg.badge === "string") setBadgeText(cfg.badge);
        if (typeof cfg.footer === "string") setFooterText(cfg.footer);
        if (cfg.theme && cfg.theme in THEME_PALETTES) setTheme(cfg.theme);
      }
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    try {
      localStorage.setItem(
        "fasteditx_thumb_logo_cfg",
        JSON.stringify({
          size: logoSize,
          right: logoRight,
          top: logoTop,
          circle: logoCircleMask,
          badge: badgeText,
          footer: footerText,
          theme,
        }),
      );
    } catch {
      // ignore
    }
  }, [logoSize, logoRight, logoTop, logoCircleMask, badgeText, footerText, theme]);

  useEffect(() => {
    if (!open || !job) return;
    if (defaultVertical) {
      setFormat("vertical");
      setTemplate((prev) => (prev === "video" ? "exam_band" : prev));
    }
    setFrameSec(
      currentVideoTime > 0.5
        ? Number(currentVideoTime.toFixed(1))
        : Math.min(10, Math.floor((job.rawDurationSec || 20) * 0.15)),
    );
    fetchLogoStatus()
      .then((r) => setHasLogo(r.exists))
      .catch(() => {});
    setHookText((prev) => prev || job.title.toUpperCase());
  }, [open, job?.id, defaultVertical]);

  const drawCoverToCanvas = useCallback(
    (
      canvas: HTMLCanvasElement,
      targetFormat: CoverFormat,
      bgImg: HTMLImageElement | null,
      logoImg: HTMLImageElement | null,
    ) => {
      const ctx = canvas.getContext("2d");
      if (!ctx || !job) return;

      const isVert = targetFormat === "vertical";
      const W = isVert ? 1080 : 1280;
      const H = isVert ? 1920 : 720;
      canvas.width = W;
      canvas.height = H;

      const pal = THEME_PALETTES[theme];
      ctx.clearRect(0, 0, W, H);

      if (
        template === "exam_band" ||
        template === "question_minimal" ||
        template === "obs_neon"
      ) {
        const args = {
          ctx,
          W,
          H,
          isVert,
          bgImg,
          theme,
          badgeText,
          hookText: hookText || job.title,
          footerText,
        };
        if (template === "exam_band") renderExamBandMathTemplate(args);
        else if (template === "question_minimal")
          renderQuestionMinimalTemplate(args);
        else renderObsNeonTemplate(args);
        return;
      }

      if (template === "kovancilar") {
        // ==================== KOVANCILAR MATEMATİK (+1 NET) SARI-SİYAH HALFTONE ŞABLONU ====================
        ctx.fillStyle = "#09090b";
        ctx.fillRect(0, 0, W, H);

        // Diagonal slanted bright yellow banner across center
        ctx.save();
        ctx.translate(W / 2, H * (isVert ? 0.52 : 0.56));
        ctx.rotate(-0.11);
        const stripW = W * 1.45;
        const stripH = isVert ? 740 : 380;
        ctx.fillStyle = "#facc15";
        ctx.fillRect(-stripW / 2, -stripH / 2, stripW, stripH);

        // Comic halftone dots along top & bottom edges of the yellow strip
        ctx.fillStyle = "#09090b";
        const dotStep = isVert ? 26 : 20;
        for (let dx = -stripW / 2; dx < stripW / 2; dx += dotStep) {
          for (let row = 0; row < 4; row++) {
            const r = Math.max(2, (4 - row) * (isVert ? 2.4 : 1.9));
            ctx.beginPath();
            ctx.arc(dx + (row % 2) * (dotStep / 2), -stripH / 2 + 12 + row * 18, r, 0, Math.PI * 2);
            ctx.fill();
            ctx.beginPath();
            ctx.arc(dx + (row % 2) * (dotStep / 2), stripH / 2 - 12 - row * 18, r, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.restore();

        // Top yellow bold header (Exam / Subject badge)
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        const topLabel = (badgeText || "AYT MATEMATİK").trim().toUpperCase();
        ctx.font = `900 ${isVert ? 92 : 68}px -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif`;
        ctx.fillStyle = "#facc15";
        ctx.shadowColor = "rgba(0,0,0,0.8)";
        ctx.shadowBlur = 14;
        ctx.fillText(topLabel, W / 2, isVert ? 260 : 96);
        ctx.shadowColor = "transparent";

        // Tilted red "Kovancılar Matematik" ribbon (top-left of yellow strip)
        ctx.save();
        const ribX = isVert ? W * 0.34 : W * 0.27;
        const ribY = isVert ? 590 : 210;
        ctx.translate(ribX, ribY);
        ctx.rotate(-0.11);
        const brandStr = "Kovancılar Matematik";
        ctx.font = `italic 900 ${isVert ? 48 : 34}px -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif`;
        const bw = ctx.measureText(brandStr).width + (isVert ? 70 : 52);
        const bh = isVert ? 86 : 62;
        ctx.fillStyle = "#dc2626";
        ctx.shadowColor = "rgba(0,0,0,0.65)";
        ctx.shadowBlur = 16;
        ctx.beginPath();
        ctx.roundRect(-bw / 2, -bh / 2, bw, bh, 10);
        ctx.fill();
        ctx.shadowColor = "transparent";
        ctx.fillStyle = "#ffffff";
        ctx.fillText(brandStr, 0, 2);
        ctx.restore();

        // Slanted big white outlined Topic Title on yellow strip
        ctx.save();
        ctx.translate(W / 2, H * (isVert ? 0.51 : 0.55));
        ctx.rotate(-0.08);
        const topicStr = (hookText || job.title).trim();
        let tSize = isVert ? 124 : 96;
        let tLines: string[] = [];
        for (const s of isVert ? [124, 106, 90, 76] : [96, 82, 70, 58]) {
          tSize = s;
          ctx.font = `italic 900 ${s}px -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif`;
          tLines = wrapCanvasText(ctx, topicStr, isVert ? 900 : 1040);
          if (tLines.length <= 2) break;
        }
        const tLh = Math.round(tSize * 1.15);
        const startY = -((tLines.length - 1) * tLh) / 2;
        tLines.slice(0, 3).forEach((line, idx) => {
          const ly = startY + idx * tLh;
          ctx.lineWidth = isVert ? 18 : 14;
          ctx.strokeStyle = "#09090b";
          ctx.lineJoin = "round";
          ctx.strokeText(line, 0, ly);
          ctx.fillStyle = "#ffffff";
          ctx.fillText(line, 0, ly);
        });
        ctx.restore();

        // Bottom-right electric blue/purple "+1 NET" comic badge
        ctx.save();
        const nX = isVert ? W - 210 : W - 180;
        const nY = isVert ? 1370 : H - 120;
        ctx.translate(nX, nY);
        ctx.rotate(-0.08);
        ctx.font = `900 ${isVert ? 82 : 60}px -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif`;
        ctx.lineWidth = isVert ? 14 : 11;
        ctx.strokeStyle = "#7c3aed";
        ctx.lineJoin = "round";
        ctx.strokeText("+1", 0, -34);
        ctx.fillStyle = "#38bdf8";
        ctx.fillText("+1", 0, -34);
        ctx.strokeText("NET", 0, isVert ? 42 : 28);
        ctx.fillStyle = "#ffffff";
        ctx.fillText("NET", 0, isVert ? 42 : 28);
        ctx.restore();

        // Bottom-center circular teacher photo / logo
        if (logoImg) {
          const r = isVert ? 135 : 82;
          const cx = W / 2;
          const cy = isVert ? 1630 : H - 98;
          ctx.save();
          ctx.beginPath();
          ctx.arc(cx, cy, r, 0, Math.PI * 2);
          ctx.fillStyle = "#09090b";
          ctx.fill();
          ctx.save();
          ctx.beginPath();
          ctx.arc(cx, cy, r - 5, 0, Math.PI * 2);
          ctx.clip();
          const sc = Math.max((r * 2) / logoImg.width, (r * 2) / logoImg.height);
          ctx.drawImage(
            logoImg,
            cx - (logoImg.width * sc) / 2,
            cy - (logoImg.height * sc) / 2,
            logoImg.width * sc,
            logoImg.height * sc,
          );
          ctx.restore();
          ctx.beginPath();
          ctx.arc(cx, cy, r - 2, 0, Math.PI * 2);
          ctx.lineWidth = 6;
          ctx.strokeStyle = "#facc15";
          ctx.stroke();
          ctx.restore();
        }

        ctx.textAlign = "left";
        return;
      }

      if (!isVert) {
        // ==================== YOUTUBE 16:9 (1280x720) ====================
        if (bgImg) {
          const scale = Math.max(W / bgImg.width, H / bgImg.height);
          const dw = bgImg.width * scale;
          const dh = bgImg.height * scale;
          ctx.drawImage(bgImg, (W - dw) / 2, (H - dh) / 2, dw, dh);
        } else {
          ctx.fillStyle = "#0f172a";
          ctx.fillRect(0, 0, W, H);
        }

        // Left-to-right scrim
        const grad = ctx.createLinearGradient(0, 0, W * 0.85, 0);
        grad.addColorStop(0, pal.gradStart);
        grad.addColorStop(0.58, "rgba(10, 14, 24, 0.72)");
        grad.addColorStop(1, "rgba(10, 14, 24, 0.14)");
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, W, H);

        // Left accent bar
        ctx.fillStyle = pal.badgeBg;
        ctx.fillRect(0, 0, 18, H);

        // Top-left Badge
        if (badgeText.trim()) {
          ctx.font =
            "900 30px -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif";
          const bText = badgeText.trim().toUpperCase();
          const bw = ctx.measureText(bText).width + 44;
          const bh = 54;
          ctx.fillStyle = pal.badgeBg;
          ctx.beginPath();
          ctx.roundRect(64, 62, bw, bh, 12);
          ctx.fill();
          ctx.fillStyle = pal.badgeText;
          ctx.textBaseline = "middle";
          ctx.fillText(bText, 86, 62 + bh / 2 + 1);
        }

        // Main Headline (auto-fit)
        const headlineStr = (hookText || job.title).toUpperCase();
        let fontSize = 84;
        let lines: string[] = [];
        for (const size of [84, 74, 66, 58]) {
          fontSize = size;
          ctx.font = `900 ${size}px -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif`;
          lines = wrapCanvasText(ctx, headlineStr, 780);
          if (lines.length <= 3) break;
        }
        ctx.textBaseline = "top";
        let y = lines.length >= 4 ? 148 : 165;
        const lineHeight = Math.round(fontSize * 1.18);
        lines.slice(0, 4).forEach((line, idx, arr) => {
          ctx.shadowColor = "rgba(0, 0, 0, 0.85)";
          ctx.shadowBlur = 18;
          ctx.shadowOffsetX = 4;
          ctx.shadowOffsetY = 6;
          ctx.fillStyle =
            idx === arr.length - 1 && arr.length > 1 ? pal.accent : "#ffffff";
          ctx.fillText(line, 64, y);
          y += lineHeight;
        });
        ctx.shadowColor = "transparent";

        // Bottom-left editable footer text
        if (footerText.trim()) {
          ctx.font =
            "800 26px -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif";
          ctx.fillStyle = "rgba(241, 245, 249, 0.92)";
          ctx.textBaseline = "bottom";
          ctx.fillText(footerText.trim().toUpperCase(), 64, H - 48);
        }

        // Top-right Logo (covers face-cam cleanly)
        if (logoImg) {
          const size = logoSize;
          const x = W - size - logoRight;
          const yPos = logoTop;
          ctx.save();
          if (logoCircleMask) {
            const cx = x + size / 2;
            const cy = yPos + size / 2;
            const r = size / 2;
            ctx.beginPath();
            ctx.arc(cx, cy, r, 0, Math.PI * 2);
            ctx.fillStyle = "#0a0e18";
            ctx.fill();

            ctx.save();
            ctx.beginPath();
            ctx.arc(cx, cy, r - 4, 0, Math.PI * 2);
            ctx.clip();
            const sc = Math.max(size / logoImg.width, size / logoImg.height);
            const dw = logoImg.width * sc;
            const dh = logoImg.height * sc;
            ctx.drawImage(logoImg, cx - dw / 2, cy - dh / 2, dw, dh);
            ctx.restore();

            ctx.beginPath();
            ctx.arc(cx, cy, r - 2, 0, Math.PI * 2);
            ctx.lineWidth = 6;
            ctx.strokeStyle = pal.badgeBg;
            ctx.stroke();
          } else {
            const ratio = Math.min(size / logoImg.width, size / logoImg.height);
            const lw = logoImg.width * ratio;
            const lh = logoImg.height * ratio;
            ctx.drawImage(logoImg, W - lw - logoRight, yPos, lw, lh);
          }
          ctx.restore();
        }
      } else {
        // ==================== TIKTOK / INSTAGRAM / SHORTS 9:16 (1080x1920) ====================
        // 1. Dark blurred-style background
        ctx.fillStyle = "#090d16";
        ctx.fillRect(0, 0, W, H);
        if (bgImg) {
          ctx.save();
          ctx.globalAlpha = 0.28;
          ctx.filter = "blur(26px)";
          const sc = Math.max(W / bgImg.width, H / bgImg.height);
          const dw = bgImg.width * sc;
          const dh = bgImg.height * sc;
          ctx.drawImage(bgImg, (W - dw) / 2, (H - dh) / 2, dw, dh);
          ctx.restore();
        }

        // Top & bottom rich gradient overlay
        const vGrad = ctx.createLinearGradient(0, 0, 0, H);
        vGrad.addColorStop(0, pal.gradStart);
        vGrad.addColorStop(0.35, "rgba(10, 14, 24, 0.55)");
        vGrad.addColorStop(0.7, "rgba(10, 14, 24, 0.55)");
        vGrad.addColorStop(1, pal.gradStart);
        ctx.fillStyle = vGrad;
        ctx.fillRect(0, 0, W, H);

        // Top accent bar
        ctx.fillStyle = pal.badgeBg;
        ctx.fillRect(0, 0, W, 18);

        // 2. Centered crisp 16:9 lesson preview card in the middle
        const cardW = 960;
        const cardH = 540;
        const cardX = (W - cardW) / 2;
        const cardY = 820;
        if (bgImg) {
          ctx.save();
          ctx.shadowColor = "rgba(0,0,0,0.65)";
          ctx.shadowBlur = 32;
          ctx.beginPath();
          ctx.roundRect(cardX, cardY, cardW, cardH, 24);
          ctx.fillStyle = "#0f172a";
          ctx.fill();
          ctx.shadowColor = "transparent";
          ctx.clip();
          const sc = Math.max(cardW / bgImg.width, cardH / bgImg.height);
          const dw = bgImg.width * sc;
          const dh = bgImg.height * sc;
          ctx.drawImage(
            bgImg,
            cardX + (cardW - dw) / 2,
            cardY + (cardH - dh) / 2,
            dw,
            dh,
          );
          ctx.restore();

          // Card border
          ctx.beginPath();
          ctx.roundRect(cardX, cardY, cardW, cardH, 24);
          ctx.lineWidth = 5;
          ctx.strokeStyle = pal.badgeBg;
          ctx.stroke();

          // Logo placed over the card's top-right camera corner (proportional to 1280->960)
          if (logoImg) {
            const k = cardW / 1280;
            const s = Math.round(logoSize * k);
            const lx = cardX + cardW - s - Math.round(logoRight * k);
            const ly = cardY + Math.round(logoTop * k);
            ctx.save();
            if (logoCircleMask) {
              const cx = lx + s / 2;
              const cy = ly + s / 2;
              const r = s / 2;
              ctx.beginPath();
              ctx.arc(cx, cy, r, 0, Math.PI * 2);
              ctx.fillStyle = "#0a0e18";
              ctx.fill();
              ctx.save();
              ctx.beginPath();
              ctx.arc(cx, cy, r - 3, 0, Math.PI * 2);
              ctx.clip();
              const lsc = Math.max(s / logoImg.width, s / logoImg.height);
              ctx.drawImage(
                logoImg,
                cx - (logoImg.width * lsc) / 2,
                cy - (logoImg.height * lsc) / 2,
                logoImg.width * lsc,
                logoImg.height * lsc,
              );
              ctx.restore();
              ctx.beginPath();
              ctx.arc(cx, cy, r - 2, 0, Math.PI * 2);
              ctx.lineWidth = 5;
              ctx.strokeStyle = pal.badgeBg;
              ctx.stroke();
            } else {
              const ratio = Math.min(s / logoImg.width, s / logoImg.height);
              ctx.drawImage(
                logoImg,
                cardX + cardW - logoImg.width * ratio - Math.round(logoRight * k),
                ly,
                logoImg.width * ratio,
                logoImg.height * ratio,
              );
            }
            ctx.restore();
          }
        }

        // 3. Top centered Badge
        if (badgeText.trim()) {
          ctx.font =
            "900 40px -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif";
          const bText = badgeText.trim().toUpperCase();
          const bw = ctx.measureText(bText).width + 64;
          const bh = 74;
          const bx = (W - bw) / 2;
          const by = 220;
          ctx.fillStyle = pal.badgeBg;
          ctx.beginPath();
          ctx.roundRect(bx, by, bw, bh, 16);
          ctx.fill();
          ctx.fillStyle = pal.badgeText;
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(bText, W / 2, by + bh / 2 + 2);
        }

        // 4. Big Centered Headline (upper half)
        const headlineStr = (hookText || job.title).toUpperCase();
        let fontSize = 96;
        let lines: string[] = [];
        for (const size of [96, 84, 74, 66]) {
          fontSize = size;
          ctx.font = `900 ${size}px -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif`;
          lines = wrapCanvasText(ctx, headlineStr, 920);
          if (lines.length <= 3) break;
        }
        ctx.textAlign = "center";
        ctx.textBaseline = "top";
        let y = 350;
        const lh = Math.round(fontSize * 1.18);
        lines.slice(0, 4).forEach((line, idx, arr) => {
          ctx.shadowColor = "rgba(0,0,0,0.85)";
          ctx.shadowBlur = 22;
          ctx.shadowOffsetY = 6;
          ctx.fillStyle =
            idx === arr.length - 1 && arr.length > 1 ? pal.accent : "#ffffff";
          ctx.fillText(line, W / 2, y);
          y += lh;
        });
        ctx.shadowColor = "transparent";

        // 5. Bottom Footer Pill (above TikTok/IG bottom UI safe area)
        if (footerText.trim()) {
          ctx.font =
            "800 34px -apple-system, BlinkMacSystemFont, 'Segoe UI', Arial, sans-serif";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillStyle = "rgba(241, 245, 249, 0.94)";
          ctx.fillText(footerText.trim().toUpperCase(), W / 2, 1480);
        }

        ctx.textAlign = "left";
      }
    },
    [
      job,
      template,
      hookText,
      badgeText,
      footerText,
      theme,
      logoSize,
      logoRight,
      logoTop,
      logoCircleMask,
    ],
  );

  const loadImagesAndDraw = useCallback(
    (
      canvas: HTMLCanvasElement,
      targetFormat: CoverFormat,
      onDone?: () => void,
    ) => {
      if (!job) return;
      const bgImg = new Image();
      bgImg.crossOrigin = "anonymous";
      bgImg.onload = () => {
        if (hasLogo) {
          const logoImg = new Image();
          logoImg.crossOrigin = "anonymous";
          logoImg.onload = () => {
            drawCoverToCanvas(canvas, targetFormat, bgImg, logoImg);
            onDone?.();
          };
          logoImg.onerror = () => {
            drawCoverToCanvas(canvas, targetFormat, bgImg, null);
            onDone?.();
          };
          logoImg.src = getChannelLogoUrl(logoVersion);
        } else {
          drawCoverToCanvas(canvas, targetFormat, bgImg, null);
          onDone?.();
        }
      };
      bgImg.onerror = () => {
        drawCoverToCanvas(canvas, targetFormat, null, null);
        onDone?.();
      };
      bgImg.src = getVideoFrameUrl(job.id, frameSec);
    },
    [job, frameSec, hasLogo, logoVersion, drawCoverToCanvas],
  );

  useEffect(() => {
    if (!open || !job || !canvasRef.current) return;
    const t = setTimeout(() => {
      if (canvasRef.current) loadImagesAndDraw(canvasRef.current, format);
    }, 100);
    return () => clearTimeout(t);
  }, [open, job, format, loadImagesAndDraw]);

  const handleDownloadFormat = (targetFormat: CoverFormat) => {
    if (!job) return;
    const offscreen = document.createElement("canvas");
    loadImagesAndDraw(offscreen, targetFormat, () => {
      const safeName =
        (hookText || job.title)
          .replace(/[^a-zA-Z0-9-_ğüşöçıİĞÜŞÖÇ ]/g, "")
          .trim()
          .slice(0, 40) || "kapak";
      const suffix =
        targetFormat === "youtube"
          ? "YouTube_1280x720"
          : "TikTok_IG_1080x1920";
      const link = document.createElement("a");
      link.download = `${safeName}_${suffix}.png`;
      link.href = offscreen.toDataURL("image/png");
      link.click();
    });
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="bg-[#0f141c] border-l border-slate-800 text-slate-100 w-[440px] sm:w-[520px] max-w-[95vw] flex flex-col p-0">
        <SheetHeader className="px-6 py-4 border-b border-slate-800">
          <SheetTitle className="text-white flex items-center gap-2 text-base">
            <Wand2 className="w-4 h-4 text-amber-400" />
            Kapak Tasarım Stüdyosu (YouTube &amp; TikTok/IG)
          </SheetTitle>
          <SheetDescription className="text-slate-400 text-xs">
            Videodan kare seç, başlık &amp; logonu ayarla; 16:9 YouTube ve 9:16 TikTok/Instagram kapağını anında indir.
          </SheetDescription>
        </SheetHeader>

        <div className="flex-1 overflow-y-auto px-6 py-4 space-y-4">
          {/* Template Switcher: 9:16 Matematik Şablonları + Standart */}
          <div className="space-y-1.5">
            <span className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
              Kapak Şablonu (9:16 Matematik &amp; YouTube)
            </span>
            <div className="grid grid-cols-3 gap-1.5">
              {(
                [
                  { id: "exam_band", label: "🎯 Sınav Bandı", accent: "cyan" },
                  { id: "question_minimal", label: "📐 Minimal Soru", accent: "emerald" },
                  { id: "obs_neon", label: "✨ OBS Neon", accent: "violet" },
                  { id: "kovancilar", label: "⚡ +1 NET", accent: "amber" },
                  { id: "video", label: "🎬 Klasik", accent: "indigo" },
                ] as const
              ).map((t) => {
                const active = template === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setTemplate(t.id)}
                    className={`py-2 px-2 rounded-xl border text-[11px] font-bold cursor-pointer transition-all ${
                      active
                        ? "border-cyan-400 bg-cyan-500/20 text-white"
                        : "border-slate-800 bg-slate-900/60 text-slate-400 hover:border-slate-700"
                    }`}
                  >
                    {t.label}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Format Preview Switcher */}
          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={() => setFormat("youtube")}
              className={`py-2 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                format === "youtube"
                  ? "border-rose-500 bg-rose-500/15 text-white"
                  : "border-slate-800 bg-slate-900/60 text-slate-400 hover:border-slate-700"
              }`}
            >
              <MonitorPlay className="w-4 h-4 text-rose-400" />
              YouTube (16:9)
            </button>
            <button
              type="button"
              onClick={() => setFormat("vertical")}
              className={`py-2 px-3 rounded-xl border text-xs font-bold flex items-center justify-center gap-1.5 cursor-pointer transition-all ${
                format === "vertical"
                  ? "border-cyan-500 bg-cyan-500/15 text-white"
                  : "border-slate-800 bg-slate-900/60 text-slate-400 hover:border-slate-700"
              }`}
            >
              <Smartphone className="w-4 h-4 text-cyan-400" />
              TikTok / IG (9:16)
            </button>
          </div>

          {/* Live Canvas Preview (Click to open full-size modal) */}
          <div className="flex justify-center">
            <div
              onClick={() => {
                if (canvasRef.current) {
                  setLightboxSrc(canvasRef.current.toDataURL("image/png"));
                }
              }}
              title="Büyük önizleme için tıkla"
              className={`group relative rounded-xl overflow-hidden border border-slate-700 hover:border-amber-400/70 bg-black shadow-xl cursor-zoom-in transition-colors ${
                format === "youtube"
                  ? "w-full aspect-video"
                  : "h-[360px] aspect-[9/16]"
              }`}
            >
              <canvas
                ref={canvasRef}
                width={format === "youtube" ? 1280 : 1080}
                height={format === "youtube" ? 720 : 1920}
                className="w-full h-full object-contain block"
              />
              <div className="absolute bottom-2 right-2 px-2 py-1 rounded-md bg-black/75 border border-slate-700/80 text-[10px] font-bold text-slate-200 flex items-center gap-1 opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none">
                <Maximize2 className="w-3 h-3 text-amber-400" />
                Büyüt
              </div>
            </div>
          </div>

          {/* Frame Picker Slider */}
          {job?.rawDurationSec && (
            <div className="space-y-1.5 bg-slate-900/60 p-3 rounded-xl border border-slate-800">
              <div className="flex justify-between text-[11px]">
                <span className="text-slate-300 font-semibold flex items-center gap-1.5">
                  <ImageIcon className="w-3.5 h-3.5 text-cyan-400" />
                  Arka Plan Video Karesi
                </span>
                <span className="font-mono text-cyan-400">
                  {frameSec.toFixed(1)} sn
                </span>
              </div>
              <Slider
                value={[frameSec]}
                min={0}
                max={Math.max(1, Math.floor(job.rawDurationSec))}
                step={0.5}
                onValueChange={(v) =>
                  setFrameSec(Array.isArray(v) ? v[0] : v)
                }
              />
            </div>
          )}

          {/* Text Fields & Color Theme */}
          <div className="space-y-2.5 bg-slate-900/60 p-3.5 rounded-xl border border-slate-800">
            <div className="space-y-1">
              <label className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Kapak Başlığı
              </label>
              <input
                type="text"
                value={hookText}
                onChange={(e) => setHookText(e.target.value)}
                placeholder="örn: ÖZDEBİR TYT ÇEMBERDE AÇI"
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-2 text-xs font-bold text-white focus:outline-none focus:ring-1 focus:ring-amber-400"
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1">
                <label className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Üst Kapak Rozeti
                </label>
                <input
                  type="text"
                  value={badgeText}
                  onChange={(e) => setBadgeText(e.target.value)}
                  placeholder="örn: TYT • AYT MATEMATİK"
                  className="w-full bg-slate-950 border border-slate-700 rounded-lg px-2.5 py-1.5 text-xs text-slate-200 focus:outline-none focus:ring-1 focus:ring-cyan-400"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                  Renk Teması
                </label>
                <div className="h-[30px] flex items-center justify-around bg-slate-950 border border-slate-700 rounded-lg px-2">
                  {(Object.keys(THEME_PALETTES) as CoverTheme[]).map((k) => (
                    <button
                      key={k}
                      type="button"
                      onClick={() => setTheme(k)}
                      title={THEME_PALETTES[k].label}
                      className={`w-5 h-5 rounded-full ${THEME_PALETTES[k].dot} cursor-pointer transition-transform ${
                        theme === k
                          ? "ring-2 ring-white scale-110"
                          : "opacity-60 hover:opacity-100"
                      }`}
                    />
                  ))}
                </div>
              </div>
            </div>

            <div className="space-y-1">
              <label className="text-[10px] font-bold uppercase tracking-wider text-slate-400">
                Sol Alt Açıklama
              </label>
              <input
                type="text"
                value={footerText}
                onChange={(e) => setFooterText(e.target.value)}
                placeholder="örn: KOVANCILAR MATEMATİK • +1 NET"
                className="w-full bg-slate-950 border border-slate-700 rounded-lg px-3 py-1.5 text-xs text-slate-200 focus:outline-none focus:ring-1 focus:ring-cyan-400"
              />
            </div>
          </div>

          {/* Right-Top Logo Upload & Camera-Cover Placement Controls */}
          <div className="p-3.5 rounded-xl bg-slate-900/70 border border-slate-800 space-y-2.5">
            <input
              ref={logoInputRef}
              type="file"
              accept="image/png,image/webp,image/jpeg"
              className="hidden"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (!f) return;
                setUploadingLogo(true);
                try {
                  await uploadChannelLogo(f);
                  setHasLogo(true);
                  setLogoVersion((v) => v + 1);
                } finally {
                  setUploadingLogo(false);
                  e.target.value = "";
                }
              }}
            />

            <div className="flex items-center justify-between gap-2">
              <div className="text-[11px]">
                <p className="font-bold text-slate-200">
                  Kapak Logosu (Sağ Üst Kamera Kapatıcı)
                </p>
                <p className="text-[10px] text-slate-400">
                  Konum kaydedilir, sonraki videolarda sabit kalır
                </p>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  disabled={uploadingLogo}
                  onClick={() => logoInputRef.current?.click()}
                  className="h-7 px-2.5 text-[10px] font-bold bg-slate-800 border-slate-700 text-slate-200 hover:bg-slate-700 gap-1"
                >
                  <Upload className="w-3 h-3 text-cyan-400" />
                  {hasLogo ? "Değiştir" : "Logo Yükle"}
                </Button>
                {hasLogo && (
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    onClick={async () => {
                      await deleteChannelLogo();
                      setHasLogo(false);
                    }}
                    className="h-7 w-7 text-slate-400 hover:text-rose-400 hover:bg-rose-500/10"
                    title="Logoyu kaldır"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </Button>
                )}
              </div>
            </div>

            {hasLogo && (
              <div className="space-y-2 pt-2 border-t border-slate-800/80">
                <div className="flex items-center justify-between text-[10px]">
                  <span className="text-slate-300 font-semibold">
                    Dairesel Maske (Kamerayı Tam Kapatır)
                  </span>
                  <button
                    type="button"
                    onClick={() => setLogoCircleMask((v) => !v)}
                    className={`px-2 py-0.5 rounded font-bold cursor-pointer ${
                      logoCircleMask
                        ? "bg-cyan-500 text-slate-950"
                        : "bg-slate-800 text-slate-400"
                    }`}
                  >
                    {logoCircleMask ? "Yuvarlak" : "Orijinal"}
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-2.5">
                  <div className="space-y-1">
                    <div className="flex justify-between text-[10px] text-slate-400">
                      <span>Boyut</span>
                      <span className="font-mono text-cyan-300">
                        {logoSize}px
                      </span>
                    </div>
                    <Slider
                      value={[logoSize]}
                      min={100}
                      max={340}
                      step={5}
                      onValueChange={(v) =>
                        setLogoSize(Array.isArray(v) ? v[0] : v)
                      }
                    />
                  </div>
                  <div className="space-y-1">
                    <div className="flex justify-between text-[10px] text-slate-400">
                      <span>Sağdan</span>
                      <span className="font-mono text-cyan-300">
                        {logoRight}px
                      </span>
                    </div>
                    <Slider
                      value={[logoRight]}
                      min={0}
                      max={260}
                      step={4}
                      onValueChange={(v) =>
                        setLogoRight(Array.isArray(v) ? v[0] : v)
                      }
                    />
                  </div>
                  <div className="space-y-1">
                    <div className="flex justify-between text-[10px] text-slate-400">
                      <span>Üstten</span>
                      <span className="font-mono text-cyan-300">
                        {logoTop}px
                      </span>
                    </div>
                    <Slider
                      value={[logoTop]}
                      min={0}
                      max={220}
                      step={4}
                      onValueChange={(v) =>
                        setLogoTop(Array.isArray(v) ? v[0] : v)
                      }
                    />
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Sticky Dual Download Footer */}
        <div className="p-4 border-t border-slate-800 bg-[#0b0f14] grid grid-cols-2 gap-2">
          <Button
            type="button"
            disabled={!job}
            onClick={() => handleDownloadFormat("youtube")}
            className="h-9 text-xs font-bold bg-rose-600 hover:bg-rose-500 text-white gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            YouTube (16:9)
          </Button>
          <Button
            type="button"
            disabled={!job}
            onClick={() => handleDownloadFormat("vertical")}
            className="h-9 text-xs font-bold bg-cyan-600 hover:bg-cyan-500 text-white gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            TikTok / IG (9:16)
          </Button>
        </div>
      </SheetContent>

      {/* Full-Size Cover Lightbox Modal */}
      {lightboxSrc && (
        <div
          onClick={() => setLightboxSrc(null)}
          className="fixed inset-0 z-[100] bg-black/90 backdrop-blur-sm flex flex-col items-center justify-center p-6 gap-3"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="flex items-center justify-between w-full max-w-5xl"
          >
            <span className="text-xs font-bold text-slate-300">
              {format === "youtube"
                ? "YouTube Kapak Önizleme (16:9 • 1280×720)"
                : "TikTok / Instagram Kapak Önizleme (9:16 • 1080×1920)"}
            </span>
            <div className="flex items-center gap-2">
              <Button
                type="button"
                size="sm"
                onClick={() => handleDownloadFormat(format)}
                className="h-8 px-3 text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                PNG İndir
              </Button>
              <Button
                type="button"
                size="icon"
                variant="outline"
                onClick={() => setLightboxSrc(null)}
                className="h-8 w-8 bg-slate-900 border-slate-700 text-slate-200 hover:bg-slate-800"
              >
                <X className="w-4 h-4" />
              </Button>
            </div>
          </div>

          <img
            src={lightboxSrc}
            alt="Kapak Büyük Önizleme"
            onClick={(e) => e.stopPropagation()}
            className={`rounded-2xl border border-slate-700 shadow-2xl object-contain ${
              format === "youtube"
                ? "max-w-[90vw] max-h-[82vh] aspect-video"
                : "max-h-[84vh] max-w-[90vw] aspect-[9/16]"
            }`}
          />
        </div>
      )}
    </Sheet>
  );
}
