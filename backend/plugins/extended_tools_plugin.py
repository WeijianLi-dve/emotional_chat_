"""Extended QWeather and AMap tools for forecasts, air, warnings, and travel."""

from __future__ import annotations

import os
from typing import Any, Dict

from .amap_plugin import _amap_request
from .base_plugin import BasePlugin
from .weather_plugin import WeatherPlugin


class WeatherDetailsPlugin(WeatherPlugin):
    def __init__(self):
        super().__init__()
        self.name = "get_weather_details"
        self.description = "查询天气预报、逐小时天气、空气质量和灾害预警"

    @property
    def function_schema(self) -> Dict[str, Any]:
        return {
            "name": self.name,
            "description": self.description,
            "parameters": {
                "type": "object",
                "properties": {
                    "action": {
                        "type": "string",
                        "enum": ["forecast", "hourly", "air", "warning"],
                    },
                    "location": {"type": "string"},
                    "latitude": {"type": "number"},
                    "longitude": {"type": "number"},
                    "days": {"type": "integer", "minimum": 1, "maximum": 7},
                },
                "required": [],
            },
        }

    def execute(self, **kwargs) -> Dict[str, Any]:
        if not self.use_hefeng:
            return {"error": "扩展天气能力需要配置和风天气"}
        action = str(kwargs.get("action") or "forecast").lower()
        location = str(kwargs.get("location") or "").strip()
        latitude = kwargs.get("latitude")
        longitude = kwargs.get("longitude")
        if latitude is not None and longitude is not None:
            target = f"{float(longitude):.5f},{float(latitude):.5f}"
        elif location:
            target = location
        else:
            return {"error": "请提供城市或经纬度"}
        try:
            location_info = self._lookup_city(
                target,
                using_coordinates=latitude is not None and longitude is not None,
            )
            location_id = location_info.get("id")
            if action == "forecast":
                days = max(1, min(int(kwargs.get("days", 3)), 7))
                endpoint = "3d" if days <= 3 else "7d"
                data = self._request_json(
                    f"{self.api_host}/v7/weather/{endpoint}",
                    {"location": location_id, "lang": "zh"},
                )
                return {
                    "action": action,
                    "location": self._format_location_name(location_info),
                    "forecast": data.get("daily") or [],
                    "source": "和风天气",
                }
            if action == "hourly":
                data = self._request_json(
                    f"{self.api_host}/v7/weather/24h",
                    {"location": location_id, "lang": "zh"},
                )
                return {
                    "action": action,
                    "location": self._format_location_name(location_info),
                    "hourly": data.get("hourly") or [],
                    "source": "和风天气",
                }
            if action == "air":
                data = self._request_json(
                    f"{self.api_host}/v7/air/now",
                    {"location": location_id, "lang": "zh"},
                )
                return {
                    "action": action,
                    "location": self._format_location_name(location_info),
                    "air": data.get("now") or {},
                    "source": "和风天气",
                }
            if action == "warning":
                data = self._request_json(
                    f"{self.api_host}/v7/warning/now",
                    {"location": location_id, "lang": "zh"},
                )
                return {
                    "action": action,
                    "location": self._format_location_name(location_info),
                    "warnings": data.get("warning") or [],
                    "source": "和风天气",
                }
            return {"error": "不支持的天气查询类型"}
        except Exception as exc:
            return {"error": str(exc)}


class AmapTravelPlugin(BasePlugin):
    def __init__(self):
        self.api_key = os.getenv("GAODE_API_KEY") or os.getenv("AMAP_API_KEY")
        super().__init__(
            name="amap_travel",
            description="高德 POI、附近地点、驾车路线和距离计算",
            api_key=self.api_key,
        )

    @property
    def function_schema(self) -> Dict[str, Any]:
        return {
            "name": self.name,
            "description": self.description,
            "parameters": {
                "type": "object",
                "properties": {
                    "action": {
                        "type": "string",
                        "enum": ["poi", "nearby", "route", "distance"],
                    },
                    "query": {"type": "string"},
                    "city": {"type": "string"},
                    "latitude": {"type": "number"},
                    "longitude": {"type": "number"},
                    "origin": {"type": "string", "description": "经度,纬度"},
                    "destination": {"type": "string", "description": "经度,纬度"},
                },
                "required": [],
            },
        }

    def execute(self, **kwargs) -> Dict[str, Any]:
        if not self.api_key:
            return {"error": "未配置 GAODE_API_KEY"}
        action = str(kwargs.get("action") or "poi").lower()
        try:
            if action == "poi":
                query = str(kwargs.get("query") or "").strip()
                if not query:
                    return {"error": "请提供要搜索的地点"}
                data = _amap_request(
                    "/place/text",
                    {
                        "keywords": query,
                        "city": kwargs.get("city") or "",
                        "offset": 8,
                        "extensions": "base",
                    },
                    self.api_key,
                )
                return self._poi_result(query, data)
            if action == "nearby":
                latitude = kwargs.get("latitude")
                longitude = kwargs.get("longitude")
                if latitude is None or longitude is None:
                    return {"error": "附近搜索需要经纬度"}
                data = _amap_request(
                    "/place/around",
                    {
                        "location": f"{float(longitude):.6f},{float(latitude):.6f}",
                        "keywords": kwargs.get("query") or "",
                        "radius": 3000,
                        "offset": 8,
                        "extensions": "base",
                    },
                    self.api_key,
                )
                return self._poi_result("附近地点", data)
            if action == "route":
                origin = kwargs.get("origin")
                destination = kwargs.get("destination")
                if not origin or not destination:
                    return {"error": "路线规划需要起点和终点经纬度"}
                data = _amap_request(
                    "/direction/driving",
                    {
                        "origin": origin,
                        "destination": destination,
                        "extensions": "base",
                    },
                    self.api_key,
                )
                paths = ((data.get("route") or {}).get("paths") or [])
                return {
                    "action": action,
                    "routes": [
                        {
                            "distance_m": item.get("distance"),
                            "duration_sec": item.get("duration"),
                            "strategy": item.get("strategy"),
                        }
                        for item in paths[:3]
                    ],
                    "source": "高德路线规划",
                }
            if action == "distance":
                origin = kwargs.get("origin")
                destination = kwargs.get("destination")
                if not origin or not destination:
                    return {"error": "距离计算需要起点和终点经纬度"}
                data = _amap_request(
                    "/distance",
                    {"origins": origin, "destination": destination, "type": 1},
                    self.api_key,
                )
                return {
                    "action": action,
                    "results": data.get("results") or [],
                    "source": "高德距离测量",
                }
            return {"error": "不支持的地图操作"}
        except Exception as exc:
            return {"error": str(exc)}

    @staticmethod
    def _poi_result(query: str, data: Dict[str, Any]):
        pois = []
        for item in (data.get("pois") or [])[:8]:
            pois.append(
                {
                    "name": item.get("name"),
                    "address": item.get("address"),
                    "location": item.get("location"),
                    "type": item.get("type"),
                    "distance_m": item.get("distance"),
                }
            )
        return {"query": query, "pois": pois, "source": "高德POI"}
