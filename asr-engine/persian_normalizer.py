"""
Persian typography normalizer and ZWNJ-safe kinetic caption formatter.
Uses Hazm when installed, with a deterministic zero-dependency fallback so
the module always produces clean Persian RTL captions compatible with @remotion/captions.
"""

from __future__ import annotations

import re
from typing import Any

ZWNJ = "\u200c"

COMPOUND_FIXES: list[tuple[re.Pattern[str], str]] = [
    (re.compile(r"لپ\s+تاپ"), f"لپ{ZWNJ}تاپ"),
    (re.compile(r"کلمه\s+به\s+کلمه"), f"کلمه{ZWNJ}به{ZWNJ}کلمه"),
    (re.compile(r"سه\s+فنه"), f"سه{ZWNJ}فنه"),
    (re.compile(r"پایپ\s+لاین"), f"پایپ{ZWNJ}لاین"),
    (re.compile(r"نرم\s+افزار"), f"نرم{ZWNJ}افزار"),
    (re.compile(r"سخت\s+افزار"), f"سخت{ZWNJ}افزار"),
    (re.compile(r"موشن\s+گرافیک"), f"موشن{ZWNJ}گرافیک"),
    (re.compile(r"تایم\s+استمپ"), f"تایم{ZWNJ}استمپ"),
    (re.compile(r"فریم\s+ریت"), f"فریم{ZWNJ}ریت"),
    (re.compile(r"هم\s+زمان"), f"هم{ZWNJ}زمان"),
    (re.compile(r"هم\s+ترازی"), f"هم{ZWNJ}ترازی"),
    (re.compile(r"نیم\s+فاصله"), f"نیم{ZWNJ}فاصله"),
]

SINGLE_TOKEN_ZWNJ: dict[str, str] = {
    "میخواهم": f"می{ZWNJ}خواهم",
    "میخوام": f"می{ZWNJ}خوام",
    "میشود": f"می{ZWNJ}شود",
    "میشه": f"می{ZWNJ}شه",
    "میتواند": f"می{ZWNJ}تواند",
    "میتونه": f"می{ZWNJ}تونه",
    "میتونید": f"می{ZWNJ}تونید",
    "لپتاپ": f"لپ{ZWNJ}تاپ",
    "پایپلاین": f"پایپ{ZWNJ}لاین",
    "نرمافزار": f"نرم{ZWNJ}افزار",
    "سختافزار": f"سخت{ZWNJ}افزار",
}


class PersianSubtitleNormalizer:
    def __init__(self) -> None:
        self._hazm_normalizer = None
        try:
            from hazm import Normalizer  # type: ignore

            self._hazm_normalizer = Normalizer()
        except Exception:
            self._hazm_normalizer = None

    def normalize_token(self, text: str) -> str:
        clean = text.strip()
        if not clean:
            return clean

        # Preserve pure Latin/numeric tech tokens untouched (RTX 4050, WhisperX, NVENC)
        if re.fullmatch(r"[A-Za-z0-9._:/+-]+", clean):
            return clean

        # Arabic -> Persian character unification
        clean = (
            clean.replace("ي", "ی")
            .replace("ى", "ی")
            .replace("ك", "ک")
            .replace("ة", "ه")
            .replace("ـ", "")
        )
        # Strip Arabic diacritics except Persian fathatan tanwin (\u064B in کاملاً)
        clean = re.sub(r"[\u064C-\u0652\u0670]", "", clean)

        if self._hazm_normalizer is not None:
            clean = self._hazm_normalizer.normalize(clean)
        else:
            # Zero-dependency fallback for Persian verb prefixes & plural suffixes when Hazm is not installed
            clean = re.sub(r"\b(ن?می)\s+([\u0600-\u06FF]{2,})", rf"\1{ZWNJ}\2", clean)
            clean = re.sub(r"([\u0600-\u06FF]{2,})\s+(ها(?:ی|یی|یم|یت|یش|یمان|یتان|یشان)?)\b", rf"\1{ZWNJ}\2", clean)

        for pattern, replacement in COMPOUND_FIXES:
            clean = pattern.sub(replacement, clean)

        clean = SINGLE_TOKEN_ZWNJ.get(clean, clean)
        clean = re.sub(r"\s*\u200c\s*", ZWNJ, clean)
        return clean

    def normalize_word_list(self, words: list[dict[str, Any]]) -> list[dict[str, Any]]:
        """
        Normalizes word-level tokens and merges split Persian prefix/suffix tokens
        like ('می', 'تونید') -> 'می‌تونید' or ('فایل', 'ها') -> 'فایل‌ها' while locking original startMs/endMs.
        """
        merged: list[dict[str, Any]] = []
        i = 0
        while i < len(words):
            cur = words[i]
            cur_text = str(cur.get("text", "")).strip()
            if not cur_text:
                i += 1
                continue

            if i + 1 < len(words):
                nxt = words[i + 1]
                nxt_text = str(nxt.get("text", "")).strip()
                gap_ms = int(nxt.get("startMs", 0)) - int(cur.get("endMs", 0))
                is_prefix_pair = (
                    cur_text in ("می", "نمی")
                    and re.match(r"^[\u0600-\u06FF]{2,}", nxt_text)
                    and gap_ms < 220
                )
                is_plural_pair = (
                    re.match(r"^[\u0600-\u06FF]{2,}$", cur_text)
                    and nxt_text in ("ها", "های", "هایی", "تر", "ترین")
                    and gap_ms < 220
                )
                if is_prefix_pair or is_plural_pair:
                    combined = self.normalize_token(f"{cur_text}{ZWNJ}{nxt_text}")
                    merged.append(
                        {
                            "text": combined,
                            "startMs": int(cur["startMs"]),
                            "endMs": int(nxt["endMs"]),
                            "confidence": min(
                                float(cur.get("confidence", 0.92)),
                                float(nxt.get("confidence", 0.92)),
                            ),
                            "highlight": bool(cur.get("highlight") or nxt.get("highlight")),
                        }
                    )
                    i += 2
                    continue

            merged.append(
                {
                    "text": self.normalize_token(cur_text),
                    "startMs": int(cur["startMs"]),
                    "endMs": max(int(cur["startMs"]) + 60, int(cur["endMs"])),
                    "confidence": round(float(cur.get("confidence", 0.93)), 3),
                    "highlight": bool(cur.get("highlight", False)),
                }
            )
            i += 1

        return merged


def to_remotion_captions_schema(words: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """
    Converts normalized word tokens to exact @remotion/captions schema:
    text (leading space after index 0), startMs, endMs, timestampMs, confidence.
    """
    output: list[dict[str, Any]] = []
    for idx, item in enumerate(words):
        token_text = str(item["text"]).strip()
        start_ms = max(0, int(item["startMs"]))
        end_ms = max(start_ms + 60, int(item["endMs"]))
        output.append(
            {
                "text": token_text if idx == 0 else f" {token_text}",
                "startMs": start_ms,
                "endMs": end_ms,
                "timestampMs": (start_ms + end_ms) // 2,
                "confidence": round(float(item.get("confidence", 0.93)), 3),
                "highlight": bool(item.get("highlight", False)),
            }
        )
    return output
