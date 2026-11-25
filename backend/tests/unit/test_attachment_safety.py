"""Attachment ingest must fail closed on count and file signatures."""

from io import BytesIO

import pytest
from fastapi import HTTPException, UploadFile

from backend.routers.chat import (
    MAX_ATTACHMENT_FILES,
    _prepare_attachment_contents,
)


@pytest.mark.asyncio
async def test_attachment_batch_count_is_bounded():
    with pytest.raises(HTTPException) as exc_info:
        await _prepare_attachment_contents(
            [None] * (MAX_ATTACHMENT_FILES + 1),
            user_id="alice",
            session_id=None,
        )

    assert exc_info.value.status_code == 413


@pytest.mark.asyncio
async def test_pdf_extension_requires_pdf_signature():
    upload = UploadFile(
        filename="fake.pdf",
        file=BytesIO(b"not a pdf"),
        headers={"content-type": "application/pdf"},
    )

    with pytest.raises(HTTPException) as exc_info:
        await _prepare_attachment_contents(
            [upload],
            user_id="alice",
            session_id=None,
        )

    assert exc_info.value.status_code == 400
    assert "PDF" in exc_info.value.detail
