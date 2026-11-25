"""SSRF-safe URL validation for server-side fetching."""

from __future__ import annotations

import ipaddress
import socket
from urllib.parse import urlparse


ALLOWED_PORTS = {None, 80, 443}


class UnsafeURLError(ValueError):
    pass


def validate_public_url(url: str) -> str:
    parsed = urlparse(url)
    if parsed.scheme not in {"http", "https"}:
        raise UnsafeURLError("仅支持 http 或 https URL")
    if not parsed.hostname or parsed.username or parsed.password:
        raise UnsafeURLError("URL 主机无效")
    if parsed.port not in ALLOWED_PORTS:
        raise UnsafeURLError("URL 端口不受支持")

    hostname = parsed.hostname.rstrip(".").lower()
    if hostname in {"localhost", "localhost.localdomain"} or hostname.endswith(".local"):
        raise UnsafeURLError("不允许访问本地地址")

    try:
        addresses = {
            item[4][0]
            for item in socket.getaddrinfo(
                hostname,
                parsed.port or (443 if parsed.scheme == "https" else 80),
                type=socket.SOCK_STREAM,
            )
        }
    except socket.gaierror as exc:
        raise UnsafeURLError("URL 主机无法解析") from exc

    if not addresses:
        raise UnsafeURLError("URL 主机无法解析")
    for address in addresses:
        ip = ipaddress.ip_address(address)
        if (
            ip.is_private
            or ip.is_loopback
            or ip.is_link_local
            or ip.is_reserved
            or ip.is_multicast
            or ip.is_unspecified
        ):
            raise UnsafeURLError("不允许访问内网、回环或保留地址")
    return url
