import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    host: '127.0.0.1',
    port: 5173,
    strictPort: true,
    // The API checks the Origin header, so the dev proxy keeps the browser's own Host.
    proxy: {
      '/api': {
        target: 'http://127.0.0.1:8787',
        changeOrigin: false,
        // When the API server stops in the middle of an answer, such as the event stream,
        // the browser's side is dropped too, so it notices and connects again.
        configure: (proxy) => {
          proxy.on('proxyRes', (upstream, _request, response) => {
            upstream.on('close', () => upstream.complete || response.destroy());
          });
        },
      },
    },
  },
});
