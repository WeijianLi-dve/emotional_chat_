import React from 'react';
import ReactDOM from 'react-dom/client';
import { ConfigProvider, App as AntApp } from 'antd';
import zhCN from 'antd/locale/zh_CN';
import dayjs from 'dayjs';
import 'dayjs/locale/zh-cn';
import 'antd/dist/reset.css';
import './styles.css';
import { AuthProvider } from './auth/AuthContext';
import { App } from './App';

dayjs.locale('zh-cn');

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ConfigProvider
      locale={zhCN}
      theme={{
        token: {
          colorPrimary: '#0f766e',
          colorInfo: '#0e7490',
          colorSuccess: '#15803d',
          colorWarning: '#b56b3f',
          colorError: '#b42318',
          colorBgLayout: '#eef5f1',
          colorBgContainer: '#ffffff',
          colorBorderSecondary: '#dce8e2',
          colorText: '#18332d',
          colorTextSecondary: '#647a72',
          borderRadius: 12,
          borderRadiusLG: 18,
          controlHeight: 40,
          fontFamily: '"Avenir Next", "PingFang SC", "Microsoft YaHei", sans-serif',
        },
        components: {
          Layout: {
            bodyBg: '#eef5f1',
            siderBg: '#102821',
            headerBg: 'rgba(255,255,255,.92)',
          },
          Menu: {
            darkItemBg: '#102821',
            darkSubMenuItemBg: '#102821',
            darkItemSelectedBg: '#0f766e',
            darkItemColor: '#9ab3aa',
            darkItemSelectedColor: '#ffffff',
          },
          Card: {
            borderRadiusLG: 18,
            headerFontSize: 16,
          },
          Button: {
            borderRadius: 10,
            controlHeight: 38,
          },
          Table: {
            headerBg: '#f3f8f5',
            headerColor: '#647a72',
            borderColor: '#e8f1ed',
            rowHoverBg: '#f0faf6',
          },
          Tabs: {
            titleFontSize: 14,
            horizontalItemPadding: '12px 0',
          },
        },
      }}
    >
      <AntApp>
        <AuthProvider>
          <App />
        </AuthProvider>
      </AntApp>
    </ConfigProvider>
  </React.StrictMode>
);
