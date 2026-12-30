import http from 'node:http';
import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';

// Hindari stale keep-alive socket antara Node http-proxy dan Bun.serve (mencegah ECONNRESET / ERR_NGROK_3004)
const backendProxyAgent = new http.Agent({ keepAlive: false });

function createBackendProxy() {
  return {
    target: 'http://127.0.0.1:3001',
    changeOrigin: true,
    xfwd: true,
    agent: backendProxyAgent,
    configure(proxy: any) {
      proxy.on('error', (err: any, _req: any, res: any) => {
        console.warn('[Vite Proxy] Upstream backend error:', err?.message || err);
        if (res && !res.headersSent) {
          res.writeHead(502, { 'Content-Type': 'application/json' });
          res.end(
            JSON.stringify({
              success: false,
              error: 'Koneksi ke server backend sedang dimuat ulang. Silakan coba beberapa saat lagi.'
            })
          );
        }
      });
    }
  };
}

export default defineConfig({
  envDir: '../../',
  plugins: [sveltekit()],
  server: {
    host: '0.0.0.0',
    allowedHosts: true,
    port: 5173,
    strictPort: false,
    proxy: {
      '/api': createBackendProxy(),
      '/health': createBackendProxy(),
      '/uploads': createBackendProxy()
    }
  },
  preview: {
    host: '0.0.0.0',
    allowedHosts: true,
    port: 4173,
    strictPort: false,
    proxy: {
      '/api': createBackendProxy(),
      '/health': createBackendProxy(),
      '/uploads': createBackendProxy()
    }
  }
});
