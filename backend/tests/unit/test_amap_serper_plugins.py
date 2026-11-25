"""Tests for AMap and Serper tool adapters."""

from backend.plugins.amap_plugin import AmapLocationPlugin, get_amap_ip_location
from backend.plugins.serper_plugin import SerperSearchPlugin


class FakeResponse:
    def __init__(self, payload, status_code=200):
        self.payload = payload
        self.status_code = status_code

    def json(self):
        return self.payload

    def raise_for_status(self):
        if self.status_code >= 400:
            raise RuntimeError("http error")


def test_amap_reverse_geocode(monkeypatch):
    calls = []

    def fake_get(url, params=None, timeout=None):
        calls.append({"url": url, "params": params})
        return FakeResponse(
            {
                "status": "1",
                "info": "OK",
                "regeocode": {
                    "formatted_address": "上海市黄浦区某路",
                    "addressComponent": {
                        "province": "上海市",
                        "city": "上海市",
                        "district": "黄浦区",
                        "adcode": "310101",
                    },
                },
            }
        )

    monkeypatch.setattr("backend.plugins.amap_plugin.requests.get", fake_get)
    plugin = AmapLocationPlugin(api_key="amap-test")

    result = plugin.execute(latitude=31.23, longitude=121.47)

    assert result["city"] == "上海市"
    assert result["district"] == "黄浦区"
    assert calls[0]["params"]["location"] == "121.470000,31.230000"
    assert calls[0]["params"]["key"] == "amap-test"


def test_amap_ip_location(monkeypatch):
    def fake_get(url, params=None, timeout=None):
        assert url.endswith("/v3/ip")
        return FakeResponse(
            {
                "status": "1",
                "province": "四川省",
                "city": "成都市",
                "adcode": "510100",
            }
        )

    monkeypatch.setattr("backend.plugins.amap_plugin.requests.get", fake_get)

    result = get_amap_ip_location("amap-test")

    assert result["city"] == "成都市"
    assert result["source"] == "高德IP定位"


def test_serper_search_returns_bounded_results(monkeypatch):
    def fake_post(url, headers=None, json=None, timeout=None):
        assert url == "https://google.serper.dev/search"
        assert headers["X-API-KEY"] == "serper-test"
        assert json["q"] == "成都天气"
        return FakeResponse(
            {
                "organic": [
                    {
                        "title": f"结果 {index}",
                        "link": f"https://example.com/{index}",
                        "snippet": "公开摘要",
                    }
                    for index in range(6)
                ]
            }
        )

    monkeypatch.setattr("backend.plugins.serper_plugin.requests.post", fake_post)
    plugin = SerperSearchPlugin(api_key="serper-test")

    result = plugin.execute(query="成都天气", count=3)

    assert len(result["results"]) == 3
    assert result["results"][0]["title"] == "结果 0"
    assert result["source"] == "Google Serper"
