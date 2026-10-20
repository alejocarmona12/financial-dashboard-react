import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react-swc'

// https://vite.dev/config/
export default defineConfig({
  plugins: [react()],
  server: {
    // En desarrollo, el frontend llama a /api en su mismo origen y Vite lo
    // reenvía al backend local. Evita CORS y funciona en cualquier navegador.
    proxy: {
      '/api': 'http://localhost:4000',
    },
  },
})
