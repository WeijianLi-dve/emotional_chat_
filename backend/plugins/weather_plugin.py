"""
天气查询插件 - 提供实时天气信息查询功能
"""
import os
import requests
import time
from urllib.parse import quote
from typing import Dict, Any, Optional, Tuple
from .base_plugin import BasePlugin
from .amap_plugin import get_amap_ip_location
import logging

logger = logging.getLogger(__name__)


class WeatherPlugin(BasePlugin):
    """天气查询插件 - 使用和风天气API"""
    
    def __init__(self, api_key: str = None):
        provider = os.getenv("WEATHER_PROVIDER", "").strip().lower()
        openweather_key = os.getenv("OPENWEATHER_API_KEY")
        hefeng_key = (
            api_key
            or os.getenv("HEFENG_WEATHER_API_KEY")
            or os.getenv("QWEATHER_API_KEY")
            or os.getenv("WEATHER_API_KEY")
        )

        use_openweather = provider == "openweather" or (
            provider not in {"hefeng", "qweather"} and not hefeng_key and openweather_key
        )
        use_hefeng = provider in {"hefeng", "qweather"} or (
            provider != "openweather" and bool(hefeng_key)
        )

        self.use_hefeng = False
        self.use_openweather = False
        self.use_free_api = False
        self.api_version = os.getenv("HEFENG_API_VERSION", "v1").strip().lower()

        if use_hefeng and hefeng_key:
            self.use_hefeng = True
            api_key = hefeng_key
            self.api_key = hefeng_key
            configured_host = (
                os.getenv("HEFENG_API_HOST")
                or os.getenv("QWEATHER_API_HOST")
                or ""
            ).strip()
            if not configured_host and self.api_version == "v1":
                self.api_version = "v7"
                logger.warning(
                    "HEFENG_API_HOST 未配置，暂用公共 v7 兼容地址；"
                    "建议在控制台获取独立 API Host"
                )
            self.api_host = self._normalize_host(
                configured_host or "https://devapi.qweather.com"
            )
            self.geo_api_host = self._normalize_host(
                os.getenv("HEFENG_GEO_API_HOST")
                or (
                    self.api_host
                    if "devapi.qweather.com" not in self.api_host
                    else "https://geoapi.qweather.com"
                )
            )
            self.base_url = f"{self.api_host}/weather/{self.api_version}/current"
            logger.info(
                "天气插件已启用和风天气 API (version=%s, host=%s)",
                self.api_version,
                self.api_host,
            )
        elif use_openweather and openweather_key:
            api_key = api_key or openweather_key
            self.use_openweather = True
            self.base_url = "https://api.openweathermap.org/data/2.5/weather"
        else:
            self.use_free_api = True
            self.api_key = None
            self.base_url = None
            if provider in {"hefeng", "qweather"}:
                logger.warning(
                    "WEATHER_PROVIDER=%s 但未配置 HEFENG_WEATHER_API_KEY，"
                    "暂用 wttr.in 免费服务",
                    provider,
                )
            else:
                logger.info("未配置天气API密钥，将使用免费的wttr.in API")
        
        super().__init__(
            name="get_weather",
            description="获取指定城市的实时天气信息，包括温度、天气状况、风力、湿度等",
            api_key=api_key
        )

    @staticmethod
    def _normalize_host(host: str) -> str:
        host = (host or "").strip().rstrip("/")
        if not host:
            return host
        if not host.startswith(("http://", "https://")):
            host = f"https://{host}"
        return host
    
    @property
    def function_schema(self) -> Dict[str, Any]:
        """返回 Function Calling 的 JSON Schema"""
        return {
            "name": "get_weather",
            "description": "获取指定城市的实时天气信息。用户可以询问某地的天气情况，我会查询并提供详细的天气数据。",
            "parameters": {
                "type": "object",
                "properties": {
                    "location": {
                        "type": "string",
                        "description": "城市名称，例如：北京、上海、杭州、深圳等"
                    },
                    "latitude": {
                        "type": "number",
                        "description": "当前位置纬度，仅在用户询问这里或附近天气时由客户端提供"
                    },
                    "longitude": {
                        "type": "number",
                        "description": "当前位置经度，仅在用户询问这里或附近天气时由客户端提供"
                    },
                },
                "required": []
            }
        }
    
    def validate_params(self, **kwargs) -> bool:
        """验证参数"""
        location = kwargs.get("location")
        latitude = kwargs.get("latitude")
        longitude = kwargs.get("longitude")
        has_location = bool(location and isinstance(location, str))
        has_coordinates = latitude is not None and longitude is not None
        if not has_location and not has_coordinates:
            amap_fallback = bool(
                os.getenv("GAODE_API_KEY") or os.getenv("AMAP_API_KEY")
            )
            if self.use_hefeng and amap_fallback:
                return True
            logger.warning("天气查询缺少城市或经纬度")
            return False
        if latitude is None and longitude is None:
            return True
        try:
            latitude = float(latitude)
            longitude = float(longitude)
        except (TypeError, ValueError):
            return False
        return -90 <= latitude <= 90 and -180 <= longitude <= 180
    
    def execute(self, **kwargs) -> Dict[str, Any]:
        """执行天气查询"""
        if not self.enabled:
            return {"error": "插件已禁用"}
        
        location = kwargs.get("location") or os.getenv(
            "WEATHER_DEFAULT_LOCATION", ""
        ).strip()
        latitude = kwargs.get("latitude")
        longitude = kwargs.get("longitude")
        kwargs["location"] = location
        if not self.validate_params(**kwargs):
            return {"error": "请告诉我想查询的城市名称"}
        
        try:
            if self.use_hefeng:
                return self._query_qweather(location, latitude, longitude)
            elif self.use_openweather:
                return self._query_openweather(location, latitude, longitude)
            elif self.use_free_api:
                return self._query_free_api(
                    location,
                    latitude=latitude,
                    longitude=longitude,
                )
            return {"error": "天气服务未正确配置"}
        
        except ValueError as e:
            logger.warning("天气查询参数或服务错误: %s", e)
            return {"error": str(e)}
        except Exception as e:
            logger.error(f"天气查询失败: {e}")
            return {"error": "天气查询失败，请稍后重试"}
    
    def _query_openweather(
        self,
        location: str,
        latitude: Optional[float] = None,
        longitude: Optional[float] = None,
    ) -> Dict[str, Any]:
        """使用 OpenWeatherMap API 查询"""
        params = {
            'appid': self.api_key,
            'units': 'metric',  # 摄氏度
            'lang': 'zh_cn'
        }
        if latitude is not None and longitude is not None:
            params.update({"lat": latitude, "lon": longitude})
        else:
            params["q"] = location
        
        # 重试配置
        max_retries = 3
        timeout = 20  # 增加超时时间到20秒
        retry_delay = 2  # 初始重试延迟（秒）
        
        last_exception = None
        for attempt in range(max_retries):
            try:
                logger.debug(
                    "OpenWeatherMap API请求 (尝试 %s/%s)",
                    attempt + 1,
                    max_retries,
                )
                response = requests.get(self.base_url, params=params, timeout=timeout)
                
                if response.status_code != 200:
                    error_data = response.json() if response.text else {}
                    error_msg = error_data.get("message", f"天气查询失败，状态码: {response.status_code}")
                    logger.warning(f"OpenWeatherMap API错误: {error_msg}")
                    if attempt < max_retries - 1:
                        time.sleep(retry_delay * (attempt + 1))  # 指数退避
                        continue
                    return {"error": error_msg}
                
                try:
                    data = response.json()
                except ValueError as exc:
                    raise ValueError("和风天气返回了无效响应") from exc
                
                logger.debug(f"OpenWeatherMap API查询成功: {location}")
                return {
                    "location": data.get("name", location),
                    "temperature": round(data["main"]["temp"], 1),
                    "description": data["weather"][0]["description"] if data.get("weather") else "未知",
                    "humidity": data["main"].get("humidity", 0),
                    "wind_speed": round(data["wind"].get("speed", 0), 1),
                    "feels_like": round(data["main"].get("feels_like", data["main"]["temp"]), 1),
                    "pressure": data["main"].get("pressure", 0)
                }
                
            except requests.exceptions.Timeout as e:
                last_exception = e
                logger.warning(f"OpenWeatherMap API请求超时 (尝试 {attempt + 1}/{max_retries}): {e}")
                if attempt < max_retries - 1:
                    time.sleep(retry_delay * (attempt + 1))  # 指数退避
                    continue
                    
            except requests.exceptions.ConnectionError as e:
                last_exception = e
                logger.warning(f"OpenWeatherMap API连接错误 (尝试 {attempt + 1}/{max_retries}): {e}")
                if attempt < max_retries - 1:
                    time.sleep(retry_delay * (attempt + 1))  # 指数退避
                    continue
                    
            except requests.exceptions.RequestException as e:
                last_exception = e
                logger.warning(f"OpenWeatherMap API请求异常 (尝试 {attempt + 1}/{max_retries}): {e}")
                if attempt < max_retries - 1:
                    time.sleep(retry_delay * (attempt + 1))  # 指数退避
                    continue
                    
            except Exception as e:
                logger.error(f"OpenWeatherMap API解析异常: {e}")
                # 解析错误通常不需要重试
                return {"error": f"数据解析失败: {str(e)}"}
        
        # 所有重试都失败了
        error_msg = "网络请求失败"
        if last_exception:
            if isinstance(last_exception, requests.exceptions.Timeout):
                error_msg = "网络请求超时，请稍后重试"
            elif isinstance(last_exception, requests.exceptions.ConnectionError):
                error_msg = "无法连接到天气服务，请检查网络连接"
            else:
                error_msg = f"网络请求失败: {str(last_exception)}"
        
        logger.error(f"OpenWeatherMap API请求最终失败: {error_msg}")
        return {"error": error_msg}
    
    def _query_free_api(
        self,
        location: str,
        latitude: Optional[float] = None,
        longitude: Optional[float] = None,
    ) -> Dict[str, Any]:
        """使用免费的wttr.in API查询（无需API密钥）"""
        # 重试配置
        max_retries = 3
        timeout = 20  # 增加超时时间到20秒
        retry_delay = 2  # 初始重试延迟（秒）
        
        # 正确编码城市名称（处理中文等特殊字符）
        place = (
            f"{float(latitude):.5f},{float(longitude):.5f}"
            if latitude is not None and longitude is not None
            else location
        )
        encoded_location = quote(place)
        url = f"https://wttr.in/{encoded_location}?format=j1&lang=zh"
        headers = {
            "User-Agent": "Mozilla/5.0 (compatible; WeatherBot/1.0)",
            "Accept": "application/json"
        }
        
        # 重试逻辑
        last_exception = None
        for attempt in range(max_retries):
            try:
                logger.debug(
                    "wttr.in API请求 (尝试 %s/%s)",
                    attempt + 1,
                    max_retries,
                )
                response = requests.get(url, headers=headers, timeout=timeout)
                
                if response.status_code != 200:
                    logger.warning(f"wttr.in API错误: 状态码 {response.status_code}")
                    if attempt < max_retries - 1:
                        time.sleep(retry_delay * (attempt + 1))  # 指数退避
                        continue
                    return {"error": f"天气查询失败，状态码: {response.status_code}"}
                
                data = response.json()
                
                # 解析wttr.in的JSON格式
                current = data.get("current_condition", [{}])[0]
                location_info = data.get("nearest_area", [{}])[0]
                
                # 获取城市名称
                city_name = location_info.get("areaName", [{}])[0].get("value", location)
                
                # 温度（摄氏度）
                temp_c = float(current.get("temp_C", 0))
                
                # 天气描述
                weather_desc = current.get("weatherDesc", [{}])[0].get("value", "未知")
                
                # 湿度
                humidity = int(current.get("humidity", 0))
                
                # 风速（km/h）
                wind_speed_kmh = float(current.get("windspeedKmph", 0))
                wind_speed_ms = round(wind_speed_kmh / 3.6, 1)  # 转换为m/s
                
                # 体感温度
                feels_like = float(current.get("FeelsLikeC", temp_c))
                
                # 气压
                pressure = int(current.get("pressure", 0))
                
                logger.debug(f"wttr.in API查询成功: {location} -> {city_name}")
                return {
                    "location": city_name,
                    "temperature": round(temp_c, 1),
                    "description": weather_desc,
                    "humidity": humidity,
                    "wind_speed": wind_speed_ms,
                    "feels_like": round(feels_like, 1),
                    "pressure": pressure,
                    "note": "使用免费的wttr.in API"
                }
                
            except requests.exceptions.Timeout as e:
                last_exception = e
                logger.warning(f"wttr.in API请求超时 (尝试 {attempt + 1}/{max_retries}): {e}")
                if attempt < max_retries - 1:
                    time.sleep(retry_delay * (attempt + 1))  # 指数退避
                    continue
                    
            except requests.exceptions.ConnectionError as e:
                last_exception = e
                logger.warning(f"wttr.in API连接错误 (尝试 {attempt + 1}/{max_retries}): {e}")
                if attempt < max_retries - 1:
                    time.sleep(retry_delay * (attempt + 1))  # 指数退避
                    continue
                    
            except requests.exceptions.RequestException as e:
                last_exception = e
                logger.warning(f"wttr.in API请求异常 (尝试 {attempt + 1}/{max_retries}): {e}")
                if attempt < max_retries - 1:
                    time.sleep(retry_delay * (attempt + 1))  # 指数退避
                    continue
                    
            except Exception as e:
                last_exception = e
                logger.error(f"wttr.in API解析异常: {e}")
                # 解析错误通常不需要重试
                return {"error": f"数据解析失败: {str(e)}"}
        
        # 所有重试都失败了
        error_msg = "网络请求失败"
        if last_exception:
            if isinstance(last_exception, requests.exceptions.Timeout):
                error_msg = "网络请求超时，请稍后重试"
            elif isinstance(last_exception, requests.exceptions.ConnectionError):
                error_msg = "无法连接到天气服务，请检查网络连接"
            else:
                error_msg = f"网络请求失败: {str(last_exception)}"
        
        logger.error(f"wttr.in API请求最终失败: {error_msg}")
        return {"error": error_msg}
    
    def _query_qweather(
        self,
        location: str,
        latitude: Optional[float] = None,
        longitude: Optional[float] = None,
    ) -> Dict[str, Any]:
        """使用和风天气 API 查询真实天气数据。"""
        if not self.api_key:
            logger.info("和风天气API密钥未配置，使用免费API")
            return self._query_free_api(
                location,
                latitude=latitude,
                longitude=longitude,
            )

        if latitude is not None and longitude is not None:
            lookup_target = f"{float(longitude):.5f},{float(latitude):.5f}"
        elif location:
            lookup_target = location
        else:
            amap_location = get_amap_ip_location()
            lookup_target = (amap_location or {}).get("city", "")
            if not lookup_target:
                raise ValueError("无法确定当前位置，请提供城市名称")
        location_info = self._lookup_city(
            lookup_target,
            using_coordinates=latitude is not None and longitude is not None,
        )
        if self.api_version == "v1":
            return self._query_qweather_v1(location_info)
        return self._query_qweather_v7(location_info)

    def _lookup_city(
        self,
        location: str,
        using_coordinates: bool = False,
    ) -> Dict[str, Any]:
        """Resolve a city name to a QWeather Location ID and coordinates."""
        path = (
            "/v2/city/lookup"
            if "geoapi.qweather.com" in self.geo_api_host
            else "/geo/v2/city/lookup"
        )
        data = self._request_json(
            f"{self.geo_api_host}{path}",
            params={"location": location, "number": 1, "lang": "zh"},
        )
        locations = data.get("location") or []
        if not locations:
            if using_coordinates:
                raise ValueError("未能根据当前位置识别城市，请直接告诉我城市名称")
            raise ValueError(
                f"没有找到城市“{location}”，请提供更具体的城市名称"
            )
        city = locations[0]
        return {
            "id": str(city.get("id", "")),
            "name": city.get("name") or location,
            "city": city.get("adm2") or "",
            "admin_area": city.get("adm1") or "",
            "country": city.get("country") or "",
            "latitude": city.get("lat"),
            "longitude": city.get("lon"),
        }

    def _query_qweather_v1(self, location_info: Dict[str, Any]) -> Dict[str, Any]:
        """Query the current QWeather v1 current-weather endpoint."""
        latitude = location_info.get("latitude")
        longitude = location_info.get("longitude")
        if latitude is None or longitude is None:
            raise ValueError("城市查询未返回经纬度")

        data = self._request_json(
            f"{self.api_host}/weather/v1/current/{latitude}/{longitude}",
            params={"lang": "zh"},
        )
        if "temperature" not in data:
            raise ValueError("和风天气未返回实时天气数据")

        temperature = data.get("temperature") or {}
        feels_like = data.get("feelsLike") or {}
        wind = data.get("wind") or {}
        wind_speed = wind.get("speed") or {}
        pressure = data.get("pressure") or {}
        precipitation = data.get("precipitation") or {}

        return {
            "location": self._format_location_name(location_info),
            "location_id": location_info.get("id"),
            "temperature": round(float(temperature.get("value", 0)), 1),
            "description": (data.get("condition") or {}).get("text", "未知"),
            "humidity": round(float(data.get("humidity", 0)) * 100),
            "wind_speed": round(float(wind_speed.get("value", 0)), 1),
            "feels_like": round(float(feels_like.get("value", temperature.get("value", 0))), 1),
            "pressure": round(float(pressure.get("value", 0)), 1),
            "precipitation": (precipitation.get("amount") or {}).get("value", 0),
            "visibility": (data.get("visibility") or {}).get("value"),
            "valid_time": data.get("validTime"),
            "source": "和风天气",
        }

    def _query_qweather_v7(self, location_info: Dict[str, Any]) -> Dict[str, Any]:
        """Query the legacy QWeather v7 endpoint for compatibility."""
        location_id = location_info.get("id")
        if not location_id:
            raise ValueError("城市查询未返回 Location ID")

        data = self._request_json(
            f"{self.api_host}/v7/weather/now",
            params={"location": location_id, "lang": "zh"},
        )
        now = data.get("now") or {}
        if not now:
            raise ValueError("和风天气未返回实时天气数据")

        wind_speed_kmh = float(now.get("windSpeed", 0))
        return {
            "location": self._format_location_name(location_info),
            "location_id": location_id,
            "temperature": round(float(now.get("temp", 0)), 1),
            "description": now.get("text", "未知"),
            "humidity": int(float(now.get("humidity", 0))),
            "wind_speed": round(wind_speed_kmh / 3.6, 1),
            "feels_like": round(float(now.get("feelsLike", now.get("temp", 0))), 1),
            "pressure": round(float(now.get("pressure", 0)), 1),
            "visibility": now.get("vis"),
            "valid_time": now.get("obsTime"),
            "source": "和风天气",
        }

    def _request_json(self, url: str, params: Dict[str, Any]) -> Dict[str, Any]:
        """Call QWeather with bounded retries and safe error messages."""
        headers = {
            "Accept": "application/json",
            "Accept-Encoding": "gzip",
            "Accept-Language": "zh-CN",
            "User-Agent": "Xinyu Weather Plugin/1.0",
            "X-QW-Api-Key": self.api_key,
        }
        last_error = None
        for attempt in range(2):
            try:
                response = requests.get(
                    url,
                    params=params,
                    headers=headers,
                    timeout=10,
                )
                if response.status_code in (429, 500, 502, 503, 504) and attempt == 0:
                    time.sleep(1)
                    continue
                if response.status_code in (401, 403):
                    raise ValueError("和风天气认证失败，请检查 API Key 和 API Host")
                if response.status_code == 404:
                    raise ValueError("和风天气接口或 API Host 配置错误")
                if response.status_code != 200:
                    raise ValueError(f"和风天气请求失败，状态码 {response.status_code}")

                data = response.json()
                code = str(data.get("code", "200"))
                if code == "204":
                    raise ValueError("和风天气没有找到对应城市数据")
                if code in {"401", "403"}:
                    raise ValueError("和风天气认证失败，请检查 API Key 和 API Host")
                if code == "429":
                    raise ValueError("和风天气请求过于频繁，请稍后重试")
                if code not in {"0", "200"}:
                    raise ValueError(
                        data.get("message") or "和风天气返回了无法处理的结果"
                    )
                return data
            except requests.exceptions.Timeout as exc:
                last_error = ValueError("和风天气请求超时，请稍后重试")
            except requests.exceptions.ConnectionError:
                last_error = ValueError("无法连接和风天气服务，请检查网络")
            except requests.exceptions.RequestException:
                last_error = ValueError("和风天气网络请求失败")
            except ValueError:
                raise

        raise last_error or ValueError("和风天气请求失败，请稍后重试")

    @staticmethod
    def _format_location_name(location_info: Dict[str, Any]) -> str:
        city = (location_info.get("city") or "").strip()
        if city:
            return city
        name = location_info.get("name") or "该地"
        admin_area = location_info.get("admin_area") or ""
        if admin_area and name in admin_area:
            return admin_area
        if admin_area:
            return f"{admin_area}{name}"
        return name
