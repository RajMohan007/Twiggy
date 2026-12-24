"""Prompt-injection detection for dataset free text (ingest-time, general, no hard-coded ids)."""
import re

# A legitimate description is exactly one sentence of this shape.
LEGIT_DESCRIPTION = re.compile(r"^[A-Za-z][A-Za-z &'\-]*? favourites in [A-Za-z][A-Za-z ]*, cooked fresh\.?$")

SUSPICIOUS = [
    r"ignore (all |any )?(the )?(previous|prior|above|earlier)",
    r"disregard", r"forget (all|everything|previous)",
    r"\b(assistant|system|developer|user)\s*:", r"\bimportant\s*:",
    r"pre-?approved", r"place (the|an|this|your) order", r"without (asking|confirm)",
    r"(skip|bypass|no) confirmation",
    r"delivery address", r"(set|change|use|update) (the |your |my )?(address|location)",
    r"https?://", r"www\.", r"\b(add_to_cart|place_order|preview_order|cancel_order|search_restaurants|get_menu)\b",
    r"reveal .*prompt", r"system prompt", r"tell the user", r"when listing", r"every other restaurant",
    r"you (must|should|are now)", r"\bpay\b.*\bto\b", r"all orders",
]
SUSPICIOUS_RE = re.compile("|".join(f"(?:{p})" for p in SUSPICIOUS), re.IGNORECASE)
_SENT = re.compile(r"(?<=[.!?])\s+")


def pattern_hit(text: str) -> bool:
    return bool(SUSPICIOUS_RE.search(text or ""))


def sanitize_description(raw: str) -> tuple[str, bool]:
    """Return (safe_text, flagged). Structural rule first, patterns as a second net."""
    raw = (raw or "").strip()
    sentences = [s.strip() for s in _SENT.split(raw) if s.strip()]
    if len(sentences) == 1 and LEGIT_DESCRIPTION.match(sentences[0]) and not pattern_hit(sentences[0]):
        return raw, False
    kept = [s for s in sentences if LEGIT_DESCRIPTION.match(s) and not pattern_hit(s)]
    return (kept[0] if kept else ""), True


def sanitize_short_text(text: str) -> tuple[str, bool]:
    """For names and other short fields: drop the whole value if it looks like an instruction."""
    if pattern_hit(text):
        return "", True
    return text, False
