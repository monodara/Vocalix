"""Read story text out of the documents people actually have.

Supports .txt / .md / .docx / .pdf. Old binary .doc files are rejected with a
clear instruction instead of being half-parsed.
"""

from __future__ import annotations

import io
import re
from pathlib import Path

from .chunker import normalize_story

SUPPORTED_SUFFIXES = {".txt", ".md", ".markdown", ".docx", ".pdf"}
SUFFIX_LABELS = {
    ".txt": "TXT",
    ".md": "Markdown",
    ".markdown": "Markdown",
    ".docx": "Word",
    ".pdf": "PDF",
}


class DocumentError(RuntimeError):
    """Readable failure for an unsupported or unreadable document."""


def extract_text(filename: str, data: bytes) -> dict:
    suffix = Path(filename).suffix.lower()
    if suffix not in SUPPORTED_SUFFIXES:
        if suffix == ".doc":
            raise DocumentError("旧版 .doc 无法直接读取，请在 Word 中另存为 .docx。")
        raise DocumentError("只支持 TXT、Markdown、Word（.docx）和 PDF。")

    if suffix in {".txt", ".md", ".markdown"}:
        text = _decode(data)
    elif suffix == ".docx":
        text = _read_docx(data)
    else:
        text = _reflow(_read_pdf(data))

    text = normalize_story(text)
    if not text:
        raise DocumentError("这个文件里没有找到可用的文字。")
    return {"text": text, "chars": len(text), "format": SUFFIX_LABELS[suffix]}


def _decode(data: bytes) -> str:
    for encoding in ("utf-8-sig", "utf-16", "gb18030"):
        try:
            return data.decode(encoding)
        except (UnicodeDecodeError, UnicodeError):
            continue
    return data.decode("utf-8", errors="replace")


def _read_docx(data: bytes) -> str:
    try:
        from docx import Document
    except ImportError as exc:  # pragma: no cover - dependency is pinned
        raise DocumentError("缺少 python-docx，无法读取 Word 文件。") from exc

    try:
        document = Document(io.BytesIO(data))
    except Exception as exc:  # noqa: BLE001 - corrupt archives raise many types
        raise DocumentError("这个 Word 文件无法解析，可能已损坏。") from exc

    blocks = [paragraph.text for paragraph in document.paragraphs]
    for table in document.tables:
        for row in table.rows:
            cells = [cell.text.strip() for cell in row.cells if cell.text.strip()]
            if cells:
                blocks.append(" ".join(cells))
    return "\n".join(block for block in blocks if block.strip())


def _read_pdf(data: bytes) -> str:
    try:
        from pypdf import PdfReader
    except ImportError as exc:  # pragma: no cover - dependency is pinned
        raise DocumentError("缺少 pypdf，无法读取 PDF。") from exc

    try:
        reader = PdfReader(io.BytesIO(data))
        pages = [page.extract_text() or "" for page in reader.pages]
    except Exception as exc:  # noqa: BLE001
        raise DocumentError("这个 PDF 无法解析，如果是扫描件请先用 OCR 转成文字。") from exc

    if not any(page.strip() for page in pages):
        raise DocumentError("这个 PDF 里没有文字层，扫描件需要先做 OCR。")
    return "\n\n".join(pages)


def _reflow(text: str) -> str:
    """Undo visual line breaks that PDF/plain text put inside a sentence."""
    paragraphs = re.split(r"\n\s*\n", text)
    reflowed: list[str] = []
    for paragraph in paragraphs:
        lines = [line.strip() for line in paragraph.split("\n") if line.strip()]
        if not lines:
            continue
        joined = lines[0]
        for line in lines[1:]:
            if joined.endswith("-") and re.match(r"[a-z]", line):
                joined = joined[:-1] + line
            elif re.search(r"[A-Za-z0-9]$", joined) and re.match(r"[A-Za-z0-9]", line):
                joined += " " + line
            else:
                joined += line
        reflowed.append(joined)
    return "\n\n".join(reflowed)
