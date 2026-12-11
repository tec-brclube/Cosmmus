import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  // A área administrativa mora em cosmmus.com/admin, e a API em cosmmus.com/api
  // (o mesmo Nginx na VPS). No dev: http://localhost:5174/admin/.
  base: '/admin/',
  server: {
    // 5174: a 5173 costuma estar com o ERP. PORT vem do preview do Claude Code.
    port: Number(process.env.PORT) || 5174,
    strictPort: true,
    proxy: {
      // Mesmo arranjo do Nginx em produção: a tela chama /api/... e o Vite
      // repassa para a API, sem o prefixo.
      '/api': {
        target: process.env.API_PROXY_TARGET ?? 'http://localhost:3333',
        changeOrigin: true,
        rewrite: (path) => path.replace(/^\/api/, ''),
      },
    },
  },
});
