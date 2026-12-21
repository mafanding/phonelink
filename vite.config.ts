import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// 开发代理目标端口需与 config.yaml 的 server.port 一致
const serverPort = process.env.PHONELINK_PORT || '8080';

export default defineConfig({
  plugins: [react()],
  build: {
    target: 'chrome97',
    outDir: 'dist',
    emptyOutDir: true,
  },
  server: {
    host: '0.0.0.0',
    port: 5174,
    proxy: {
      '/api': `http://127.0.0.1:${serverPort}`,
      '/health': `http://127.0.0.1:${serverPort}`,
      '/ws': {
        target: `ws://127.0.0.1:${serverPort}`,
        ws: true,
      },
    },
  },
});
