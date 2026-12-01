"""Tests for the formal news API, caching, and safe normalization."""

import asyncio
import logging

import pytest
import requests
from fastapi import HTTPException
from starlette.requests import Request

from backend.routers import news as news_router_module
from backend.plugins.news_plugin import NewsPlugin
from backend.services.news_service import NewsService, NewsUnavailableError


class FakeNewsPlugin:
    def __init__(self, result):
        self.result = result
        self.calls = []

    def execute(self, **kwargs):
        self.calls.append(kwargs)
        return self.result


def _request() -> Request:
    request = Request(
        {
            "type": "http",
            "method": "GET",
            "path": "/news",
            "headers": [],
            "query_string": b"",
        }
    )
    request.state.current_user = {
        "user_id": "alice",
        "username": "alice",
        "role": "user",
    }
    return request


def test_news_service_normalizes_articles_and_caches():
    plugin = FakeNewsPlugin(
        {
            "category": "technology",
            "source": "Test Feed",
            "articles": [
                {
                    "title": "<b>AI 新进展</b>",
                    "description": "&lt;p&gt;研究团队发布了新模型。&lt;/p&gt;",
                    "url": "https://example.com/news/1",
                    "published_at": "2026-12-01T08:00:00Z",
                    "source": "Example",
                },
                {
                    "title": "AI 新进展",
                    "description": "重复标题",
                    "url": "https://example.com/duplicate",
                },
                {
                    "title": "危险链接",
                    "description": "不应返回凭据地址",
                    "url": "https://user:pass@example.com/private",
                },
            ],
        }
    )
    service = NewsService(plugin=plugin, cache_ttl_seconds=300)

    first = service.get_latest("technology", 5)
    second = service.get_latest("technology", 5)

    assert first["category_label"] == "科技"
    assert first["articles"][0]["title"] == "AI 新进展"
    assert first["articles"][0]["description"] == "研究团队发布了新模型。"
    assert first["articles"][1]["url"] == ""
    assert first["cached"] is False
    assert second["cached"] is True
    assert len(plugin.calls) == 1


def test_news_service_returns_stale_cache_when_refresh_fails():
    plugin = FakeNewsPlugin(
        {
            "articles": [
                {
                    "title": "缓存新闻",
                    "description": "仍然可见",
                    "url": "https://example.com/cached",
                }
            ],
            "source": "Cache Feed",
        }
    )
    service = NewsService(plugin=plugin, cache_ttl_seconds=300)
    service.get_latest("general", 3)
    plugin.result = {"error": "upstream unavailable"}

    result = service.get_latest("general", 3, refresh=True)

    assert result["cached"] is True
    assert result["stale"] is True
    assert "最近一次缓存" in result["warning"]
    assert result["articles"][0]["title"] == "缓存新闻"


def test_news_service_rejects_unknown_category():
    service = NewsService(plugin=FakeNewsPlugin({"articles": []}))

    with pytest.raises(ValueError, match="不支持的新闻分类"):
        service.get_latest("finance", 3)


def test_rss_entertainment_filter_uses_title_context():
    plugin = NewsPlugin()

    assert plugin._matches_category(
        "《星球大战：星际战机》首个预告片发布",
        "entertainment",
    )
    assert not plugin._matches_category(
        "苹果 iPhone 18e 机模首曝：有望改用灵动岛，终结刘海屏历史",
        "entertainment",
    )
    assert not plugin._matches_category(
        "2027 款凯翼昆仑 SUV 开启预售",
        "entertainment",
    )
    assert not plugin._matches_category(
        "Ulefone 推出 Atom 3 迷你主机，锐龙 3 7330U 处理器",
        "entertainment",
    )


def test_news_service_raises_safe_error_without_cache():
    service = NewsService(
        plugin=FakeNewsPlugin({"error": "https://internal.example/secret"}),
    )

    with pytest.raises(NewsUnavailableError, match="新闻服务暂不可用"):
        service.get_latest("general", 3)


def test_juhe_news_adapter_maps_categories_and_response(monkeypatch):
    plugin = NewsPlugin(api_key="juhe-test-key")
    plugin.news_provider = "juhe"
    plugin.news_api_url = "https://v.juhe.cn/toutiao/index"
    captured = {}

    class FakeResponse:
        status_code = 200

        @staticmethod
        def json():
            return {
                "error_code": 0,
                "result": {
                    "data": [
                        {
                            "title": "娱乐测试新闻",
                            "date": "2026-12-01 15:00",
                            "category": "娱乐",
                            "author_name": "测试娱乐源",
                            "url": "https://example.com/ent/1",
                        }
                    ]
                },
            }

    def fake_get(url, params, timeout):
        captured.update(url=url, params=params, timeout=timeout)
        return FakeResponse()

    monkeypatch.setattr(requests, "get", fake_get)
    result = plugin._query_juhe_api("entertainment", 5)

    assert captured["url"] == "https://v.juhe.cn/toutiao/index"
    assert captured["params"]["type"] == "yule"
    assert captured["params"]["page_size"] == 5
    assert result["source"] == "聚合数据·新闻头条"
    assert result["articles"][0] == {
        "title": "娱乐测试新闻",
        "description": "",
        "url": "https://example.com/ent/1",
        "published_at": "2026-12-01 15:00",
        "source": "测试娱乐源",
    }


def test_news_route_rejects_when_feature_flag_is_disabled(monkeypatch):
    monkeypatch.setattr(
        news_router_module,
        "enforce_user_rate_limit",
        lambda *_args, **_kwargs: "alice",
    )
    monkeypatch.setattr(
        news_router_module.admin_operations_service,
        "is_flag_enabled",
        lambda *_args, **_kwargs: False,
    )

    with pytest.raises(HTTPException) as exc_info:
        asyncio.run(
            news_router_module.list_news(
                request=_request(),
                category="general",
                limit=6,
                refresh=False,
            )
        )

    assert exc_info.value.status_code == 503
    assert exc_info.value.detail == "新闻功能暂时关闭"


@pytest.mark.parametrize(
    ("method_name", "secret_name"),
    [
        ("_query_news_api", "api_key"),
        ("_query_gnews_api", "gnews_api_key"),
    ],
)
def test_news_provider_errors_do_not_log_secrets(
    monkeypatch,
    caplog,
    method_name,
    secret_name,
):
    secret = "do-not-log-this-news-key"
    plugin = NewsPlugin()
    setattr(plugin, secret_name, secret)

    def failing_get(*args, **kwargs):
        raise requests.exceptions.ConnectTimeout(
            f"request failed for {secret}"
        )

    monkeypatch.setattr(requests, "get", failing_get)
    with caplog.at_level(logging.ERROR):
        result = getattr(plugin, method_name)("general", 3)

    assert secret not in str(result)
    assert secret not in caplog.text
