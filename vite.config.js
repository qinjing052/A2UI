import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";

// 文件作用：
// 开发环境配置。这里不再做前端 mock 编排，而是把 /api 统一代理到真实后端编排服务（3000）。

export default defineConfig({
  plugins: [react()],
  server: {
    host: "0.0.0.0",
    port: 5174,
    proxy: {
      "/api": {
        target: "http://127.0.0.1:3000",
        changeOrigin: true,
      },
      "/healthz": {
        target: "http://127.0.0.1:3000",
        changeOrigin: true,
      },
    },
  },
});
