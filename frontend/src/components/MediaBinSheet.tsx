"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  Film,
  Upload,
  Plus,
  Trash2,
  Loader2,
  ArrowRightToLine,
  ArrowLeftToLine,
  CheckCircle2,
} from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { ChainedClip, MediaBinItem, VideoJob } from "@/types/fasteditx";
import {
  deleteBinClip,
  fetchBinClips,
  getBinThumbUrl,
  getVideoFrameUrl,
  uploadBinClip,
} from "@/lib/api";
import { fmtTimecode } from "@/components/NleTimelineDock";

interface MediaBinSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  activeJob: VideoJob | null;
  chainedClips: ChainedClip[];
  onAddClipToTimeline: (item: MediaBinItem, position: "BEFORE" | "AFTER") => void;
}

export function MediaBinSheet({
  open,
  onOpenChange,
  activeJob,
  chainedClips,
  onAddClipToTimeline,
}: MediaBinSheetProps) {
  const [items, setItems] = useState<MediaBinItem[]>([]);
  const [uploading, setUploading] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (!open) return;
    fetchBinClips()
      .then(setItems)
      .catch(() => {});
  }, [open]);

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setUploading(true);
    try {
      for (const f of Array.from(files)) {
        const uploaded = await uploadBinClip(f);
        setItems((prev) => [uploaded, ...prev]);
      }
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="left"
        className="bg-[#0f141c] border-r border-slate-800 text-slate-100 w-[400px] sm:w-[460px] max-w-[95vw] flex flex-col p-0"
      >
        <SheetHeader className="px-6 py-4 border-b border-slate-800">
          <SheetTitle className="text-white flex items-center gap-2 text-base">
            <Film className="w-4 h-4 text-emerald-400" />
            Çalışma Alanı (Medya Havuzu)
          </SheetTitle>
          <SheetDescription className="text-slate-400 text-xs">
            Kurguda birleştirmek istediğin videoları buraya yükle; üzerine gelip{" "}
            <strong className="text-emerald-300">Timeline&apos;a Ekle</strong>{" "}
            diyerek sırayla zincirle.
          </SheetDescription>
        </SheetHeader>

        <div className="p-4 border-b border-slate-800/80">
          <input
            ref={inputRef}
            type="file"
            multiple
            accept="video/mp4,video/quicktime,video/webm,video/x-matroska"
            className="hidden"
            onChange={(e) => void handleFiles(e.target.files)}
          />
          <div
            onDragOver={(e) => {
              e.preventDefault();
              setIsDragging(true);
            }}
            onDragLeave={() => setIsDragging(false)}
            onDrop={(e) => {
              e.preventDefault();
              setIsDragging(false);
              void handleFiles(e.dataTransfer.files);
            }}
            onClick={() => !uploading && inputRef.current?.click()}
            className={`p-4 rounded-xl border-2 border-dashed text-center cursor-pointer transition-all ${
              isDragging
                ? "border-emerald-400 bg-emerald-500/15"
                : "border-slate-700 bg-slate-900/60 hover:border-emerald-500/60"
            }`}
          >
            {uploading ? (
              <div className="flex items-center justify-center gap-2 text-xs font-bold text-emerald-300">
                <Loader2 className="w-4 h-4 animate-spin" />
                Klipler havuza yükleniyor...
              </div>
            ) : (
              <div className="space-y-1">
                <Upload className="w-5 h-5 text-emerald-400 mx-auto" />
                <p className="text-xs font-bold text-slate-200">
                  Video Klipleri Yükle (Çoklu Seçim)
                </p>
                <p className="text-[10px] text-slate-500">
                  Sürükle bırak veya tıkla • MP4, MOV, WebM
                </p>
              </div>
            )}
          </div>

          {chainedClips.length > 0 && (
            <div className="mt-2.5 px-3 py-1.5 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-[11px] text-emerald-300 font-semibold flex items-center justify-between">
              <span>Timeline&apos;a ekli zincir klip:</span>
              <span className="font-mono font-black">
                {chainedClips.length} adet
              </span>
            </div>
          )}
        </div>

        {/* Media Grid */}
        <div className="flex-1 overflow-y-auto p-4">
          {!activeJob && items.length === 0 ? (
            <div className="text-center py-12 space-y-1.5">
              <Film className="w-8 h-8 text-slate-700 mx-auto" />
              <p className="text-xs font-semibold text-slate-400">
                Medya havuzu boş
              </p>
              <p className="text-[11px] text-slate-500">
                Eklemek istediğin soru, giriş, duyuru veya kapanış videolarını
                yukarıdan yükle.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-3">
              {/* Primary Active Job Video Card (Always shown as locked/disabled in timeline) */}
              {activeJob && (
                <div className="relative rounded-xl overflow-hidden border border-indigo-500/60 bg-slate-900/90 opacity-85">
                  <div className="aspect-video bg-black relative overflow-hidden">
                    <img
                      src={getVideoFrameUrl(activeJob.id, 2)}
                      alt={activeJob.title}
                      className="w-full h-full object-cover opacity-75"
                    />
                    <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-indigo-600 text-[9px] font-black text-white flex items-center gap-1 shadow">
                      <CheckCircle2 className="w-2.5 h-2.5" />
                      Ana Video
                    </span>
                    <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-black/80 text-[10px] font-mono font-bold text-white">
                      {fmtTimecode(activeJob.rawDurationSec || 0).slice(0, 5)}
                    </span>
                  </div>
                  <div className="p-2">
                    <p className="text-[11px] font-bold text-slate-200 truncate">
                      {activeJob.title}
                    </p>
                    <p className="text-[9px] text-indigo-300 font-semibold mt-0.5">
                      V1 Timeline&apos;da aktif
                    </p>
                  </div>
                </div>
              )}

              {items.map((item) => {
                const isAdded = chainedClips.some((c) => c.binId === item.id);
                return (
                  <div
                    key={item.id}
                    className={`group relative rounded-xl overflow-hidden border bg-slate-900 transition-all ${
                      isAdded
                        ? "border-emerald-500/50 opacity-75"
                        : "border-slate-800 hover:border-emerald-500/70"
                    }`}
                  >
                    {/* Video Thumbnail */}
                    <div className="aspect-video bg-black relative overflow-hidden">
                      <img
                        src={getBinThumbUrl(item.id)}
                        alt={item.name}
                        className={`w-full h-full object-cover ${isAdded ? "opacity-60" : ""}`}
                      />
                      {isAdded && (
                        <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded bg-emerald-600 text-[9px] font-black text-white flex items-center gap-1 shadow">
                          <CheckCircle2 className="w-2.5 h-2.5" />
                          Timeline&apos;da
                        </span>
                      )}
                      <span className="absolute bottom-1.5 right-1.5 px-1.5 py-0.5 rounded bg-black/80 text-[10px] font-mono font-bold text-white">
                        {fmtTimecode(item.durationSec).slice(0, 5)}
                      </span>

                      {/* Hover Overlay: Disabled if already on timeline */}
                      {isAdded ? (
                        <div className="absolute inset-0 bg-slate-950/60 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center p-2">
                          <span className="text-[10px] font-bold text-emerald-300 text-center">
                            ✓ Timeline&apos;a Eklendi
                          </span>
                        </div>
                      ) : (
                        <div className="absolute inset-0 bg-slate-950/80 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center gap-1.5 p-2">
                          {activeJob ? (
                            <>
                              <Button
                                type="button"
                                size="sm"
                                onClick={() => onAddClipToTimeline(item, "AFTER")}
                                className="w-full h-7 text-[10px] font-bold bg-emerald-600 hover:bg-emerald-500 text-white gap-1"
                              >
                                <Plus className="w-3 h-3" />
                                <ArrowRightToLine className="w-3 h-3" />
                                Sona Ekle
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                onClick={() => onAddClipToTimeline(item, "BEFORE")}
                                className="w-full h-7 text-[10px] font-bold bg-slate-900 border-slate-700 text-slate-200 hover:bg-slate-800 gap-1"
                              >
                                <ArrowLeftToLine className="w-3 h-3 text-cyan-400" />
                                Başa Ekle
                              </Button>
                            </>
                          ) : (
                            <span className="text-[10px] text-slate-400 text-center">
                              Önce bir proje açın
                            </span>
                          )}
                        </div>
                      )}
                    </div>

                    {/* Metadata Footer */}
                    <div className="p-2 flex items-center justify-between gap-1.5">
                      <div className="min-w-0">
                        <p className="text-[11px] font-bold text-slate-200 truncate">
                          {item.name}
                        </p>
                        <p className="text-[9px] text-slate-500 font-mono">
                          {item.sizeMb} MB
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={isAdded}
                        onClick={async () => {
                          await deleteBinClip(item.id);
                          setItems((prev) => prev.filter((x) => x.id !== item.id));
                        }}
                        title={
                          isAdded
                            ? "Önce timeline'dan kaldırın"
                            : "Havuzdan sil"
                        }
                        className="p-1 rounded text-slate-500 hover:text-rose-400 hover:bg-rose-500/10 shrink-0 cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
