"""SSRF validation tests."""

import pytest

from backend.utils.url_safety import UnsafeURLError, validate_public_url


@pytest.mark.parametrize(
    "url",
    [
        "ftp://example.com/file",
        "http://127.0.0.1/admin",
        "http://localhost:8000/health",
        "http://[::1]/",
        "http://169.254.169.254/latest/meta-data",
        "https://example.com:8443/private",
        "http://user:password@example.com/",
    ],
)
def test_unsafe_urls_are_rejected(url):
    with pytest.raises(UnsafeURLError):
        validate_public_url(url)
