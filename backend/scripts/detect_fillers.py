#!/usr/bin/env python3
"""
FastEditX — Birleşik Lokal Whisper Analiz Aracı
Apple Silicon (M1/M2/M3/M4) üzerinde otomatik olarak mlx-whisper (GPU) kullanır,
diğer platformlarda veya fallback durumunda faster-whisper (CPU) ile çalışır.

Tek taramada hem:
  1) Dolgu kelimeler & Hayalet Tereddüt ("ııı / eee / mmm") tespiti
  2) Güven skorlu (confidence) düzenlenebilir Türkçe altyazı satırları
üretir.
"""
import json
import platform
import re
import subprocess
import sys
import unicodedata
import numpy as np

SAMPLE_RATE = 16000

MLX_MODEL_MAP = {
    "tiny": "mlx-community/whisper-tiny-mlx",
    "base": "mlx-community/whisper-base-mlx",
    "small": "mlx-community/whisper-small-mlx",
    "medium": "mlx-community/whisper-medium-mlx",
    "turbo": "mlx-community/whisper-large-v3-turbo",
}

FILLER_REGEX = re.compile(
    r"^(ı{2,}|e{2,}|a{2,}|o{2,}|ö{2,}|u{2,}|ü{2,}|m{2,}|h+m+|ıh+|eh+|uh+|şee+y+|yaa+ni+)$",
    re.IGNORECASE,
)

EXACT_FILLERS = {
    "ıı", "ııı", "ıııı",
    "ee", "eee", "eeee",
    "mm", "mmm", "hmm", "hmmm", "hım", "hımm",
    "aa", "aaa", "öö", "ööö", "uu", "uuu",
    "ıh", "ıhm", "ehm", "uhm", "um", "uh", "er", "erm",
    "şey",
}


def normalize_tr(word: str) -> str:
    w = unicodedata.normalize("NFC", word.strip())
    w = w.replace("I", "ı").replace("İ", "i").lower()
    w = re.sub(r"[^\wçğıöşü]", "", w)
    return w


def is_filler(word: str) -> bool:
    norm = normalize_tr(word)
    if not norm or len(norm) < 2:
        return False
    if norm in EXACT_FILLERS:
        return True
    if FILLER_REGEX.match(norm):
        return True
    return False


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


def rms_for_range(audio: np.ndarray, start_sec: float, end_sec: float) -> float:
    i0 = max(0, int(start_sec * SAMPLE_RATE))
    i1 = min(len(audio), int(end_sec * SAMPLE_RATE))
    if i1 <= i0:
        return 0.0
    seg = audio[i0:i1]
    return float(np.sqrt(np.mean(seg * seg)))


def zcr_for_range(audio: np.ndarray, start_sec: float, end_sec: float) -> float:
    """Zero-crossing rate: voiced vowels ('ııı', 'eee') have low ZCR (<0.14), whereas breaths/pen clicks have high ZCR."""
    i0 = max(0, int(start_sec * SAMPLE_RATE))
    i1 = min(len(audio), int(end_sec * SAMPLE_RATE))
    if i1 - i0 < 32:
        return 1.0
    seg = audio[i0:i1]
    crossings = np.sum(np.abs(np.diff(np.signbit(seg))))
    return float(crossings) / float(len(seg))


def build_captions(all_words: list[tuple[float, float, str, float]]) -> list[dict]:
    captions: list[dict] = []
    cur: list[tuple[float, float, str, float]] = []
    cur_chars = 0

    def flush():
        if not cur:
            return
        min_prob = min(w[3] for w in cur)
        avg_prob = sum(w[3] for w in cur) / len(cur)
        captions.append({
            "id": f"cap_{len(captions)}",
            "startSec": round(cur[0][0], 3),
            "endSec": round(cur[-1][1], 3),
            "text": " ".join(w[2] for w in cur),
            "confidence": round(min(min_prob * 0.6 + avg_prob * 0.4, 1.0), 2),
        })

    for w in all_words:
        w_start, w_end, w_text, _ = w
        if not w_text:
            continue
        gap = (w_start - cur[-1][1]) if cur else 0.0
        if cur and (
            len(cur) >= 4
            or cur_chars + len(w_text) > 24
            or gap > 0.55
            or cur[-1][2].endswith((".", "?", "!"))
        ):
            flush()
            cur = []
            cur_chars = 0
        cur.append(w)
        cur_chars += len(w_text) + 1

    flush()
    return captions


def transcribe_with_mlx(audio: np.ndarray, model_size: str):
    import mlx_whisper

    repo = MLX_MODEL_MAP.get(model_size, MLX_MODEL_MAP["turbo"])
    result = mlx_whisper.transcribe(
        audio,
        path_or_hf_repo=repo,
        language="tr",
        word_timestamps=True,
        condition_on_previous_text=False,
        initial_prompt="Iıı, eee, mmm, hmm, şimdi bu TYT AYT matematik sorusunu çözelim.",
    )
    all_words: list[tuple[float, float, str, float]] = []
    for seg in result.get("segments", []):
        for w in seg.get("words", []) or []:
            txt = str(w.get("word", "")).strip()
            if txt:
                start = float(w.get("start", 0.0))
                end = float(w.get("end", start + 0.1))
                prob = float(w.get("probability", 0.9) or 0.9)
                all_words.append((start, end, txt, prob))

    duration = float(len(audio)) / float(SAMPLE_RATE)
    return all_words, str(result.get("language", "tr")), duration, f"mlx-whisper ({repo.split('/')[-1]})"


