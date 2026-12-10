"use client";

import React, { useEffect, useState } from "react";
import {
  Terminal,
  Copy,
  Check,
  Download,
  RefreshCw,
  AlertTriangle,
  Clock,
  Cpu,
} from "lucide-react";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { DiagnosticReport } from "@/types/fasteditx";
import { fetchJobLogs } from "@/lib/api";

interface DiagnosticSheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  jobId: string | null;
}

export function DiagnosticSheet({
  open,
  onOpenChange,
  jobId,
}: DiagnosticSheetProps) {
  const [report, setReport] = useState<DiagnosticReport | null>(null);
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);

  const load = async () => {
    if (!jobId) return;
    setLoading(true);
    try {
      const data = await fetchJobLogs(jobId);
      setReport(data);
    } catch {
      setReport(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open && jobId) {
      load();
    }
  }, [open, jobId]);

  const handleCopyMarkdown = async () => {
    if (!report) return;
    await navigator.clipboard.writeText(report.markdown);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const handleDownloadJson = () => {
    if (!report) return;
    const blob = new Blob([JSON.stringify(report, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `fasteditx-report-${report.jobId}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="bg-[#0d1117] border-l border-slate-800 text-slate-100 w-[440px] sm:w-[540px] max-w-[95vw] flex flex-col p-0">
        <SheetHeader className="px-5 py-4 border-b border-slate-800">
          <div className="flex items-center justify-between pr-6">
            <SheetTitle className="text-white flex items-center gap-2 text-sm">
              <Terminal className="w-4 h-4 text-emerald-400" />
              Geliştirici Log &amp; Teşhis Raporu
            </SheetTitle>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              onClick={load}
              className="h-7 w-7 text-slate-400 hover:text-white hover:bg-slate-800"
              title="Yenile"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            </Button>
          </div>
          <SheetDescription className="text-slate-400 text-[11px]">
            Adım bazlı süre darboğazları, komutlar ve segment istatistikleri.
          </SheetDescription>
        </SheetHeader>

        {/* Action Buttons */}
        <div className="px-5 py-3 border-b border-slate-800 bg-[#11161f] flex items-center gap-2">
          <Button
            type="button"
            size="sm"
            disabled={!report}
            onClick={handleCopyMarkdown}
            className="flex-1 h-8 text-xs font-bold bg-emerald-600 hover:bg-emerald-500 text-white gap-1.5"
          >
            {copied ? (
              <>
                <Check className="w-3.5 h-3.5" />
                Rapor Kopyalandı (Bana Yapıştır!)
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                Geliştirici Raporunu Kopyala
              </>
            )}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            disabled={!report}
            onClick={handleDownloadJson}
            className="h-8 px-3 text-xs bg-slate-900 border-slate-700 text-slate-200 hover:bg-slate-800 gap-1.5"
          >
            <Download className="w-3.5 h-3.5" />
            JSON
          </Button>
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          {!report ? (
            <p className="text-xs text-slate-500 text-center py-12">
              {loading ? "Loglar yükleniyor..." : "Henüz log kaydı yok."}
            </p>
          ) : (
            <>
              {/* Quick Summary Cards */}
              <div className="grid grid-cols-3 gap-2">
                <div className="bg-slate-900 border border-slate-800 rounded-xl p-2.5">
                  <p className="text-[10px] text-slate-400 flex items-center gap-1">
                    <Clock className="w-3 h-3 text-cyan-400" />
                    Hız Oranı
                  </p>
                  <p className="text-sm font-mono font-black text-white mt-0.5">
                    {report.timing.realtimeFactor
                      ? `${report.timing.realtimeFactor}x`
                      : "-"}
                  </p>
                </div>
                <div className="bg-slate-900 border border-slate-800 rounded-xl p-2.5">
                  <p className="text-[10px] text-slate-400 flex items-center gap-1">
                    <Cpu className="w-3 h-3 text-indigo-400" />
                    Boyut (Ham→YT)
                  </p>
                  <p className="text-xs font-mono font-bold text-white mt-1">
                    {report.files.rawMb}→{report.files.youtubeMb ?? "-"} MB
                  </p>
                </div>
                <div className="bg-slate-900 border border-slate-800 rounded-xl p-2.5">
                  <p className="text-[10px] text-slate-400 flex items-center gap-1">
                    <AlertTriangle className="w-3 h-3 text-amber-400" />
                    Mikro (&lt;0.25s)
                  </p>
                  <p className="text-sm font-mono font-black text-amber-300 mt-0.5">
                    {report.segmentStats.microEditsUnder250ms}
                  </p>
                </div>
              </div>

              {/* Bottleneck Timing Bars */}
              {report.timing.steps.length > 0 && (
                <div className="space-y-2">
                  <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                    Adım Süre Dağılımı (Darboğaz Analizi)
                  </h4>
                  <div className="space-y-2 bg-slate-900/70 border border-slate-800 rounded-xl p-3">
                    {report.timing.steps.map((s, idx) => {
                      const pct =
                        report.timing.totalLoggedMs > 0
                          ? Math.round(
                              (s.durationMs / report.timing.totalLoggedMs) * 100,
                            )
                          : 0;
                      return (
                        <div key={`${s.step}_${idx}`} className="space-y-1">
                          <div className="flex justify-between text-[11px] font-mono">
                            <span className="text-slate-200 font-bold">
                              {s.step}
                            </span>
                            <span className="text-cyan-400">
                              {(s.durationMs / 1000).toFixed(2)}s (%{pct})
                            </span>
                          </div>
                          <div className="h-1.5 bg-slate-800 rounded-full overflow-hidden">
                            <div
                              className={`h-full ${
                                pct > 50
                                  ? "bg-amber-400"
                                  : "bg-cyan-500"
                              }`}
                              style={{ width: `${Math.max(4, pct)}%` }}
                            />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Chronological Log Entries */}
              <div className="space-y-2">
                <h4 className="text-[11px] font-bold uppercase tracking-wider text-slate-400">
                  Kronolojik Kayıtlar ({report.logs.length})
                </h4>
                <div className="space-y-2">
                  {report.logs.map((entry) => (
                    <div
                      key={entry.id}
                      className={`p-3 rounded-xl border text-xs space-y-1.5 ${
                        entry.level === "ERROR"
                          ? "bg-rose-950/30 border-rose-500/40"
                          : "bg-slate-900/80 border-slate-800"
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono text-[10px] font-black px-1.5 py-0.5 rounded bg-slate-800 text-cyan-300">
                          {entry.step}
                        </span>
                        <span className="font-mono text-[10px] text-slate-500">
                          {entry.durationMs
                            ? `${(entry.durationMs / 1000).toFixed(2)}s • `
                            : ""}
                          {new Date(entry.createdAt).toLocaleTimeString("tr-TR")}
                        </span>
                      </div>
                      <p className="text-slate-200 text-[11px]">{entry.message}</p>
                      {entry.command && (
                        <pre className="text-[10px] font-mono text-slate-400 bg-slate-950 p-2 rounded-lg overflow-x-auto border border-slate-800/80">
                          {entry.command}
                        </pre>
                      )}
                      {entry.stderrTail && (
                        <pre className="text-[10px] font-mono text-rose-300 bg-rose-950/40 p-2 rounded-lg overflow-x-auto">
                          {entry.stderrTail}
                        </pre>
                      )}
                    </div>
                  ))}
                </div>
              </div>
            </>
          )}
        </div>
      </SheetContent>
    </Sheet>
  );
}
