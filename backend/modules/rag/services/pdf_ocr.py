"""PDF text extraction with local OCR fallback for scanned documents."""

from __future__ import annotations

import math
import re
import shutil
import subprocess
import tempfile
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any, Dict, List, Optional

from backend.logging_config import get_logger
from config import Config

logger = get_logger(__name__)


@dataclass
class PdfPageText:
    page_number: int
    text: str
    method: str
    confidence: Optional[float] = None


@dataclass
class PdfOcrResult:
    pages: List[PdfPageText]
    quality: Dict[str, Any]
    warnings: List[str] = field(default_factory=list)


class PdfOcrService:
    """Extract embedded PDF text and OCR only pages that need it."""

    def __init__(self) -> None:
        self._rapid_ocr = None

    def inspect(self, pdf_path: Path) -> PdfOcrResult:
        native_pages = self._extract_native_text(pdf_path)
        min_page_chars = max(
            10, int(getattr(Config, "RAG_OCR_MIN_PAGE_CHARS", 40))
        )
        poor_pages = [
            page.page_number
            for page in native_pages
            if self._meaningful_count(page.text) < min_page_chars
        ]
        warnings: List[str] = []
        ocr_pages: Dict[int, PdfPageText] = {}

        if (
            poor_pages
            and getattr(Config, "RAG_OCR_ENABLED", True)
        ):
            try:
                ocr_pages = self._ocr_pdf_pages(pdf_path, poor_pages)
            except Exception as exc:
                warnings.append(f"PDF OCR 执行失败: {exc}")
                logger.warning("PDF OCR 执行失败: %s", exc)
        elif poor_pages:
            warnings.append("检测到低文本页面，但 PDF OCR 已关闭")

        merged: List[PdfPageText] = []
        for native in native_pages:
            ocr = ocr_pages.get(native.page_number)
            if ocr and self._meaningful_count(ocr.text) > self._meaningful_count(
                native.text
            ):
                merged.append(ocr)
            else:
                merged.append(native)

        quality = self._quality(merged)
        if quality["status"] != "passed":
            warnings.append(
                "OCR 后有效正文不足，无法进入分片核对和发布流程"
            )
        return PdfOcrResult(pages=merged, quality=quality, warnings=warnings)

    @staticmethod
    def _extract_native_text(pdf_path: Path) -> List[PdfPageText]:
        try:
            from pypdf import PdfReader
        except ImportError:
            import PyPDF2

            PdfReader = PyPDF2.PdfReader

        reader = PdfReader(str(pdf_path))
        pages = []
        for index, page in enumerate(reader.pages, 1):
            try:
                text = page.extract_text() or ""
            except Exception:
                text = ""
            pages.append(
                PdfPageText(
                    page_number=index,
                    text=PdfOcrService._clean_text(text),
                    method="pdf_text",
                )
            )
        return pages

    def _ocr_pdf_pages(
        self,
        pdf_path: Path,
        page_numbers: List[int],
    ) -> Dict[int, PdfPageText]:
        executable = shutil.which("pdftoppm")
        if not executable:
            raise RuntimeError("未找到 pdftoppm，无法将 PDF 页面转换为图片")
        engine = self._get_ocr_engine()
        dpi = max(120, min(300, int(getattr(Config, "RAG_OCR_DPI", 180))))
        with tempfile.TemporaryDirectory(prefix="xinyu-pdf-ocr-") as temp_dir:
            prefix = Path(temp_dir) / "page"
            first_page = min(page_numbers)
            last_page = max(page_numbers)
            command = [
                executable,
                "-jpeg",
                "-r",
                str(dpi),
                "-f",
                str(first_page),
                "-l",
                str(last_page),
                str(pdf_path),
                str(prefix),
            ]
            subprocess.run(
                command,
                check=True,
                capture_output=True,
                timeout=240,
            )
            rendered: Dict[int, Path] = {}
            for image_path in Path(temp_dir).glob("page-*.jpg"):
                match = re.search(r"-(\d+)\.jpg$", image_path.name)
                if match:
                    rendered[int(match.group(1))] = image_path

            results: Dict[int, PdfPageText] = {}
            for page_number in page_numbers:
                image_path = rendered.get(page_number)
                if not image_path:
                    continue
                lines, confidence = self._ocr_image(engine, image_path)
                text = self._clean_text("\n".join(lines))
                text = self._remove_page_number_noise(text, page_number)
                results[page_number] = PdfPageText(
                    page_number=page_number,
                    text=text,
                    method="rapidocr",
                    confidence=confidence,
                )
            return results

    def _get_ocr_engine(self):
        if self._rapid_ocr is not None:
            return self._rapid_ocr
        try:
            from rapidocr_onnxruntime import RapidOCR
        except ImportError as exc:
            raise RuntimeError(
                "未安装 rapidocr-onnxruntime，请安装本地 OCR 依赖"
            ) from exc
        self._rapid_ocr = RapidOCR()
        return self._rapid_ocr

    @staticmethod
    def _ocr_image(engine: Any, image_path: Path):
        result, _ = engine(str(image_path))
        entries = []
        for item in result or []:
            if len(item) < 3:
                continue
            box, text, score = item[0], str(item[1]).strip(), item[2]
            if not text:
                continue
            try:
                top = min(float(point[1]) for point in box)
                left = min(float(point[0]) for point in box)
            except (TypeError, ValueError, IndexError):
                top, left = 0.0, 0.0
            entries.append((top, left, text, float(score or 0.0)))
        entries.sort(key=lambda item: (round(item[0] / 8), item[1]))
        lines = [item[2] for item in entries]
        confidence = (
            round(sum(item[3] for item in entries) / len(entries), 4)
            if entries
            else 0.0
        )
        return lines, confidence

    @classmethod
    def _quality(cls, pages: List[PdfPageText]) -> Dict[str, Any]:
        page_count = len(pages)
        meaningful_chars = sum(cls._meaningful_count(page.text) for page in pages)
        pages_with_text = sum(
            1 for page in pages if cls._meaningful_count(page.text) >= 10
        )
        ocr_pages = sum(1 for page in pages if page.method == "rapidocr")
        min_total = max(1, int(getattr(Config, "RAG_OCR_MIN_TOTAL_CHARS", 120)))
        min_pages = max(1, math.ceil(page_count * 0.25))
        passed = meaningful_chars >= min_total and pages_with_text >= min_pages
        return {
            "status": "passed" if passed else "failed",
            "page_count": page_count,
            "pages_with_text": pages_with_text,
            "ocr_page_count": ocr_pages,
            "meaningful_chars": meaningful_chars,
            "average_chars_per_page": (
                round(meaningful_chars / page_count, 1) if page_count else 0
            ),
            "minimum_total_chars": min_total,
            "minimum_text_pages": min_pages,
        }

    @staticmethod
    def _remove_page_number_noise(text: str, page_number: int) -> str:
        lines = []
        for line in text.splitlines():
            stripped = line.strip()
            if stripped == str(page_number):
                continue
            lines.append(line)
        return "\n".join(lines).strip()

    @staticmethod
    def _clean_text(text: str) -> str:
        text = re.sub(r"\x00", "", text or "")
        text = re.sub(r"[ \t]+\n", "\n", text)
        text = re.sub(r"\n{4,}", "\n\n\n", text)
        return text.strip()

    @staticmethod
    def _meaningful_count(text: str) -> int:
        return len(re.findall(r"[\u4e00-\u9fffA-Za-z0-9]", text or ""))

