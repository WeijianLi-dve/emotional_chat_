"""Privacy helpers for redacting identifiers from diagnostics and exports."""

import re


REDACTION_PATTERNS = (
    (
        re.compile(
            r"(?<!\d)(?:\d{6}(?:19|20)\d{2}(?:0[1-9]|1[0-2])"
            r"(?:0[1-9]|[12]\d|3[01])\d{3}[\dXx])(?!\d)"
        ),
        "[REDACTED_ID]",
    ),
    (
        re.compile(r"(?<!\d)(?:\+?86[- ]?)?1[3-9]\d{9}(?!\d)"),
        "[REDACTED_PHONE]",
    ),
    (
        re.compile(r"(?<![\w.-])[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}(?![\w.-])"),
        "[REDACTED_EMAIL]",
    ),
    (
        re.compile(r"(?<!\d)(?:\d[ -]?){16,19}(?!\d)"),
        "[REDACTED_CARD]",
    ),
)


def redact_sensitive_text(value: str) -> str:
    """Mask common personal identifiers in text."""
    text = str(value or "")
    for pattern, replacement in REDACTION_PATTERNS:
        text = pattern.sub(replacement, text)
    return text
