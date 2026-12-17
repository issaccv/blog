# issacc Blog

个人技术博客源码，基于 Astro 构建，部署地址为 <https://www.issacc.top>。

## 环境要求

- Node.js >= 22.23.4

## 常用命令

安装依赖：

```bash
npm install
```

| 命令 | 说明 |
| --- | --- |
| `npm run dev` | 生成字体子集并启动本地开发服务器（默认地址 `http://localhost:1234`） |
| `npm run build` | 生成字体子集、执行类型检查并构建静态站点至 `dist/` |
| `npm run preview` | 本地预览 `dist/` 构建产物 |
| `npm run split-fonts` | 单独执行中文字体分片脚本 |
| `npm run check` | 执行代码格式、Lint 与 Astro 类型检查 |
| `npm run test:integration` | 执行集成测试 |
| `npm run format` | 使用 Biome 格式化代码 |
| `npm run format:check` | 检查代码格式 |
