import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

export default defineConfig({
  plugins: [react()],
  server: {
    port: 3000,
    host: true,
    proxy: {
      '/api/indexer-proxy': {
        target: 'https://explorer.ritualfoundation.org',
        changeOrigin: true,
        secure: false
      }
    }
  }
});
