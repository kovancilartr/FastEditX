"use client";

import React, { useRef } from "react";
import {
  FolderKanban,
  Upload,
  CheckCircle2,
  AlertCircle,
  Loader2,
  Scissors,
  Trash2,
  RotateCcw,
} from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { VideoJob } from "@/types/fasteditx";

interface ProjectsUploadSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  jobs: VideoJob[];
  selectedJobId: string | null;
  onSelectJob: (id: string) => void;
  onUploadFile: (file: File) => void;
  onDeleteJob: (id: string) => void;
  onRetryJob: (id: string) => void;
  uploading: boolean;
  uploadPct: number;
}

export function ProjectsUploadSheet({
  open,
  onOpenChange,
  jobs,
  selectedJobId,
  onSelectJob,
  onUploadFile,
  onDeleteJob,
  onRetryJob,
  uploading,
  uploadPct,
}: ProjectsUploadSheetProps) {
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        side="left"
        className="bg-[#0f141c] border-r border-slate-800 text-slate-100 w-[360px] sm:w-[400px] flex flex-col p-0"
      >
        <SheetHeader className="px-5 py-5 border-b border-slate-800">
          <SheetTitle className="text-white flex items-center gap-2 text-base">
            <FolderKanban className="w-4 h-4 text-cyan-400" />
            Projeler &amp; Yeni Video
          </SheetTitle>
          <SheetDescription className="text-slate-400 text-xs">
            Yeni ham video yükleyin veya önceki projelerinize geçin.
          </SheetDescription>
        </SheetHeader>

        <div className="p-4 border-b border-slate-800">
          <input
            ref={inputRef}
            type="file"
            accept="video/*"
            className="hidden"
            onChange={(e) => {
              const f = e.target.files?.[0];
              if (f) {
                onUploadFile(f);
                e.target.value = "";
              }
            }}
          />
          <Button
            type="button"
            disabled={uploading}
            onClick={() => inputRef.current?.click()}
            className="w-full bg-gradient-to-r from-indigo-500 to-cyan-500 hover:from-indigo-400 hover:to-cyan-400 text-white font-bold text-xs gap-2"
          >
            {uploading ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" />
                Yükleniyor (%{uploadPct})
              </>
            ) : (
              <>
                <Upload className="w-4 h-4" />
                Yeni Ham Video Yükle
              </>
            )}
          </Button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 space-y-2">
          {jobs.length === 0 ? (
            <p className="text-xs text-slate-500 text-center py-8">
              Henüz proje yok.
            </p>
          ) : (
            jobs.map((job) => {
              const isSelected = job.id === selectedJobId;
              return (
                <div
                  key={job.id}
                  onClick={() => {
                    onSelectJob(job.id);
                    onOpenChange(false);
                  }}
                  className={`p-3 rounded-xl border cursor-pointer transition-all ${
                    isSelected
                      ? "border-cyan-500/70 bg-slate-800/80"
                      : "border-slate-800 bg-slate-900/50 hover:border-slate-700"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      {job.status === "COMPLETED" && (
                        <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
                      )}
                      {job.status === "FAILED" && (
                        <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
                      )}
                      {job.status === "REVIEW" && (
                        <Scissors className="w-4 h-4 text-amber-400 shrink-0" />
                      )}
                      {(job.status === "ANALYZING" ||
                        job.status === "PENDING" ||
                        job.status === "PROCESSING") && (
                        <Loader2 className="w-4 h-4 text-cyan-400 animate-spin shrink-0" />
                      )}
                      <span className="text-xs font-bold text-white truncate">
                        {job.title}
                      </span>
                    </div>

                    <div className="flex items-center gap-1 shrink-0">
                      {job.status === "FAILED" && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            onRetryJob(job.id);
                          }}
                          className="p-1.5 rounded-lg hover:bg-slate-700 text-slate-400 hover:text-white cursor-pointer"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onDeleteJob(job.id);
                        }}
                        className="p-1.5 rounded-lg hover:bg-rose-500/20 text-slate-400 hover:text-rose-400 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>

                  <p className="text-[10px] text-slate-400 mt-1 truncate">
                    {job.currentStep || job.status}
                  </p>
                </div>
              );
            })
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
