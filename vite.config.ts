import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import path from 'path';

// Detecta si estamos compilando para Tauri o para web (GitHub Pages)
const isTauri = !!process.env.TAURI_ENV_PLATFORM;

export default defineConfig(({ mode }) => ({
  plugins: [react()],

  // 🔑 GitHub Pages sirve tu repo en una subcarpeta: /todoentalla/
  //    En Tauri (desktop/móvil) servimos desde la raíz.
  base: isTauri ? '/' : '/todoentalla/',

  resolve: {
    alias: {
      '@': path.resolve(__dirname, './src'),
    },
  },

  // Ajustes recomendados para Tauri (no afectan a GitHub Pages)
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    watch: {
      ignored: ['**/src-tauri/**'],
    },
  },
  envPrefix: ['VITE_', 'TAURI_ENV_*'],

  build: {
    target: isTauri ? 'safari13' : 'esnext',
    minify: !process.env.TAURI_ENV_DEBUG ? 'esbuild' : false,
    sourcemap: !!process.env.TAURI_ENV_DEBUG,

    rollupOptions: {
      // 🔑 SOLO marcamos los paquetes de Tauri como externos al compilar
      //    para Tauri. En web deben empaquetarse o el navegador lanzará
      //    el error "Failed to resolve module specifier".
      external: isTauri
        ? [
          '@tauri-apps/api',
          '@tauri-apps/plugin-dialog',
          '@tauri-apps/plugin-fs',
          '@tauri-apps/plugin-shell',
        ]
        : [],

      output: {
        manualChunks: {
          'vendor-react': ['react', 'react-dom'],
          'vendor-charts': ['chart.js', 'react-chartjs-2'],
          'vendor-pdf': ['jspdf', 'html2canvas'],
          'vendor-db': ['dexie'],
          'vendor-icons': ['lucide-react'],
          'vendor-capacitor': [
            '@capacitor/core',
            '@capacitor/filesystem',
            '@capacitor/share',
            '@capacitor-mlkit/barcode-scanning',
          ],
        },
      },
    },
  },
}));