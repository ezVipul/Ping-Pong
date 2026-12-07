import { defineConfig } from 'vite';

const stripImportMapForVite = () => ({
  name: 'strip-importmap-for-vite',
  transformIndexHtml(html) {
    return html.replace(/<script type="importmap">[\s\S]*?<\/script>\s*/i, '');
  },
});

export default defineConfig({
  base: './',
  publicDir: 'public',
  plugins: [stripImportMapForVite()],
  build: {
    outDir: 'dist',
    assetsDir: 'assets',
    sourcemap: false,
    chunkSizeWarningLimit: 900,
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('node_modules/three')) {
            return 'three';
          }
        },
      },
    },
  },
  server: {
    port: 5173,
    open: false,
  },
});
