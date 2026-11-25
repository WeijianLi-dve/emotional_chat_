import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath, URL } from 'node:url';

export default defineConfig(({ command, mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const configuredApiUrl =
    process.env.VITE_API_URL ||
    env.VITE_API_URL ||
    process.env.REACT_APP_API_URL ||
    env.REACT_APP_API_URL;
  // 开发环境统一走 Vite 同源代理，内网穿透时浏览器不会请求客户端自己的 localhost。
  const devApiUrl =
    process.env.VITE_DEV_API_URL ||
    env.VITE_DEV_API_URL ||
    '/api';
  const apiUrl =
    command === 'serve'
      ? devApiUrl
      : configuredApiUrl || '/api';
  const host = process.env.HOST || env.HOST || '127.0.0.1';
  const port = Number(process.env.PORT || env.PORT || 3000);
  const proxyTarget =
    process.env.VITE_API_PROXY_TARGET ||
    env.VITE_API_PROXY_TARGET ||
    'http://127.0.0.1:8000';
  const allowedHosts = (
    process.env.VITE_ALLOWED_HOSTS ||
    env.VITE_ALLOWED_HOSTS ||
    'belkin-heather-climbing-ccd.trycloudflare.com,.trycloudflare.com'
  )
    .split(',')
    .map((item) => item.trim())
    .filter(Boolean);
  const legacyProcessEnvPlugin = {
    name: 'legacy-create-react-app-env',
    enforce: 'pre' as const,
    transform(code: string, id: string) {
      if (!id.includes('/src/')) return null;
      if (!code.includes('process.env.REACT_APP_API_URL')) return null;
      return {
        code: code.replaceAll(
          'process.env.REACT_APP_API_URL',
          JSON.stringify(apiUrl),
        ),
        map: null,
      };
    },
  };

  return {
    plugins: [
      react({
        include: /src\/.*\.(?:js|jsx|ts|tsx)$/,
      }),
      legacyProcessEnvPlugin,
      tailwindcss(),
    ],
    define: {
      'process.env.NODE_ENV': JSON.stringify(mode),
      'process.env.REACT_APP_API_URL': JSON.stringify(apiUrl),
    },
    resolve: {
      alias: {
        '@': fileURLToPath(new URL('./src', import.meta.url)),
      },
    },
    server: {
      host,
      port,
      strictPort: true,
      allowedHosts,
      proxy: {
        '/api': {
          target: proxyTarget,
          changeOrigin: true,
          secure: false,
          rewrite: (path) => path.replace(/^\/api/, ''),
        },
        '/uploads': {
          target: proxyTarget,
          changeOrigin: true,
          secure: false,
        },
      },
    },
    preview: {
      host,
      port: 4173,
      allowedHosts,
      proxy: {
        '/api': {
          target: proxyTarget,
          changeOrigin: true,
          secure: false,
          rewrite: (path) => path.replace(/^\/api/, ''),
        },
        '/uploads': {
          target: proxyTarget,
          changeOrigin: true,
          secure: false,
        },
      },
    },
    build: {
      outDir: 'build',
      sourcemap: false,
      rollupOptions: {
        output: {
          manualChunks(id) {
            if (!id.includes('node_modules')) return undefined;
            if (
              id.includes('/antd/') ||
              id.includes('/@ant-design/') ||
              id.includes('/@rc-component/') ||
              id.includes('/rc-') ||
              id.includes('/dayjs/')
            ) {
              return 'antd-vendor';
            }
            if (
              id.includes('/react/') ||
              id.includes('/react-dom/') ||
              id.includes('/react-router') ||
              id.includes('/scheduler/')
            ) {
              return 'react-vendor';
            }
            if (
              id.includes('/styled-components/') ||
              id.includes('/framer-motion/') ||
              id.includes('/lucide-react/')
            ) {
              return 'ui-vendor';
            }
            if (
              id.includes('/react-markdown/') ||
              id.includes('/remark-') ||
              id.includes('/micromark') ||
              id.includes('/mdast-') ||
              id.includes('/hast-') ||
              id.includes('/unified/')
            ) {
              return 'markdown-vendor';
            }
            if (
              id.includes('/axios/') ||
              id.includes('/follow-redirects/') ||
              id.includes('/proxy-from-env/')
            ) {
              return 'http-vendor';
            }
            return undefined;
          },
        },
      },
    },
  };
});
