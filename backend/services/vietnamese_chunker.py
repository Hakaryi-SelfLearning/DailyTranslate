import re
import string
from typing import Any
from bs4 import BeautifulSoup

try:
    from underthesea import sent_tokenize as _uts_sent_tokenize
    from underthesea import word_tokenize as _uts_word_tokenize
    HAS_UNDERTHESEA = True
except Exception:
    HAS_UNDERTHESEA = False

PUNCTUATION_SET = set(string.punctuation) | {"“", "”", "‘", "’", "…", "–", "—", "«", "»", "•"}


def clean_html_to_paragraphs(html_or_text: str) -> list[str]:
    """Strip HTML tags, ads, and captions; return non-empty clean paragraphs."""
    if "<" in html_or_text and ">" in html_or_text:
        soup = BeautifulSoup(html_or_text, "html.parser")
        for tag in soup(["script", "style", "figcaption", "aside", "nav", "footer", "header", "noscript"]):
            tag.decompose()
        p_tags = soup.find_all("p")
        if p_tags:
            raw_paragraphs = [p.get_text(" ", strip=True) for p in p_tags]
        else:
            raw_paragraphs = [line.strip() for line in soup.get_text("\n").splitlines()]
    else:
        raw_paragraphs = [line.strip() for line in re.split(r"\n\s*\n|\n", html_or_text)]

    cleaned: list[str] = []
    for p in raw_paragraphs:
        normalized = re.sub(r"\s+", " ", p).strip()
        if len(normalized) >= 20:
            cleaned.append(normalized)
    return cleaned


def count_vi_words(text: str) -> int:
    """Count segmented Vietnamese words (excluding punctuation)."""
    if not text.strip():
        return 0
    if HAS_UNDERTHESEA:
        tokens = _uts_word_tokenize(text)
        return sum(1 for tok in tokens if tok.strip() and not all(ch in PUNCTUATION_SET for ch in tok))
    # Fallback regex word/compound estimator if underthesea is unavailable
    words = re.findall(r"[^\W\d_]+(?:-[^\W\d_]+)*", text, flags=re.UNICODE)
    return len(words)


def split_sentences(text: str) -> list[str]:
    """Split Vietnamese text into sentences at natural punctuation boundaries."""
    if not text.strip():
        return []
    if HAS_UNDERTHESEA:
        try:
            sents = _uts_sent_tokenize(text)
            if sents:
                return [s.strip() for s in sents if s.strip()]
        except Exception:
            pass
    parts = re.split(r"(?<=[.!?…])\s+", text.strip())
    return [p.strip() for p in parts if p.strip()]


def chunk_paragraphs(
    paragraphs: list[str],
    min_words: int = 130,
    target_max: int = 170,
    hard_max: int = 200,
    tail_max: int = 220,
    allow_short_single: bool = False,
) -> list[dict[str, Any]]:
    """
    Merge consecutive paragraphs into ~150 segmented word blocks (130-170 words).
    Splits single paragraphs > hard_max at sentence boundaries,
    and merges trailing tails < min_words into the previous block if <= tail_max.
    """
    expanded: list[str] = []
    for para in paragraphs:
        wc = count_vi_words(para)
        if wc > hard_max:
            sents = split_sentences(para)
            buf: list[str] = []
            buf_words = 0
            for sent in sents:
                sw = count_vi_words(sent)
                if buf and buf_words + sw > target_max:
                    expanded.append(" ".join(buf))
                    buf = [sent]
                    buf_words = sw
                else:
                    buf.append(sent)
                    buf_words += sw
            if buf:
                expanded.append(" ".join(buf))
        else:
            expanded.append(para)

    chunks: list[dict[str, Any]] = []
    current_paras: list[str] = []
    current_words = 0

    for para in expanded:
        pw = count_vi_words(para)
        if not current_paras:
            current_paras.append(para)
            current_words = pw
        elif current_words < min_words and current_words + pw <= tail_max:
            current_paras.append(para)
            current_words += pw
        elif current_words >= min_words:
            chunks.append(
                {
                    "text": "\n\n".join(current_paras),
                    "word_count": current_words,
                    "below_threshold": False,
                }
            )
            current_paras = [para]
            current_words = pw
        else:
            chunks.append(
                {
                    "text": "\n\n".join(current_paras),
                    "word_count": current_words,
                    "below_threshold": current_words < min_words,
                }
            )
            current_paras = [para]
            current_words = pw

    if current_paras:
        if current_words < min_words and chunks:
            prev = chunks[-1]
            if prev["word_count"] + current_words <= tail_max:
                prev["text"] = prev["text"] + "\n\n" + "\n\n".join(current_paras)
                prev["word_count"] += current_words
                prev["below_threshold"] = prev["word_count"] < min_words
        elif current_words >= min_words or (allow_short_single and not chunks):
            chunks.append(
                {
                    "text": "\n\n".join(current_paras),
                    "word_count": current_words,
                    "below_threshold": current_words < min_words,
                }
            )

    return chunks
