#!/usr/bin/env python3
"""
FastEditX — Lokal Türkçe TikTok/Shorts Kelime Vurgulu (Karaoke) .ASS Altyazı Üretici
faster-whisper (int8) + ffmpeg PCM decode ile %100 lokal çalışır.
"""
import json
import subprocess
import sys
import numpy as np
from faster_whisper import WhisperModel

SAMPLE_RATE = 16000


def decode_audio_ffmpeg(media_path: str) -> np.ndarray:
    cmd = [
        "ffmpeg",
        "-nostdin",
        "-threads", "0",
        "-i", media_path,
        "-f", "f32le",
        "-ac", "1",
        "-acodec", "pcm_f32le",
        "-ar", str(SAMPLE_RATE),
        "-loglevel", "error",
        "pipe:1",
    ]
    proc = subprocess.run(cmd, capture_output=True, check=True)
    return np.frombuffer(proc.stdout, dtype=np.float32)


def fmt_ass_time(sec: float) -> str:
    sec = max(0.0, sec)
    h = int(sec // 3600)
    m = int((sec % 3600) // 60)
    s = int(sec % 60)
    cs = int(round((sec - int(sec)) * 100))
    if cs >= 100:
        cs = 99
    return f"{h}:{m:02d}:{s:02d}.{cs:02d}"


def escape_ass(text: str) -> str:
    return text.replace("\\", "\\\\").replace("{", "\\{").replace("}", "\\}")


def build_ass(words: list[tuple[float, float, str]]) -> tuple[str, int]:
    # Group words into punchy 3-4 word TikTok captions
    groups: list[list[tuple[float, float, str]]] = []
    cur: list[tuple[float, float, str]] = []
    cur_chars = 0

    for w in words:
        w_start, w_end, w_text = w
        if not w_text:
            continue
        gap = (w_start - cur[-1][1]) if cur else 0.0
        if cur and (
            len(cur) >= 4
            or cur_chars + len(w_text) > 22
            or gap > 0.55
            or cur[-1][2].endswith((".", "?", "!"))
        ):
            groups.append(cur)
            cur = []
            cur_chars = 0

        cur.append(w)
        cur_chars += len(w_text) + 1

    if cur:
        groups.append(cur)

    header = """[Script Info]
ScriptType: v4.00+
PlayResX: 1080
PlayResY: 1920
WrapStyle: 0
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: TikTok,Arial,68,&H00FFFFFF,&H0000FFFF,&H00000000,&H80000000,-1,0,0,0,100,100,0,0,1,5,2,2,60,60,340,1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""

    events: list[str] = []
    for grp in groups:
        # Emit one dialogue line per active word in the group for crisp karaoke highlight
        for active_idx, (a_start, a_end, _) in enumerate(grp):
            next_start = grp[active_idx + 1][0] if active_idx + 1 < len(grp) else a_end
            line_end = max(a_end, min(next_start, a_end + 0.12))
            if line_end <= a_start:
                continue

            parts: list[str] = []
            for j, (_, _, txt) in enumerate(grp):
                safe = escape_ass(txt.upper())
                if j == active_idx:
                    # Vibrant yellow highlight (&H0015CCFA -> BGR for #FACC15) + slight pop
                    parts.append(r"{\c&H0015CCFA&\fscx108\fscy108}" + safe + r"{\c&H00FFFFFF&\fscx100\fscy100}")
                else:
                    parts.append(safe)

            events.append(
                f"Dialogue: 0,{fmt_ass_time(a_start)},{fmt_ass_time(line_end)},TikTok,,0,0,0,,{' '.join(parts)}"
            )

    return header + "\n".join(events) + "\n", len(groups)


def main():
    if len(sys.argv) < 3:
        print(json.dumps({"error": "Kullanım: generate_subtitles.py <media> <out.ass> [model]"}))
        sys.exit(1)

    media_path = sys.argv[1]
    out_ass_path = sys.argv[2]
    model_size = sys.argv[3] if len(sys.argv) > 3 else "base"

    audio = decode_audio_ffmpeg(media_path)
    model = WhisperModel(model_size, device="cpu", compute_type="int8")

    segments, info = model.transcribe(
        audio,
        language="tr",
        word_timestamps=True,
        vad_filter=True,
        vad_parameters={"min_silence_duration_ms": 250},
        initial_prompt="Matematik sorusu çözümü, TYT, AYT, denklem, asal sayı, fonksiyon.",
    )

    words: list[tuple[float, float, str]] = []
    for seg in segments:
        if not seg.words:
            continue
        for w in seg.words:
            txt = w.word.strip()
            if txt:
                words.append((float(w.start), float(w.end), txt))

    ass_content, group_count = build_ass(words)
    with open(out_ass_path, "w", encoding="utf-8") as f:
        f.write(ass_content)

    print(json.dumps({
        "language": info.language,
        "wordCount": len(words),
        "captionGroups": group_count,
        "assPath": out_ass_path,
    }, ensure_ascii=False))


if __name__ == "__main__":
    main()
