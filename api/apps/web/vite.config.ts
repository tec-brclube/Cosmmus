import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    // 5174: a 5173 costuma estar com o ERP. PORT vem do preview do Claude Code.
    port: Number(process.env.PORT) || 5174,
    strictPort: true,
    proxy: {
      // Mesmo arranjo do ERP: a tela chama /api/... e o Vite repassa para a API.
      '/api': {
        target: process.env.API_PROXY_TARGET ?? 'http://localhost:3333',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, ''),
      },
    },
  },
});
