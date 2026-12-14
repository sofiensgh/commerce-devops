import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// En développement (npm run dev), Vite redirige /api vers l'API Express locale :
// le navigateur ne fait que des requêtes same-origin, donc pas de souci CORS.
// En production, c'est Nginx (docker-compose) ou l'Ingress (Kubernetes) qui route /api.
export default defineConfig({
  plugins: [react()],
  server: {
    port: 5173,
    proxy: {
      '/api': { target: process.env.VITE_PROXY_TARGET || 'http://localhost:3000', changeOrigin: true },
    },
  },
  test: {
    environment: 'node',
  },
});
