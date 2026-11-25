import ChatAPI from '../services/ChatAPI';

const SUBSCRIPTION_ID_KEY = 'emotional_chat_push_subscription_id';
const PERMISSION_TIMEOUT_MS = 30000;
const OPERATION_TIMEOUT_MS = 15000;

type PushConfig = {
  enabled: boolean;
  public_key?: string;
  [key: string]: any;
};

type PushSubscriptionResult = {
  subscription_id: string;
  [key: string]: any;
};

const withTimeout = <T>(
  promise: Promise<T> | T,
  timeoutMs: number,
  message: string,
): Promise<T> =>
  new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(
      () => reject(new Error(message)),
      timeoutMs
    );
    Promise.resolve(promise)
      .then((value) => {
        window.clearTimeout(timer);
        resolve(value);
      })
      .catch((error) => {
        window.clearTimeout(timer);
        reject(error);
      });
  });

const urlBase64ToUint8Array = (value: string) => {
  const padding = '='.repeat((4 - (value.length % 4)) % 4);
  const base64 = (value + padding).replace(/-/g, '+').replace(/_/g, '/');
  const decoded = window.atob(base64);
  return Uint8Array.from(decoded, (character) => character.charCodeAt(0));
};

export const pushIsSupported = () =>
  'serviceWorker' in navigator &&
  'PushManager' in window &&
  'Notification' in window;

export const getPushState = async () => {
  const config = await withTimeout<PushConfig>(
    ChatAPI.getPushConfig(),
    OPERATION_TIMEOUT_MS,
    '读取浏览器通知配置超时。'
  );
  if (!pushIsSupported()) {
    return {
      ...config,
      supported: false,
      subscribed: false,
      permission: 'unsupported',
    };
  }
  const registration = await withTimeout(
    navigator.serviceWorker.getRegistration('/'),
    OPERATION_TIMEOUT_MS,
    '读取 Service Worker 超时。'
  );
  const subscription: PushSubscription | null = registration
    ? await withTimeout(
      registration.pushManager.getSubscription(),
      OPERATION_TIMEOUT_MS,
      '读取浏览器推送订阅超时。'
    )
    : null;
  return {
    ...config,
    supported: true,
    subscribed: Boolean(subscription),
    permission: Notification.permission,
  };
};

export const enableWebPush = async () => {
  if (!pushIsSupported()) {
    throw new Error('当前浏览器不支持 Web Push。');
  }
  if (!window.isSecureContext) {
    throw new Error('系统通知需要 HTTPS 或 localhost 安全环境。');
  }
  if (Notification.permission === 'denied') {
    throw new Error('浏览器已禁止通知，请先在站点设置中允许通知。');
  }

  // Request permission before any network await so the click still counts
  // as a user activation in browsers that enforce transient activation.
  const permissionPromise =
    Notification.permission === 'granted'
      ? Promise.resolve('granted')
      : Notification.requestPermission();
  const permission = await withTimeout(
    permissionPromise,
    PERMISSION_TIMEOUT_MS,
    '等待浏览器通知权限超时，请检查站点权限。'
  );
  if (permission !== 'granted') {
    throw new Error('浏览器通知权限未开启。');
  }

  const config = await withTimeout<PushConfig>(
    ChatAPI.getPushConfig(),
    OPERATION_TIMEOUT_MS,
    '读取推送配置超时。'
  );
  if (!config.enabled || !config.public_key) {
    throw new Error('服务端尚未配置 Web Push VAPID 密钥。');
  }

  const registration = await withTimeout(
    navigator.serviceWorker.register('/service-worker.js'),
    OPERATION_TIMEOUT_MS,
    'Service Worker 注册超时。'
  );
  await withTimeout(
    navigator.serviceWorker.ready,
    OPERATION_TIMEOUT_MS,
    '等待 Service Worker 激活超时。'
  );
  const existing = await withTimeout<PushSubscription | null>(
    registration.pushManager.getSubscription(),
    OPERATION_TIMEOUT_MS,
    '读取现有推送订阅超时。'
  );
  const subscription: PushSubscription =
    existing ||
    (await withTimeout(
      registration.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(config.public_key),
      }),
      30000,
      '浏览器推送服务建立订阅超时，请检查网络后重试。'
    ));
  const json = subscription.toJSON();
  const result = await withTimeout<PushSubscriptionResult>(
    ChatAPI.registerPushSubscription({
      endpoint: subscription.endpoint,
      p256dh: json.keys?.p256dh || '',
      auth: json.keys?.auth || '',
      user_agent: navigator.userAgent,
    }),
    OPERATION_TIMEOUT_MS,
    '保存推送订阅超时。'
  );
  localStorage.setItem(SUBSCRIPTION_ID_KEY, result.subscription_id);
  return result;
};

export const disableWebPush = async () => {
  if (!('serviceWorker' in navigator)) return { disabled: true };
  const registration = await withTimeout(
    navigator.serviceWorker.getRegistration('/'),
    OPERATION_TIMEOUT_MS,
    '读取 Service Worker 超时。'
  );
  const subscription: PushSubscription | null = registration
    ? await withTimeout(
      registration.pushManager.getSubscription(),
      OPERATION_TIMEOUT_MS,
      '读取浏览器推送订阅超时。'
    )
    : null;
  const storedId = localStorage.getItem(SUBSCRIPTION_ID_KEY);
  if (storedId) {
    try {
      await withTimeout(
        ChatAPI.deletePushSubscription(storedId),
        OPERATION_TIMEOUT_MS,
        '删除服务端推送订阅超时。'
      );
    } catch {
      // A stale local subscription id should not block unsubscribe.
    }
    localStorage.removeItem(SUBSCRIPTION_ID_KEY);
  }
  if (subscription) {
    await withTimeout(
      subscription.unsubscribe(),
      OPERATION_TIMEOUT_MS,
      '关闭浏览器推送订阅超时。'
    );
  }
  return { disabled: true };
};

export const clearStoredPushSubscription = () => {
  localStorage.removeItem(SUBSCRIPTION_ID_KEY);
};
