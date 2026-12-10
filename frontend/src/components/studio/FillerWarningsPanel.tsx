"use client";

import React, { useState } from "react";
import {
  AlertTriangle,
  Check,
  Loader2,
  Play,
  Plus,
  Scissors,
  Search,
  X,
} from "lucide-react";
import { FillerWarningItem, TimelineSegment } from "@/types/fasteditx";
import { fmtTimecode, insertManualRange } from "@/components/NleTimelineDock";

interface FillerWarningsPanelProps {
  warnings: FillerWarningItem[];
  customWords: string;
  onChangeCustomWords: (next: string) => void;
  isScanning: boolean;
  onScan: (wordsOverride?: string) => void;
  canEdit: boolean;
  draftSegments: TimelineSegment[];
  onCommitSegments: (next: TimelineSegment[]) => void;
  onSoloListenRange: (startSec: number, endSec: number) => void;
  onDismissWarning: (id: string) => void;
}

export function FillerWarningsPanel({
  warnings,
  customWords,
  onChangeCustomWords,
  isScanning,
  onScan,
  canEdit,
  draftSegments,
  onCommitSegments,
  onSoloListenRange,
  onDismissWarning,
}: FillerWarningsPanelProps) {
  const [newWord, setNewWord] = useState("");

  const wordChips = customWords
    .split(/[,;\n]+/)
    .map((w) => w.trim())
    .filter(Boolean);

  const addChip = () => {
    const clean = newWord.trim().toLowerCase();
    if (!clean || wordChips.includes(clean)) {
      setNewWord("");
      return;
    }
    const updated = [...wordChips, clean].join(", ");
    onChangeCustomWords(updated);
    setNewWord("");
  };

  const removeChip = (target: string) => {
    const updated = wordChips.filter((w) => w !== target).join(", ");
    onChangeCustomWords(updated);
  };

  const isAlreadyCut = (w: FillerWarningItem) => {
    const mid = (w.startSec + w.endSec) / 2;
    return draftSegments.some(
      (s) => s.action === "CUT" && mid >= s.startSec && mid <= s.endSec,
    );
  };

  const activeWarnings = warnings.filter((w) => !isAlreadyCut(w));
  const hesitationWarnings = activeWarnings.filter(
    (w) => w.kind === "HESITATION",
  );

  const handleCutOne = (w: FillerWarningItem) => {
    const next = insertManualRange(
      draftSegments,
      Math.max(0, w.startSec),
      w.endSec,
      "CUT",
      0,
    );
    onCommitSegments(next);
  };

  const handleCutAllHesitations = () => {
    if (hesitationWarnings.length === 0) return;
    let next = [...draftSegments];
    for (const w of hesitationWarnings) {
      next = insertManualRange(
        next,
        Math.max(0, w.startSec),
        w.endSec,
        "CUT",
        0,
      );
    }
    onCommitSegments(next);
  };

  return (
    <div className="p-2.5 space-y-2.5">
      {/* Watch-word chips & Scan button */}
      <div className="p-2.5 rounded-lg bg-slate-900/80 border border-amber-500/30 space-y-2">
        <div className="flex items-center justify-between">
          <span className="text-[10px] font-bold uppercase tracking-wider text-amber-300 flex items-center gap-1">
            <AlertTriangle className="w-3 h-3" />
            Uyarı Kelimeleri (&quot;ııı&quot; + Özel)
          </span>
          <span className="text-[9px] text-slate-400">
            {activeWarnings.length} aktif
          </span>
        </div>

        <div className="flex flex-wrap gap-1">
          {wordChips.map((chip) => (
            <span
              key={chip}
              className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-500/15 border border-amber-500/30 text-[10px] font-semibold text-amber-200"
            >
              {chip}
              <button
                type="button"
                onClick={() => removeChip(chip)}
                className="text-amber-300/70 hover:text-white cursor-pointer"
                title="Kelimeyi çıkar"
              >
                <X className="w-2.5 h-2.5" />
              </button>
            </span>
          ))}
        </div>

        <div className="flex items-center gap-1">
          <input
            type="text"
            value={newWord}
            onChange={(e) => setNewWord(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter") {
                e.preventDefault();
                addChip();
              }
            }}
            placeholder="Kelime ekle (ör. şimdi, arkadaşlar)..."
            className="flex-1 min-w-0 bg-slate-950 border border-slate-700 rounded px-2 py-1 text-[11px] text-white placeholder:text-slate-500 focus:outline-none focus:ring-1 focus:ring-amber-400"
          />
          <button
            type="button"
            onClick={addChip}
            className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-amber-300 text-[11px] font-bold cursor-pointer"
            title="Listeye ekle"
          >
            <Plus className="w-3.5 h-3.5" />
          </button>
        </div>

        <button
          type="button"
          disabled={isScanning}
          onClick={() => onScan(wordChips.join(", "))}
          className="w-full py-1.5 px-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-50 text-slate-950 text-[11px] font-black flex items-center justify-center gap-1.5 cursor-pointer transition-colors"
        >
          {isScanning ? (
            <>
              <Loader2 className="w-3.5 h-3.5 animate-spin" />
              Taranıyor (&quot;ııı&quot; &amp; Kelimeler)...
            </>
          ) : (
            <>
              <Search className="w-3.5 h-3.5" />
              &quot;ııı&quot; ve Uyarı Kelimelerini Tara
            </>
          )}
        </button>
      </div>

      {/* Bulk action for hesitations */}
      {canEdit && hesitationWarnings.length > 0 && (
        <button
          type="button"
          onClick={handleCutAllHesitations}
          className="w-full py-1.5 px-2 rounded-lg bg-rose-500/15 hover:bg-rose-500/25 border border-rose-500/40 text-[10px] font-bold text-rose-200 cursor-pointer flex items-center justify-center gap-1.5"
        >
          <Scissors className="w-3 h-3" />
          Tüm &quot;ııı / Tereddüt&quot; Seslerini Tek Tıkla Kes (
          {hesitationWarnings.length})
        </button>
      )}

      {/* Warning cards */}
      {warnings.length === 0 ? (
        <p className="text-[11px] text-slate-500 text-center py-6 px-2 leading-relaxed">
          Henüz tarama yapılmadı veya uyarı bulunamadı. Yukarıdaki{" "}
          <strong className="text-amber-300">Tara</strong> butonuna basınca
          videodaki tüm <em>&quot;ııı / eee&quot;</em> sesleri ve özel uyarı
          kelimelerin burada sarı kart olarak listelenir.
        </p>
      ) : (
        <div className="space-y-1.5">
          {warnings.map((w) => {
            const cutDone = isAlreadyCut(w);
            const badgeText =
              w.kind === "HESITATION"
                ? "ııı / Tereddüt"
                : w.kind === "REPEAT"
                  ? "Tekrar"
                  : "Uyarı Kelimesi";
            return (
              <div
                key={w.id}
                className={`p-2 rounded-lg border space-y-1.5 transition-colors ${
                  cutDone
                    ? "border-emerald-500/30 bg-emerald-950/20 opacity-65"
                    : "border-amber-500/40 bg-amber-950/20 hover:border-amber-400"
                }`}
              >
                <div className="flex items-center justify-between gap-1.5">
                  <div className="flex items-center gap-1.5 min-w-0">
                    <span
                      className={`text-[9px] font-black px-1.5 py-0.5 rounded shrink-0 ${
                        cutDone
                          ? "bg-emerald-500/20 text-emerald-300"
                          : w.kind === "HESITATION"
                            ? "bg-amber-500/25 text-amber-200"
                            : "bg-fuchsia-500/20 text-fuchsia-200"
                      }`}
                    >
                      {cutDone ? "KESİLDİ ✓" : badgeText}
                    </span>
                    <span className="text-[11px] font-bold text-white truncate">
                      &quot;{w.word}&quot;
                    </span>
                  </div>
                  <span className="text-[10px] font-mono text-slate-400 shrink-0">
                    {fmtTimecode(w.startSec)} ({(w.endSec - w.startSec).toFixed(2)}s)
                  </span>
                </div>

                {w.contextText && (
                  <p className="text-[10px] text-slate-400 line-clamp-2 italic">
                    …{w.contextText}…
                  </p>
                )}

                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() =>
                      onSoloListenRange(
                        Math.max(0, w.startSec - 0.35),
                        w.endSec + 0.35,
                      )
                    }
                    className="flex-1 py-1 px-2 rounded bg-slate-800 hover:bg-slate-700 text-[10px] font-bold text-cyan-200 flex items-center justify-center gap-1 cursor-pointer"
                    title="Bu anı 0.35s öncesi ve sonrasıyla dinle"
                  >
                    <Play className="w-2.5 h-2.5 fill-current" />
                    Dinle
                  </button>
                  {canEdit && !cutDone && (
                    <button
                      type="button"
                      onClick={() => handleCutOne(w)}
                      className="flex-1 py-1 px-2 rounded bg-rose-600 hover:bg-rose-500 text-[10px] font-bold text-white flex items-center justify-center gap-1 cursor-pointer"
                      title="Sadece bu uyarı aralığını tek tıkla kes"
                    >
                      <Scissors className="w-2.5 h-2.5" />
                      Kes
                    </button>
                  )}
                  {!cutDone && (
                    <button
                      type="button"
                      onClick={() => onDismissWarning(w.id)}
                      className="py-1 px-2 rounded bg-slate-800/80 hover:bg-slate-700 text-[10px] font-bold text-slate-400 hover:text-slate-200 cursor-pointer"
                      title="Bu uyarıyı yoksay"
                    >
                      <Check className="w-3 h-3" />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