def transcribe_with_faster_whisper(audio: np.ndarray, model_size: str):
    from faster_whisper import WhisperModel

    fw_size = "base" if model_size == "turbo" else model_size
    model = WhisperModel(fw_size, device="cpu", compute_type="int8")
    segments, info = model.transcribe(
        audio,
        language="tr",
        word_timestamps=True,
        vad_filter=True,
        vad_parameters={"min_silence_duration_ms": 280},
        initial_prompt="Iıı, eee, mmm, hmm, aaa, şimdi bu TYT AYT matematik sorusunu çözelim.",
    )

    all_words: list[tuple[float, float, str, float]] = []
    for seg in segments:
        if not seg.words:
            continue
        for w in seg.words:
            txt = w.word.strip()
            if txt:
                prob = float(getattr(w, "probability", 0.9) or 0.9)
                all_words.append((float(w.start), float(w.end), txt, prob))

    return all_words, info.language, float(info.duration), f"faster-whisper ({fw_size})"


def main():
    if len(sys.argv) < 2:
        print(json.dumps({"error": "Video/ses yolu gerekli"}))
        sys.exit(1)

    media_path = sys.argv[1]
    model_size = sys.argv[2] if len(sys.argv) > 2 else "turbo"
    force_cpu = "--cpu" in sys.argv[3:]

    audio = decode_audio_ffmpeg(media_path)

    use_mlx = (not force_cpu) and platform.system() == "Darwin" and platform.machine() == "arm64"
    all_words = []
    language = "tr"
    duration = float(len(audio)) / float(SAMPLE_RATE)
    engine = "faster-whisper"

    if use_mlx:
        try:
            all_words, language, duration, engine = transcribe_with_mlx(audio, model_size)
        except Exception as mlx_err:
            sys.stderr.write(f"[FastEditX] mlx-whisper fallback: {mlx_err}\n")
            all_words, language, duration, engine = transcribe_with_faster_whisper(audio, model_size)
    else:
        all_words, language, duration, engine = transcribe_with_faster_whisper(audio, model_size)

    fillers = []

    # 1) Explicit filler words & immediate stutter repetitions
    for idx, (start, end, word, _) in enumerate(all_words):
        if is_filler(word):
            s = max(0.0, round(start - 0.03, 3))
            e = round(end + 0.03, 3)
            if e - s >= 0.08:
                fillers.append({"startSec": s, "endSec": e, "word": word})
        elif idx > 0:
            prev_s, prev_e, prev_w, _ = all_words[idx - 1]
            norm_curr = normalize_tr(word)
            norm_prev = normalize_tr(prev_w)
            if (
                len(norm_curr) >= 3
                and norm_curr == norm_prev
                and (start - prev_e) < 0.45
                and (prev_e - prev_s) >= 0.12
            ):
                fillers.append({
                    "startSec": max(0.0, round(prev_s - 0.02, 3)),
                    "endSec": round(prev_e + 0.02, 3),
                    "word": f"tekrar: {prev_w}",
                })

    # 2) Ghost Filler Detection: voiced vowel gaps ('ııı', 'eee') between consecutive words
    if len(all_words) >= 4:
        sample_step = max(1, len(all_words) // 40)
        word_rms_samples = [
            rms_for_range(audio, s, e)
            for s, e, _, _ in all_words[::sample_step]
            if e - s >= 0.08
        ]
        speech_rms = float(np.median(word_rms_samples)) if word_rms_samples else 0.02
        voice_threshold = max(0.007, speech_rms * 0.22)

        for idx in range(1, len(all_words)):
            prev_end = all_words[idx - 1][1]
            next_start = all_words[idx][0]
            gap = next_start - prev_end

            if 0.24 <= gap <= 2.6:
                inner_s = prev_end + 0.035
                inner_e = next_start - 0.035
                if inner_e > inner_s:
                    gap_rms = rms_for_range(audio, inner_s, inner_e)
                    gap_zcr = zcr_for_range(audio, inner_s, inner_e)
                    # Sustained voiced vowel ('ııı'/'eee') has clear voice energy + low zero-crossing rate
                    if gap_rms >= voice_threshold and gap_zcr <= 0.16:
                        fillers.append({
                            "startSec": round(inner_s, 3),
                            "endSec": round(inner_e, 3),
                            "word": "ııı / tereddüt",
                            "kind": "HESITATION",
                        })

    # Sort and deduplicate overlapping detections
    fillers.sort(key=lambda x: x["startSec"])
    merged = []
    for f in fillers:
        if merged and f["startSec"] <= merged[-1]["endSec"] + 0.05:
            merged[-1]["endSec"] = max(merged[-1]["endSec"], f["endSec"])
        else:
            merged.append(f)

    captions = build_captions(all_words)
    compact_words = [
        {"s": round(w[0], 3), "e": round(w[1], 3), "w": w[2]}
        for w in all_words
    ]

    print(json.dumps({
        "engine": engine,
        "language": language,
        "duration": round(float(duration), 2),
        "wordCount": len(all_words),
        "fillers": merged,
        "captions": captions,
        "words": compact_words,
    }, ensure_ascii=False))


if __name__ == "__main__":
    main()
