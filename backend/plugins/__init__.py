"""
插件系统 - 为心屿机器人提供可扩展的功能模块
"""
from .base_plugin import BasePlugin
from .weather_plugin import WeatherPlugin
from .news_plugin import NewsPlugin
from .holiday_plugin import HolidayPlugin
from .amap_plugin import AmapLocationPlugin
from .serper_plugin import SerperSearchPlugin
from .plugin_manager import PluginManager

__all__ = [
    "BasePlugin",
    "WeatherPlugin", 
    "NewsPlugin",
    "HolidayPlugin",
    "AmapLocationPlugin",
    "SerperSearchPlugin",
    "PluginManager"
]
