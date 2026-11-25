# 心屿用户前端

用户端已从 Create React App 迁移到 Vite，并启用 TypeScript、Tailwind CSS 和 Ant Design。

## 开发

```bash
npm install
npm run dev
```

默认地址：<http://127.0.0.1:3000>

## 检查与构建

```bash
npm run typecheck
npm test -- --watchAll=false
npm run build
npm run preview
```

生产构建输出到 `build/`。

## 技术约定

- TypeScript 入口与新增代码使用 `.ts` / `.tsx`。
- `src/` 下全部业务源码、组件和测试均已迁移为 `.ts` / `.tsx`，构建不再启用 `allowJs`。
- Tailwind CSS 通过 `@tailwindcss/vite` 接入，全局入口为 `src/index.css`。
- Ant Design 通过 `src/providers/AntdProvider.tsx` 与现有深浅色、语言上下文联动。
- API 地址优先读取 `VITE_API_URL`，同时兼容旧的 `REACT_APP_API_URL`。
- 现有 Jest 测试暂时由 `react-scripts test` 运行，后续可单独迁移到 Vitest。
