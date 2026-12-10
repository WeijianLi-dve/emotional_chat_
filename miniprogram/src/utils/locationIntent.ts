import type { CurrentCoordinates } from '../types/api'

export type { CurrentCoordinates }

const LOCAL_LOCATION_QUERY =
  /(我这里|我这边|这里|这边|当前位置|现在的?位置|我在哪|附近|本地)/
const WEATHER_TERM =
  /(天气|气温|温度|下雨|降雨|下雪|冷不冷|热不热|带伞)/
const MAJOR_CITIES = [
  '北京',
  '上海',
  '天津',
  '重庆',
  '成都',
  '广州',
  '深圳',
  '杭州',
  '南京',
  '武汉',
  '西安',
  '苏州',
  '长沙',
  '郑州',
  '济南',
  '青岛',
  '厦门',
  '福州',
  '昆明',
  '贵阳',
  '南宁',
  '海口',
  '合肥',
  '南昌',
  '沈阳',
  '大连',
  '长春',
  '哈尔滨',
  '石家庄',
  '太原',
  '兰州',
  '西宁',
  '银川',
  '乌鲁木齐',
  '拉萨',
  '呼和浩特'
]

function hasExplicitCity(message: string): boolean {
  if (MAJOR_CITIES.some((city) => message.includes(city))) {
    return true
  }
  return /([\u4e00-\u9fa5]{2,8}(?:市|区|县))(?:今天|明天|后天|现在|当前|的)*天气/.test(
    message
  )
}

export function requiresCurrentLocation(message: string): boolean {
  const text = message.trim()
  if (!text) {
    return false
  }
  return (
    /(我在哪|我现在的位置|当前位置|所在位置)/.test(text) ||
    (LOCAL_LOCATION_QUERY.test(text) &&
      /(天气|气温|温度|下雨|降雨|下雪)/.test(text)) ||
    (WEATHER_TERM.test(text) && !hasExplicitCity(text))
  )
}
