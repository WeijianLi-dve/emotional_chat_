import type { ReactNode } from 'react';
import { App as AntApp, ConfigProvider, theme as antdTheme } from 'antd';
import enUS from 'antd/locale/en_US';
import zhCN from 'antd/locale/zh_CN';
import { useLocale } from '../contexts/LocaleContext';
import { useTheme } from '../contexts/ThemeContext';

type AntdProviderProps = {
  children: ReactNode;
};

export default function AntdProvider({ children }: AntdProviderProps) {
  const { locale } = useLocale();
  const { theme } = useTheme();
  const isDark = theme === 'dark';

  return (
    <ConfigProvider
      locale={locale === 'en' ? enUS : zhCN}
      componentSize="middle"
      theme={{
        algorithm: isDark
          ? antdTheme.darkAlgorithm
          : antdTheme.defaultAlgorithm,
        cssVar: true,
        token: {
          colorPrimary: isDark ? '#70cbbb' : '#23776f',
          colorInfo: isDark ? '#70cbbb' : '#23776f',
          colorBgBase: isDark ? '#0b1517' : '#eaf1ef',
          colorBgContainer: isDark ? '#111e20' : '#fbfdfc',
          colorBgElevated: isDark ? '#172628' : '#fbfdfc',
          colorText: isDark ? '#eaf3f0' : '#15272b',
          colorTextSecondary: isDark ? '#a4b8b4' : '#53686c',
          colorBorder: isDark ? '#294043' : '#d7e2de',
          borderRadius: 9,
          fontFamily: 'inherit',
        },
      }}
    >
      <AntApp>
        <div className="contents">{children}</div>
      </AntApp>
    </ConfigProvider>
  );
}
