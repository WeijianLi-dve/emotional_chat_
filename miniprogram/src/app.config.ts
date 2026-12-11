export default defineAppConfig({
  pages: [
    'pages/chat/index',
    'pages/emotion/index',
    'pages/profile/index',
    'pages/login/index',
    'pages/webview/index',
  ],
  subpackages: [
    {
      root: 'subpackages/personal',
      name: 'personal',
      pages: [
        'sessions/index',
        'preferences/index',
        'memory/index',
        'favorites/index',
        'care/index',
        'safety-plan/index',
        'settings/index',
        'growth-plans/index',
        'password-reset/index',
        'app-lock/index',
        'security/index',
        'data-privacy/index'
      ]
    }
  ],
  window: {
    backgroundTextStyle: 'light',
    backgroundColor: '#EFF5F2',
    navigationBarBackgroundColor: '#EFF5F2',
    navigationBarTitleText: '心屿',
    navigationBarTextStyle: 'black'
  },
  tabBar: {
    color: '#6B817B',
    selectedColor: '#173632',
    backgroundColor: '#F7FAF8',
    borderStyle: 'white',
    list: [
      {
        pagePath: 'pages/chat/index',
        text: '聊天',
        iconPath: 'assets/tabbar/chat.png',
        selectedIconPath: 'assets/tabbar/chat-active.png'
      },
      {
        pagePath: 'pages/emotion/index',
        text: '情绪',
        iconPath: 'assets/tabbar/emotion.png',
        selectedIconPath: 'assets/tabbar/emotion-active.png'
      },
      {
        pagePath: 'pages/profile/index',
        text: '我的',
        iconPath: 'assets/tabbar/profile.png',
        selectedIconPath: 'assets/tabbar/profile-active.png'
      }
    ]
  },
  networkTimeout: {
    request: 60000,
    connectSocket: 60000,
    uploadFile: 60000,
    downloadFile: 60000
  },
  permission: {
    'scope.userLocation': {
      desc: '用于查询你所在位置的实时天气'
    }
  },
  requiredPrivateInfos: ['getLocation']
})
