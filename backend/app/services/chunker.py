"""Story text handling: language detection, normalization and safe chunking.

Cloud TTS calls have their own limits, so long stories are split on sentence
and clause boundaries, never inside a word or between a number and its unit.
"""

from __future__ import annotations

import re

from ..config import CHUNK_CHARS, LANGUAGE_NAMES, MIN_CHUNK_CHARS

LANGUAGES = LANGUAGE_NAMES

SENTENCE_END = set("。！？!?…；;؟\n")
CLAUSE_END = re.compile(r"(?<=[，,、：:])")
CJK = re.compile(r"[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff]")
KANA = re.compile(r"[\u3040-\u30ff]")
HANGUL = re.compile(r"[\uac00-\ud7af]")
CYRILLIC = re.compile(r"[\u0400-\u04ff]")
ARABIC = re.compile(r"[\u0600-\u06ff]")
THAI = re.compile(r"[\u0e00-\u0e7f]")
ZERO_WIDTH = re.compile(r"[\u200b-\u200f\u202a-\u202e\ufeff]")


def normalize_story(text: str) -> str:
    """Trim artefacts without rewriting the author's text."""
    text = ZERO_WIDTH.sub("", text).replace("\r\n", "\n").replace("\r", "\n")
    text = re.sub(r"[ \t]+\n", "\n", text)
    text = re.sub(r"\n{3,}", "\n\n", text)
    return text.strip()


def detect_language(text: str) -> str:
    """Guess the language from the script in use.

    Scripts that are unambiguous (Kana, Hangul, Cyrillic, Arabic, Thai, Han)
    map directly. Latin script is reported as English because French, German,
    Spanish, etc. cannot be told apart reliably without a language model; the
    UI lets the user override this with an explicit choice.
    """
    if KANA.search(text):
        return "ja"
    if HANGUL.search(text):
        return "ko"
    if CYRILLIC.search(text):
        return "ru"
    if ARABIC.search(text):
        return "ar"
    if THAI.search(text):
        return "th"
    if CJK.search(text):
        return "zh"
    return "en"


def split_sentences(text: str) -> list[str]:
    sentences: list[str] = []
    buffer = ""
    for char in text:
        buffer += char
        if char in SENTENCE_END:
            if buffer.strip():
                sentences.append(buffer)
            buffer = ""
    if buffer.strip():
        sentences.append(buffer)
    return sentences


def chunk_text(text: str, language: str | None = None, max_chars: int | None = None) -> list[str]:
    text = normalize_story(text)
    if not text:
        return []
    language = language or detect_language(text)
    limit = max_chars or CHUNK_CHARS.get(language, 100)

    pieces: list[str] = []
    for sentence in split_sentences(text):
        if len(sentence) <= limit:
            pieces.append(sentence)
            continue
        for clause in CLAUSE_END.split(sentence):
            rest = clause
            while len(rest) > limit:
                pieces.append(rest[:limit])
                rest = rest[limit:]
            if rest:
                pieces.append(rest)

    chunks: list[str] = []
    current = ""
    for piece in pieces:
        if current and len(current) + len(piece) > limit:
            chunks.append(current.strip())
            current = piece
        else:
            current += piece
    if current.strip():
        chunks.append(current.strip())

    # A very short final chunk is where Chatterbox tends to loop, so glue it to
    # the previous one whenever the result stays near the safe length.
    merged: list[str] = []
    for chunk in chunks:
        if merged and len(chunk) < MIN_CHUNK_CHARS and len(merged[-1]) + len(chunk) <= limit * 1.3:
            merged[-1] += chunk
        else:
            merged.append(chunk)
    return [chunk for chunk in merged if chunk]


def story_title(text: str, limit: int = 26) -> str:
    """A short, human-readable label for the crystal."""
    first = normalize_story(text).split("\n", 1)[0].strip()
    first = re.sub(r"[。！？!?…：:，,\s]+$", "", first)
    if len(first) <= limit:
        return first or "Untitled story"
    return first[:limit].rstrip("，,、 ") + "…"
