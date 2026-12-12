import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

function devCspPlugin(): Plugin {
  return {
    name: 'r34v-dev-csp',
    apply: 'serve',
    transformIndexHtml(html) {
      return html.replace(
        /<meta\s+http-equiv="Content-Security-Policy"\s+content="[^"]*"\s*\/?>/i,
        '<meta http-equiv="Content-Security-Policy" content="default-src \'self\' capacitor: http://localhost:5175 https://localhost; script-src \'self\' \'unsafe-inline\' http://localhost:5175; style-src \'self\' \'unsafe-inline\' http://localhost:5175; img-src \'self\' data: blob: https: r34v-media: capacitor:; media-src \'self\' blob: https: r34v-media: capacitor:; connect-src \'self\' https://rule34video.com https://*.rule34video.com https://*.boomio-cdn.com ws://localhost:5175 http://localhost:5175 capacitor: https://localhost; font-src \'self\' data:;" />'
      );
    },
  };
}

export default defineConfig({
  plugins: [react(), devCspPlugin()],
  base: './',
  resolve: {
    alias: {
      '@': path.resolve(__dirname, 'src'),
      '@shared': path.resolve(__dirname, 'shared'),
    },
  },
  optimizeDeps: {
    include: ['react', 'react-dom/client', 'lucide-react'],
    exclude: ['cheerio'],
  },
  css: {
    preprocessorOptions: {
      scss: {
        loadPaths: [path.resolve(__dirname, 'src/styles')],
      },
    },
  },
  server: {
    port: 5175,
    strictPort: true,
  },
  build: {
    outDir: 'dist',
    emptyOutDir: true,
  },
});
