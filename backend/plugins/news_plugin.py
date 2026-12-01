"""
新闻推送插件 - 提供最新新闻资讯推送功能
"""
import os
import requests
import re
import html
from typing import Dict, Any, List
from .base_plugin import BasePlugin
import logging
from datetime import datetime
import json
from urllib.parse import quote_plus

logger = logging.getLogger(__name__)

# 尝试导入feedparser用于RSS解析
try:
    import feedparser
    FEEDPARSER_AVAILABLE = True
except ImportError:
    FEEDPARSER_AVAILABLE = False
    logger.warning("feedparser未安装，RSS功能将不可用。可以使用 pip install feedparser 安装")


class NewsPlugin(BasePlugin):
    """新闻推送插件 - 使用NewsAPI"""
    
    def __init__(self, api_key: str = None):
        # 如果没有提供API key，尝试从环境变量获取
        api_key = api_key or os.getenv("NEWS_API_KEY") or os.getenv("NEWS_API_TOKEN")
        
        super().__init__(
            name="get_latest_news",
            description="获取最新新闻，可按类别（科技、健康、娱乐、科学等）筛选",
            api_key=api_key
        )
        
        self.news_api_url = (
            os.getenv("NEWS_API_URL", "").strip()
            or "https://newsapi.org/v2/top-headlines"
        )
        configured_provider = os.getenv("NEWS_PROVIDER", "").strip().lower()
        self.news_provider = (
            "juhe"
            if configured_provider == "juhe" or "juhe.cn" in self.news_api_url
            else "newsapi"
        )
        
        # 支持的新闻类别
        self.supported_categories = [
            "general",      # 综合
            "technology",   # 科技
            "health",       # 健康
            "entertainment", # 娱乐
            "science"       # 科学
        ]
        
        # RSS源配置（免费，无需 API Key）
        self.rss_feeds = {
            "technology": [
                self._google_news_feed("科技 人工智能"),
                "https://www.ithome.com/rss/",  # IT之家
                "https://www.techcrunch.com/feed/",  # TechCrunch
                "https://rsshub.app/36kr/newsflashes",  # 36氪快讯（需要RSSHub）
            ],
            "general": [
                self._google_news_feed("今日热点 要闻"),
                "https://www.ithome.com/rss/",  # IT之家（综合科技）
                "https://rsshub.app/36kr/newsflashes",  # 36氪
            ],
            "science": [
                self._google_news_feed("科学 研究 发现"),
                "https://www.ithome.com/rss/",  # IT之家（科技相关）
                "https://rsshub.app/36kr/newsflashes",
            ],
            "health": [
                self._google_news_feed("健康 医疗"),
                "https://www.ithome.com/rss/",  # 通用源
            ],
            "entertainment": [
                self._google_news_feed("娱乐 电影 音乐"),
                "https://rss.sina.com.cn/ent/hot_roll.xml",
                "https://www.ithome.com/rss/",  # 通用源
            ]
        }
        
        # 如果RSSHub不可用，使用备用RSS源
        self.fallback_rss_feeds = {
            "technology": [
                "https://www.ithome.com/rss/",
                "https://techcrunch.com/feed/",
            ],
            "general": [
                "https://www.ithome.com/rss/",
            ],
            "science": [
                "https://www.ithome.com/rss/",
            ],
            "health": [
                "https://www.ithome.com/rss/",
            ],
            "entertainment": [
                "https://www.ithome.com/rss/",
            ]
        }
        
        # 免费新闻API（GNews - 有免费额度）
        self.gnews_api_key = os.getenv("GNEWS_API_KEY")
        self.gnews_base_url = "https://gnews.io/api/v4"

    @staticmethod
    def _google_news_feed(query: str) -> str:
        return (
            "https://news.google.com/rss/search?"
            f"q={quote_plus(query)}&hl=zh-CN&gl=CN&ceid=CN:zh-Hans"
        )
    
    @property
    def function_schema(self) -> Dict[str, Any]:
        """返回 Function Calling 的 JSON Schema"""
        return {
            "name": "get_latest_news",
            "description": "获取最新新闻资讯",
            "parameters": {
                "type": "object",
                "properties": {
                    "category": {
                        "type": "string",
                        "enum": ["general", "technology", "health", "entertainment", "science"]
                    },
                    "count": {
                        "type": "integer",
                        "default": 3
                    }
                }
            }
        }
    
    def validate_params(self, **kwargs) -> bool:
        """验证参数"""
        category = kwargs.get("category", "general")
        if category and category not in self.supported_categories:
            logger.warning(f"不支持的新闻类别: {category}")
            return False
        return True
    
    def execute(self, **kwargs) -> Dict[str, Any]:
        """执行新闻查询"""
        if not self.enabled:
            return {"error": "插件已禁用"}
        
        category = kwargs.get("category", "general")
        count = kwargs.get("count", 3)
        
        if not self.validate_params(**kwargs):
            return {"error": "参数验证失败"}
        
        try:
            # 聚合数据是当前生产配置的首选来源。
            if self.api_key and self.news_provider == "juhe":
                result = self._query_juhe_api(category, count)
                if result and "error" not in result:
                    return result

            if self.gnews_api_key:
                result = self._query_gnews_api(category, count)
                if result and "error" not in result:
                    return result
            
            if self.api_key and self.news_provider != "juhe":
                result = self._query_news_api(category, count)
                if result and "error" not in result:
                    return result
            
            # 尝试使用RSS源（免费，无需API key）
            if FEEDPARSER_AVAILABLE:
                result = self._query_rss_feeds(category, count)
                if result and "error" not in result:
                    return result
            
            logger.warning("所有新闻源都不可用")
            return {
                "error": "实时新闻服务暂不可用，请稍后重试",
                "category": category,
                "count": 0,
                "articles": [],
            }
        
        except Exception as e:
            logger.error(f"新闻查询失败: {e}")
            return {"error": f"查询失败: {str(e)}"}
    
    def _query_news_api(self, category: str, count: int) -> Dict[str, Any]:
        """调用 NewsAPI 查询新闻"""
        try:
            params = {
                'category': category,
                'language': 'zh',
                'pageSize': min(count, 10),  # 限制最多10条
                'apiKey': self.api_key
            }
            
            response = requests.get(self.news_api_url, params=params, timeout=10)
            
            if response.status_code != 200:
                logger.error(f"News API错误: {response.status_code}")
                return {"error": "新闻服务暂不可用"}
            
            data = response.json()
            
            articles = []
            for item in data.get("articles", [])[:count]:
                articles.append({
                    "title": item.get("title", "无标题"),
                    "description": item.get("description", ""),
                    "url": item.get("url", ""),
                    "published_at": item.get("publishedAt", ""),
                    "source": item.get("source", {}).get("name", "")
                })
            
            return {
                "category": category,
                "count": len(articles),
                "articles": articles
            }
        
        except requests.exceptions.RequestException:
            logger.error("News API 请求异常")
            return {"error": "News API 请求失败"}

    def _query_juhe_api(self, category: str, count: int) -> Dict[str, Any]:
        """调用聚合数据新闻头条接口。"""
        category_map = {
            "general": "top",
            "technology": "keji",
            "health": "jiankang",
            "entertainment": "yule",
            # 聚合数据没有独立科学频道，使用科技频道作为最近似分类。
            "science": "keji",
        }
        try:
            response = requests.get(
                self.news_api_url,
                params={
                    "key": self.api_key,
                    "type": category_map[category],
                    "page": 1,
                    "page_size": min(max(count, 1), 10),
                    "is_filter": 1,
                },
                timeout=10,
            )
            if response.status_code != 200:
                logger.error("聚合新闻接口错误: status=%s", response.status_code)
                return {"error": "聚合新闻服务暂不可用"}

            payload = response.json()
            if payload.get("error_code") not in (None, 0):
                logger.error(
                    "聚合新闻接口返回错误码: %s",
                    payload.get("error_code"),
                )
                return {"error": "聚合新闻服务暂不可用"}

            result = payload.get("result") or {}
            items = result.get("data") or result.get("list") or []
            articles = []
            for item in items[:count]:
                if not isinstance(item, dict):
                    continue
                articles.append(
                    {
                        "title": item.get("title", "无标题"),
                        "description": item.get("description", ""),
                        "url": item.get("url", ""),
                        "published_at": item.get("date", "")
                        or item.get("ctime", ""),
                        "source": item.get("author_name", "")
                        or item.get("source", "")
                        or item.get("category", "")
                        or "聚合数据",
                    }
                )
            return {
                "category": category,
                "count": len(articles),
                "articles": articles,
                "source": "聚合数据·新闻头条",
            }
        except requests.exceptions.RequestException:
            logger.error("聚合新闻接口请求异常")
            return {"error": "聚合新闻服务请求失败"}
        except (TypeError, ValueError):
            logger.error("聚合新闻接口响应解析失败")
            return {"error": "聚合新闻服务响应异常"}
    
    def _query_gnews_api(self, category: str, count: int) -> Dict[str, Any]:
        """使用GNews API查询新闻（免费额度）"""
        try:
            # GNews的类别映射
            category_map = {
                "technology": "technology",
                "health": "health",
                "entertainment": "entertainment",
                "science": "science",
                "general": "general"
            }
            
            gnews_category = category_map.get(category, "general")
            
            params = {
                'token': self.gnews_api_key,
                'lang': 'zh',
                'country': 'cn',
                'topic': gnews_category,
                'max': min(count, 10)
            }
            
            url = f"{self.gnews_base_url}/top-headlines"
            response = requests.get(url, params=params, timeout=10)
            
            if response.status_code != 200:
                logger.error(f"GNews API错误: {response.status_code}")
                return {"error": f"GNews API错误: {response.status_code}"}
            
            data = response.json()
            
            articles = []
            for item in data.get("articles", [])[:count]:
                articles.append({
                    "title": item.get("title", "无标题"),
                    "description": item.get("description", ""),
                    "url": item.get("url", ""),
                    "published_at": item.get("publishedAt", ""),
                    "source": item.get("source", {}).get("name", "GNews")
                })
            
            return {
                "category": category,
                "count": len(articles),
                "articles": articles,
                "source": "GNews API"
            }
        
        except requests.exceptions.RequestException:
            logger.error("GNews API 请求异常")
            return {"error": "GNews API 请求失败"}
        except Exception:
            logger.error("GNews API 解析异常")
            return {"error": "GNews API 解析失败"}
    
    def _query_rss_feeds(self, category: str, count: int) -> Dict[str, Any]:
        """使用RSS源查询新闻（免费，无需API key）"""
        if not FEEDPARSER_AVAILABLE:
            return {"error": "feedparser未安装，无法使用RSS功能"}
        
        try:
            # 优先使用主要RSS源，如果失败则使用备用源
            feeds = self.rss_feeds.get(category, self.rss_feeds.get("general", []))
            if not feeds:
                feeds = self.fallback_rss_feeds.get(category, self.fallback_rss_feeds.get("general", []))
            
            if not feeds:
                return {"error": f"没有找到类别 {category} 的RSS源"}
            
            all_articles = []
            
            # 从多个RSS源获取新闻
            for feed_url in feeds:
                try:
                    response = requests.get(
                        feed_url,
                        timeout=8,
                        headers={
                            "User-Agent": (
                                "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
                                "AppleWebKit/537.36"
                            )
                        },
                    )
                    response.raise_for_status()
                    feed = feedparser.parse(response.content)
                    
                    if feed.bozo and feed.bozo_exception:
                        logger.warning(f"RSS解析警告: {feed_url} - {feed.bozo_exception}")
                        # 继续尝试其他源
                        continue
                    
                    # 如果没有条目，跳过
                    if not feed.entries:
                        logger.warning(f"RSS源没有条目: {feed_url}")
                        continue
                    
                    for entry in feed.entries:
                        # 根据类别过滤（简单关键词匹配）
                        title = entry.get("title", "")
                        summary = entry.get("summary", entry.get("description", ""))
                        
                        # 对于科技类别，如果RSS源本身就是科技类，则直接使用
                        # 简单的类别匹配
                        if category == "general" or self._matches_category(title, category):
                            # 清理HTML标签
                            description = summary[:200] if summary else ""
                            if description:
                                # 简单清理HTML标签
                                description = html.unescape(description)
                                description = re.sub(r'<[^>]+>', '', description)
                            
                            all_articles.append({
                                "title": title,
                                "description": description,
                                "url": entry.get("link", ""),
                                "published_at": entry.get("published", entry.get("updated", "")),
                                "source": feed.feed.get("title", "RSS Feed")
                            })
                            
                            if len(all_articles) >= count:
                                break
                    
                    if len(all_articles) >= count:
                        break
                        
                except Exception as e:
                    logger.warning(f"解析RSS源失败 {feed_url}: {e}")
                    continue
            
            if not all_articles:
                return {"error": "未能从RSS源获取新闻"}
            
            return {
                "category": category,
                "count": len(all_articles),
                "articles": all_articles[:count],
                "source": "RSS Feeds"
            }
        
        except Exception as e:
            logger.error(f"RSS查询异常: {e}")
            return {"error": f"RSS查询失败: {str(e)}"}
    
    def _matches_category(self, text: str, category: str) -> bool:
        """简单判断文本是否匹配类别"""
        text_lower = text.lower()
        
        category_keywords = {
            "technology": [
                "科技", "技术", "人工智能", "芯片", "手机", "电脑", "软件",
                "硬件", "数码", "机器人", "汽车", "新能源", "互联网", "通信",
            ],
            "health": [
                "健康", "医疗", "医学", "保健", "疾病", "睡眠", "心理",
                "营养", "药物", "医院", "医生",
            ],
            "entertainment": [
                "娱乐", "电影", "影视", "电视剧", "剧集", "综艺", "音乐",
                "歌手", "演员", "导演", "票房", "动漫", "游戏",
                "预告片", "明星", "演唱会", "赛车", "ps5", "xbox", "switch",
            ],
            "science": [
                "科学", "研究", "发现", "天文", "物理", "化学", "生物",
                "航天", "太空", "实验", "考古",
            ],
            "general": []  # 综合类别匹配所有
        }
        
        if category == "general":
            return True
        
        keywords = category_keywords.get(category, [])
        if any(keyword in text_lower for keyword in keywords):
            return True

        english_keywords = {
            "technology": ["technology", "software", "hardware", "computer", "digital"],
            "health": ["health", "medical", "medicine", "wellness", "healthcare"],
            "entertainment": [
                "entertainment", "movie", "film", "music", "celebrity",
                "game", "gaming", "concert",
            ],
            "science": ["science", "research", "discovery", "scientific"],
        }.get(category, [])
        return any(
            re.search(rf"\b{re.escape(keyword)}\b", text_lower)
            for keyword in english_keywords
        )
