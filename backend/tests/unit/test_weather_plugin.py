"""Tests for the QWeather weather integration."""

from backend.modules.llm.core.llm_with_plugins import EmotionalChatEngineWithPlugins
from backend.plugins.weather_plugin import WeatherPlugin


class FakeResponse:
    def __init__(self, payload, status_code=200):
        self._payload = payload
        self.status_code = status_code
        self.text = ""

    def json(self):
        return self._payload


def test_current_location_weather_is_not_treated_as_city_name():
    detect = EmotionalChatEngineWithPlugins._detect_weather_intent

    assert detect("今天天气如何") == "当前城市"
    assert detect("我这里今天的天气如何") == "当前城市"


def test_qweather_v1_uses_city_lookup_and_current_weather(monkeypatch):
    monkeypatch.setenv("WEATHER_PROVIDER", "hefeng")
    monkeypatch.setenv("HEFENG_WEATHER_API_KEY", "test-key")
    monkeypatch.setenv("HEFENG_API_HOST", "abc123.qweatherapi.com")
    monkeypatch.setenv("HEFENG_API_VERSION", "v1")
    monkeypatch.setenv("WEATHER_DEFAULT_LOCATION", "")
    monkeypatch.delenv("OPENWEATHER_API_KEY", raising=False)

    calls = []

    def fake_get(url, params=None, headers=None, timeout=None):
        calls.append({"url": url, "params": params, "headers": headers})
        if url.endswith("/geo/v2/city/lookup"):
            return FakeResponse(
                {
                    "code": "200",
                    "location": [
                        {
                            "id": "101020100",
                            "name": "上海",
                            "adm1": "上海市",
                            "country": "中国",
                            "lat": "31.23",
                            "lon": "121.47",
                        }
                    ],
                }
            )
        return FakeResponse(
            {
                "validTime": "2026-11-19T10:00+08:00",
                "condition": {"text": "多云", "code": "101"},
                "temperature": {"value": 19.6, "unit": "°C"},
                "feelsLike": {"value": 18.9, "unit": "°C"},
                "humidity": 0.69,
                "wind": {"speed": {"value": 3.2, "unit": "m/s"}},
                "pressure": {"value": 1012.4, "unit": "hPa"},
                "precipitation": {"amount": {"value": 0, "unit": "mm"}},
                "visibility": {"value": 20000, "unit": "m"},
            }
        )

    monkeypatch.setattr("backend.plugins.weather_plugin.requests.get", fake_get)

    result = WeatherPlugin().execute(location="上海")

    assert result["location"] == "上海市"
    assert result["location_id"] == "101020100"
    assert result["temperature"] == 19.6
    assert result["description"] == "多云"
    assert result["humidity"] == 69
    assert result["wind_speed"] == 3.2
    assert result["source"] == "和风天气"
    assert calls[0]["url"].startswith("https://abc123.qweatherapi.com/geo/v2/city/lookup")
    assert calls[1]["url"].startswith(
        "https://abc123.qweatherapi.com/weather/v1/current/31.23/121.47"
    )
    assert calls[0]["headers"]["X-QW-Api-Key"] == "test-key"


def test_qweather_missing_city_returns_friendly_error(monkeypatch):
    monkeypatch.setenv("WEATHER_PROVIDER", "hefeng")
    monkeypatch.setenv("HEFENG_WEATHER_API_KEY", "test-key")
    monkeypatch.setenv("HEFENG_API_HOST", "abc123.qweatherapi.com")
    monkeypatch.setenv("HEFENG_API_VERSION", "v1")
    monkeypatch.setenv("WEATHER_DEFAULT_LOCATION", "")
    monkeypatch.delenv("GAODE_API_KEY", raising=False)
    monkeypatch.delenv("AMAP_API_KEY", raising=False)

    result = WeatherPlugin().execute()

    assert result == {"error": "请告诉我想查询的城市名称"}


