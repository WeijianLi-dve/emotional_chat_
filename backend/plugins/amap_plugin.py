"""AMap location and reverse-geocoding tools."""

import os
from typing import Any, Dict, Optional

import requests

from .base_plugin import BasePlugin


AMAP_BASE_URL = "https://restapi.amap.com/v3"


def _amap_request(path: str, params: Dict[str, Any], api_key: str) -> Dict[str, Any]:
    request_params = {**params, "key": api_key, "output": "JSON"}
    response = requests.get(
        f"{AMAP_BASE_URL}{path}",
        params=request_params,
        timeout=10,
    )
    response.raise_for_status()
    data = response.json()
    if str(data.get("status")) != "1":
        raise ValueError(data.get("info") or "高德地图请求失败")
    return data


def get_amap_ip_location(api_key: Optional[str] = None) -> Optional[Dict[str, Any]]:
    """Resolve the request IP to a coarse city through AMap."""
    key = api_key or os.getenv("GAODE_API_KEY") or os.getenv("AMAP_API_KEY")
    if not key:
        return None
    data = _amap_request("/ip", {}, key)
    city = data.get("city")
    if not city:
        return None
    return {
        "province": data.get("province") or "",
        "city": city,
        "adcode": data.get("adcode") or "",
        "coordinates": "",
        "formatted_address": "".join(
            value for value in (data.get("province"), city) if value
        ),
        "source": "高德IP定位",
    }


class AmapLocationPlugin(BasePlugin):
    """Location tool backed by AMap Web Service APIs."""

    def __init__(self, api_key: Optional[str] = None):
        self.api_key = api_key or os.getenv("GAODE_API_KEY") or os.getenv("AMAP_API_KEY")
        super().__init__(
            name="get_location_info",
            description=(
                "查询当前位置、经纬度对应地址或地点坐标。"
                "支持当前位置经纬度逆地理编码、地址地理编码和"
                "无参数IP定位。"
            ),
            api_key=self.api_key,
        )

    @property
    def function_schema(self) -> Dict[str, Any]:
        return {
            "name": "get_location_info",
            "description": (
                "获取用户当前位置或地点信息。询问“我在哪”时调用；"
                "有客户端经纬度时传 latitude/longitude，有地址时传 address。"
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "address": {
                        "type": "string",
                        "description": "需要解析为坐标的地址或地点名称",
                    },
                    "latitude": {"type": "number"},
                    "longitude": {"type": "number"},
                },
                "required": [],
            },
        }

    def execute(self, **kwargs) -> Dict[str, Any]:
        if not self.api_key:
            return {"error": "未配置 GAODE_API_KEY"}
        address = str(kwargs.get("address") or "").strip()
        latitude = kwargs.get("latitude")
        longitude = kwargs.get("longitude")
        try:
            if latitude is not None and longitude is not None:
                return self._reverse_geocode(float(latitude), float(longitude))
            if address:
                return self._geocode(address)
            return get_amap_ip_location(self.api_key) or {
                "error": "无法根据网络位置确定城市，请提供地址或"
                "打开浏览器定位"
            }
        except requests.exceptions.Timeout:
            return {"error": "高德地图请求超时，请稍后重试"}
        except requests.exceptions.ConnectionError:
            return {"error": "无法连接高德地图服务"}
        except ValueError as exc:
            return {"error": str(exc)}
        except Exception:
            return {"error": "高德地图查询失败，请稍后重试"}

    def _reverse_geocode(self, latitude: float, longitude: float) -> Dict[str, Any]:
        data = _amap_request(
            "/geocode/regeo",
            {"location": f"{longitude:.6f},{latitude:.6f}", "extensions": "base"},
            self.api_key,
        )
        regeocode = data.get("regeocode") or {}
        component = regeocode.get("addressComponent") or {}
        city = component.get("city") or component.get("province") or ""
        if isinstance(city, list):
            city = component.get("province") or ""
        return {
            "province": component.get("province") or "",
            "city": city,
            "district": component.get("district") or "",
            "adcode": component.get("adcode") or "",
            "coordinates": f"{longitude:.6f},{latitude:.6f}",
            "formatted_address": regeocode.get("formatted_address") or "",
            "source": "高德逆地理编码",
        }

    def _geocode(self, address: str) -> Dict[str, Any]:
        data = _amap_request("/geocode/geo", {"address": address}, self.api_key)
        geocodes = data.get("geocodes") or []
        if not geocodes:
            return {"error": "高德地图没有找到该地址"}
        item = geocodes[0]
        return {
            "province": item.get("province") or "",
            "city": item.get("city") or item.get("province") or "",
            "district": item.get("district") or "",
            "adcode": item.get("adcode") or "",
            "coordinates": item.get("location") or "",
            "formatted_address": item.get("formatted_address") or address,
            "source": "高德地理编码",
        }
