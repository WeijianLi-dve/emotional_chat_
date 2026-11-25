const LOCAL_LOCATION_QUERY =
  /(我这里|我这边|这里|这边|当前位置|现在的?位置|我在哪|附近|本地)/;
const WEATHER_QUERY =
  /(天气.*(如何|怎么样|好吗|情况|多少|几度|冷不冷|热不热|下雨|带伞|穿什么)|(今天|明天|后天|现在|当前).{0,6}天气|天气预报)/;
const TIME_OR_LOCAL_WORD =
  /^(今天|明天|后天|现在|当前|这里|这边|我这里|我这边|我|我们|本地|附近)$/;

const hasExplicitCity = (text) => {
  const match = text.match(
    /([\u4e00-\u9fa5]{2,10}?)(?:今天|明天|后天|现在|当前|的)*天气/
  );
  if (!match) return false;
  const candidate = match[1]
    .replace(/^(今天|明天|后天|现在|当前)/, '')
    .replace(/(今天|明天|后天|现在|当前)$/, '');
  return Boolean(candidate && !TIME_OR_LOCAL_WORD.test(candidate));
};

export const requiresCurrentLocation = (message = '') => {
  const text = message.trim();
  if (!text) return false;
  return (
    /(我在哪|我现在的位置|当前位置|所在位置)/.test(text) ||
    (LOCAL_LOCATION_QUERY.test(text) && /(天气|气温|温度|下雨|降雨|下雪)/.test(text)) ||
    (WEATHER_QUERY.test(text) && !hasExplicitCity(text))
  );
};

export const requestBrowserLocation = () =>
  new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('GEOLOCATION_UNAVAILABLE'));
      return;
    }
    if (!window.isSecureContext) {
      reject(new Error('INSECURE_CONTEXT'));
      return;
    }

    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        resolve({
          latitude: Number(coords.latitude.toFixed(6)),
          longitude: Number(coords.longitude.toFixed(6)),
        });
      },
      (error) => {
        reject(new Error(error.code === 1 ? 'PERMISSION_DENIED' : 'LOCATION_FAILED'));
      },
      {
        enableHighAccuracy: false,
        timeout: 10000,
        maximumAge: 0,
      }
    );
  });