def test_qweather_uses_amap_ip_fallback_without_city_or_coordinates(monkeypatch):
    monkeypatch.setenv("WEATHER_PROVIDER", "hefeng")
    monkeypatch.setenv("HEFENG_WEATHER_API_KEY", "test-key")
    monkeypatch.setenv("HEFENG_API_HOST", "abc123.qweatherapi.com")
    monkeypatch.setenv("HEFENG_API_VERSION", "v1")
    monkeypatch.setenv("GAODE_API_KEY", "amap-test")
    monkeypatch.setenv("WEATHER_DEFAULT_LOCATION", "")

    calls = []

    def fake_amap_location(api_key=None):
        calls.append(("amap", api_key))
        return {
            "province": "上海市",
            "city": "上海市",
            "adcode": "310000",
            "coordinates": "",
            "formatted_address": "上海市",
            "source": "高德IP定位",
        }

    def fake_get(url, params=None, headers=None, timeout=None):
        calls.append((url, dict(params or {})))
        if url.endswith("/geo/v2/city/lookup"):
            assert params["location"] == "上海市"
            return FakeResponse(
                {
                    "code": "200",
                    "location": [
                        {
                            "id": "101020100",
                            "name": "上海",
                            "adm1": "上海市",
                            "country": "中国",
                            "lat": "31.23",
                            "lon": "121.47",
                        }
                    ],
                }
            )
        return FakeResponse(
            {
                "validTime": "2026-11-20T10:00+08:00",
                "condition": {"text": "晴", "code": "100"},
                "temperature": {"value": 18.0, "unit": "°C"},
                "feelsLike": {"value": 17.0, "unit": "°C"},
                "humidity": 0.50,
                "wind": {"speed": {"value": 2.0, "unit": "m/s"}},
                "pressure": {"value": 1015, "unit": "hPa"},
                "precipitation": {"amount": {"value": 0, "unit": "mm"}},
                "visibility": {"value": 20000, "unit": "m"},
            }
        )

    monkeypatch.setattr(
        "backend.plugins.weather_plugin.get_amap_ip_location",
        fake_amap_location,
    )
    monkeypatch.setattr("backend.plugins.weather_plugin.requests.get", fake_get)

    result = WeatherPlugin().execute()

    assert calls[0] == ("amap", None)
    assert result["location"] == "上海市"
    assert result["source"] == "和风天气"


def test_qweather_uses_coordinates_without_exposing_them(monkeypatch):
    monkeypatch.setenv("WEATHER_PROVIDER", "hefeng")
    monkeypatch.setenv("HEFENG_WEATHER_API_KEY", "test-key")
    monkeypatch.setenv("HEFENG_API_HOST", "abc123.qweatherapi.com")
    monkeypatch.setenv("HEFENG_API_VERSION", "v1")
    calls = []

    def fake_get(url, params=None, headers=None, timeout=None):
        calls.append({"url": url, "params": params})
        if url.endswith("/geo/v2/city/lookup"):
            return FakeResponse(
                {
                    "code": "200",
                    "location": [
                        {
                            "id": "101020100",
                            "name": "上海",
                            "adm1": "上海市",
                            "country": "中国",
                            "lat": "31.2304",
                            "lon": "121.4737",
                        }
                    ],
                }
            )
        return FakeResponse(
            {
                "validTime": "2026-11-20T10:00+08:00",
                "condition": {"text": "晴", "code": "100"},
                "temperature": {"value": 8.1, "unit": "°C"},
                "feelsLike": {"value": 5.6, "unit": "°C"},
                "humidity": 0.51,
                "wind": {"speed": {"value": 2.8, "unit": "m/s"}},
                "pressure": {"value": 1024, "unit": "hPa"},
                "precipitation": {"amount": {"value": 0, "unit": "mm"}},
                "visibility": {"value": 20000, "unit": "m"},
            }
        )

    monkeypatch.setattr("backend.plugins.weather_plugin.requests.get", fake_get)

    result = WeatherPlugin().execute(latitude=31.2304, longitude=121.4737)

    assert result["location"] == "上海市"
    assert result["temperature"] == 8.1
    assert calls[0]["params"]["location"] == "121.47370,31.23040"
    assert calls[1]["url"].endswith("/weather/v1/current/31.2304/121.4737")


def test_qweather_formats_district_as_city():
    assert (
        WeatherPlugin._format_location_name(
            {
                "name": "武侯",
                "city": "成都市",
                "admin_area": "四川省",
            }
        )
        == "成都市"
    )


def test_qweather_auth_error_is_sanitized(monkeypatch):
    monkeypatch.setenv("WEATHER_PROVIDER", "hefeng")
    monkeypatch.setenv("HEFENG_WEATHER_API_KEY", "bad-key")
    monkeypatch.setenv("HEFENG_API_HOST", "abc123.qweatherapi.com")
    monkeypatch.setenv("HEFENG_API_VERSION", "v1")

    monkeypatch.setattr(
        "backend.plugins.weather_plugin.requests.get",
        lambda *args, **kwargs: FakeResponse({}, status_code=401),
    )

    result = WeatherPlugin().execute(location="上海")

    assert result == {"error": "和风天气认证失败，请检查 API Key 和 API Host"}
    assert "bad-key" not in str(result)


def test_plugin_history_redacts_coordinates():
    from backend.plugins.plugin_manager import _sanitize_call_params

    sanitized = _sanitize_call_params(
        {"location": "上海", "latitude": 31.2, "longitude": 121.4}
    )

    assert sanitized == {
        "location": "上海",
        "latitude": "<redacted>",
        "longitude": "<redacted>",
    }


def test_plugin_history_redacts_search_and_address():
    from backend.plugins.plugin_manager import _sanitize_call_params

    sanitized = _sanitize_call_params(
        {"query": "私人搜索词", "address": "详细地址", "count": 3}
    )

    assert sanitized == {
        "query": "<redacted>",
        "address": "<redacted>",
        "count": 3,
    }
