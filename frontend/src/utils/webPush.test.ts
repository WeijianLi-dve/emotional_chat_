import ChatAPI from '../services/ChatAPI';
import { enableWebPush } from './webPush';

jest.mock('../services/ChatAPI', () => ({
  getPushConfig: jest.fn(),
  registerPushSubscription: jest.fn(),
}));

const originalNotification = window.Notification;
const originalPushManager = window.PushManager;
const originalServiceWorker = navigator.serviceWorker;

afterEach(() => {
  jest.useRealTimers();
  Object.defineProperty(window, 'Notification', {
    configurable: true,
    value: originalNotification,
  });
  Object.defineProperty(window, 'PushManager', {
    configurable: true,
    value: originalPushManager,
  });
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: originalServiceWorker,
  });
  Object.defineProperty(window, 'isSecureContext', {
    configurable: true,
    value: true,
  });
});

beforeEach(() => {
  jest.clearAllMocks();
  Object.defineProperty(window, 'isSecureContext', {
    configurable: true,
    value: true,
  });
  Object.defineProperty(window, 'PushManager', {
    configurable: true,
    value: function PushManager() {},
  });
  Object.defineProperty(navigator, 'serviceWorker', {
    configurable: true,
    value: {},
  });
});

test('requests permission before loading server push config', async () => {
  const requestPermission = jest.fn().mockResolvedValue('denied');
  Object.defineProperty(window, 'Notification', {
    configurable: true,
    value: {
      permission: 'default',
      requestPermission,
    },
  });

  await expect(enableWebPush()).rejects.toThrow('权限未开启');
  expect(requestPermission).toHaveBeenCalledTimes(1);
  expect(ChatAPI.getPushConfig).not.toHaveBeenCalled();
});

test('returns a clear error when the permission prompt never resolves', async () => {
  jest.useFakeTimers();
  Object.defineProperty(window, 'Notification', {
    configurable: true,
    value: {
      permission: 'default',
      requestPermission: jest.fn(() => new Promise(() => {})),
    },
  });

  const pending = enableWebPush();
  const assertion = expect(pending).rejects.toThrow('等待浏览器通知权限超时');
  jest.advanceTimersByTime(30000);
  await assertion;
});
