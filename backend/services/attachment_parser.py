"""Safe local text extraction for uploaded chat attachments."""

from __future__ import annotations

from pathlib import Path
from typing import Any, Dict, Optional
from zipfile import ZipFile

from PIL import Image


class AttachmentParser:
    """Extract text and useful metadata without sending files externally."""

    def __init__(self):
        self._rapid_ocr = None

    def extract(self, file_path: Path, mime_type: Optional[str] = None) -> Dict[str, Any]:
        suffix = file_path.suffix.lower()
        if suffix == ".pdf":
            return self._extract_pdf(file_path)
        if suffix == ".docx":
            return self._extract_docx(file_path)
        if suffix in {".txt", ".md", ".csv"}:
            return self._extract_text_file(file_path)
        if suffix in {".jpg", ".jpeg", ".png", ".gif", ".webp"}:
            return self._extract_image(file_path, mime_type=mime_type)
        return {
            "content": "",
            "method": "unsupported",
            "warning": f"暂不支持提取 {suffix or '该'} 文件的正文内容",
            "metadata": {},
        }

    @staticmethod
    def _extract_pdf(file_path: Path) -> Dict[str, Any]:
        try:
            from pypdf import PdfReader
        except ImportError:
            import PyPDF2

            PdfReader = PyPDF2.PdfReader
        try:
            reader = PdfReader(str(file_path))
            if len(reader.pages) > 300:
                return {
                    "content": "",
                    "method": "pdf_text",
                    "warning": "PDF 页数超过 300 页，已拒绝解析",
                    "metadata": {"page_count": len(reader.pages)},
                }
            pages = []
            for page in reader.pages:
                pages.append(page.extract_text() or "")
            text = "\n".join(pages).strip()
            return {
                "content": text,
                "method": "pdf_text",
                "warning": None if text else "PDF 未包含可复制文本，可能是扫描件",
                "metadata": {"page_count": len(reader.pages)},
            }
        except Exception:
            return {
                "content": "",
                "method": "pdf_text",
                "warning": "PDF 解析失败，请检查文件是否损坏",
                "metadata": {},
            }

    @staticmethod
    def _extract_docx(file_path: Path) -> Dict[str, Any]:
        try:
            from docx import Document

            with ZipFile(file_path) as archive:
                members = archive.infolist()
                expanded_size = sum(item.file_size for item in members)
                if len(members) > 10_000 or expanded_size > 50 * 1024 * 1024:
                    return {
                        "content": "",
                        "method": "docx_text",
                        "warning": "DOCX 解压后内容过大，已拒绝解析",
                        "metadata": {},
                    }

            document = Document(str(file_path))
            paragraphs = [paragraph.text for paragraph in document.paragraphs]
            for table in document.tables:
                for row in table.rows:
                    paragraphs.append(" | ".join(cell.text for cell in row.cells))
            text = "\n".join(item for item in paragraphs if item).strip()
            return {
                "content": text,
                "method": "docx_text",
                "warning": None if text else "DOCX 中没有可提取的文字",
                "metadata": {
                    "paragraph_count": len(document.paragraphs),
                    "table_count": len(document.tables),
                },
            }
        except Exception:
            return {
                "content": "",
                "method": "docx_text",
                "warning": "DOCX 解析失败，请检查文件是否损坏",
                "metadata": {},
            }

    @staticmethod
    def _extract_text_file(file_path: Path) -> Dict[str, Any]:
        for encoding in ("utf-8-sig", "utf-8", "gb18030"):
            try:
                text = file_path.read_text(encoding=encoding).strip()
                return {
                    "content": text,
                    "method": f"text:{encoding}",
                    "warning": None,
                    "metadata": {"characters": len(text)},
                }
            except UnicodeDecodeError:
                continue
            except Exception:
                return {
                    "content": "",
                    "method": "text",
                    "warning": "文本读取失败，请检查文件编码",
                    "metadata": {},
                }
        return {
            "content": "",
            "method": "text",
            "warning": "无法识别文本文件编码",
            "metadata": {},
        }

    def _extract_image(
        self,
        file_path: Path,
        mime_type: Optional[str] = None,
    ) -> Dict[str, Any]:
        metadata: Dict[str, Any] = {}
        try:
            with Image.open(file_path) as image:
                if image.width * image.height > 40_000_000:
                    return {
                        "content": "",
                        "method": "image",
                        "warning": "图片像素尺寸过大，已拒绝解析",
                        "metadata": {
                            "width": image.width,
                            "height": image.height,
                        },
                    }
                rgb = image.convert("RGB")
                sample = rgb.resize((48, 48))
                pixels = list(sample.getdata())
                average = tuple(
                    round(sum(pixel[index] for pixel in pixels) / len(pixels))
                    for index in range(3)
                )
                brightness = round(sum(average) / 3)
                metadata = {
                    "width": image.width,
                    "height": image.height,
                    "format": image.format,
                    "mode": image.mode,
                    "average_rgb": average,
                    "brightness": brightness,
                    "color_mood": (
                        "偏暗"
                        if brightness < 80
                        else "偏亮"
                        if brightness > 180
                        else "中性"
                    ),
                }
        except Exception:
            return {
                "content": "",
                "method": "image",
                "warning": "图片读取失败，请检查文件是否损坏",
                "metadata": {},
            }

        text, method, warning = self._ocr_image(file_path)
        return {
            "content": text,
            "method": method,
            "warning": warning,
            "metadata": {**metadata, "mime_type": mime_type or ""},
        }

    def _ocr_image(self, file_path: Path):
        try:
            from rapidocr_onnxruntime import RapidOCR

            if self._rapid_ocr is None:
                self._rapid_ocr = RapidOCR()
            result, _ = self._rapid_ocr(str(file_path))
            lines = [str(item[1]).strip() for item in (result or []) if len(item) > 1]
            text = "\n".join(line for line in lines if line).strip()
            return (
                text,
                "rapidocr",
                None if text else "图片中没有识别到清晰文字",
            )
        except ImportError:
            pass
        except Exception:
            return "", "rapidocr", "OCR 识别失败，请稍后重试"

        try:
            import pytesseract

            text = pytesseract.image_to_string(
                Image.open(file_path),
                lang="chi_sim+eng",
            ).strip()
            return (
                text,
                "pytesseract",
                None if text else "图片中没有识别到清晰文字",
            )
        except Exception:
            return (
                "",
                "unavailable",
                "本地 OCR 引擎不可用；图片仍可作为附件发送，"
                "安装 rapidocr-onnxruntime 后即可提取图片文字",
            )


attachment_parser = AttachmentParser()
