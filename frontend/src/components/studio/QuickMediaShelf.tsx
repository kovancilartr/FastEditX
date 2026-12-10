"use client";

import React from "react";
import { Film } from "lucide-react";
import { ScrollArea } from "@/components/ui/scroll-area";
import { ChainedClip, MediaBinItem } from "@/types/fasteditx";

interface QuickMediaShelfProps {
  quickBinClips: MediaBinItem[];
  chainedClips: ChainedClip[];
  onCommitChainedClips: (next: ChainedClip[]) => void;
  onOpenMediaBin: () => void;
}

export function QuickMediaShelf({
  quickBinClips,
  chainedClips,
  onCommitChainedClips,
  onOpenMediaBin,
}: QuickMediaShelfProps) {
  return (
    <aside className="hidden lg:flex w-[225px] shrink-0 border-r border-slate-800 bg-[#0d121a] flex-col">
      <div className="px-3 py-2.5 border-b border-slate-800 flex items-center justify-between">
        <span className="text-[11px] font-bold uppercase tracking-wider text-cyan-300 flex items-center gap-1.5">
          <Film className="w-3.5 h-3.5 text-cyan-400" />
          Hızlı Intro / Outro
        </span>
        <button
          type="button"
          onClick={onOpenMediaBin}
          className="text-[10px] text-slate-400 hover:text-white cursor-pointer"
        >
          Tümü
        </button>
      </div>
      <ScrollArea className="flex-1 min-h-0">
        <div className="p-2.5 space-y-2">
          {quickBinClips.map((item) => {
            const isIntroLike = /intro/i.test(item.name);
            const attached = chainedClips.find((c) => c.binId === item.id);
            const handleToggleAttach = (pos: "BEFORE" | "AFTER") => {
              let next: ChainedClip[];
              if (attached && attached.position === pos) {
                next = chainedClips.filter((c) => c.id !== attached.id);
              } else {
                const filtered = chainedClips.filter((c) => c.position !== pos);
                next = [
                  ...filtered,
                  {
                    id: `chain_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
                    binId: item.id,
                    name: item.name,
                    position: pos,
                    durationSec: item.durationSec,
                    trimSec: item.durationSec,
                  },
                ];
              }
              onCommitChainedClips(next);
            };
            return (
              <div
                key={item.id}
                className={`p-2 rounded-lg border transition-colors space-y-1.5 ${
                  attached
                    ? "border-emerald-500/60 bg-emerald-500/10"
                    : "border-slate-800 bg-slate-900/60 hover:border-slate-700"
                }`}
              >
                <div className="flex items-start justify-between gap-1">
                  <span className="text-[11px] font-bold text-slate-100 leading-snug line-clamp-2">
                    {item.name.replace(/_/g, " ")}
                  </span>
                  <span className="text-[9px] font-mono text-slate-400 shrink-0">
                    {item.durationSec.toFixed(1)}s
                  </span>
                </div>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() =>
                      handleToggleAttach(isIntroLike ? "BEFORE" : "AFTER")
                    }
                    className={`flex-1 py-1 rounded text-[10px] font-bold cursor-pointer transition-colors ${
                      attached
                        ? "bg-rose-500/20 text-rose-300 hover:bg-rose-500/30"
                        : "bg-cyan-600/80 hover:bg-cyan-500 text-white"
                    }`}
                  >
                    {attached
                      ? "Kaldır"
                      : isIntroLike
                        ? "+ Başa Ekle"
                        : "+ Sona Ekle"}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      </ScrollArea>
      <div className="p-2.5 border-t border-slate-800 text-[10px] text-slate-400 leading-relaxed bg-[#0a0e14]">
        <div className="font-bold text-slate-300 mb-1">Hızlı Kısayollar</div>
        <div>
          <kbd className="text-cyan-300">Q / W</kbd> Kırp ·{" "}
          <kbd className="text-cyan-300">X</kbd> Kes ·{" "}
          <kbd className="text-cyan-300">F</kbd> 3x Hız
        </div>
        <div>
          <kbd className="text-cyan-300">← / →</kbd> 0.05s ·{" "}
          <kbd className="text-cyan-300">↑ / ↓</kbd> Kesimler
        </div>
        <div>
          <kbd className="text-cyan-300">P</kbd> Test ·{" "}
          <kbd className="text-cyan-300">M</kbd> İşaret ·{" "}
          <kbd className="text-cyan-300">⌘Z</kbd> Geri Al ·{" "}
          <kbd className="text-cyan-300">\</kbd> Sığdır
        </div>
      </div>
    </aside>
  );
}
