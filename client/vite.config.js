import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

// In development the screens run on port 5173 and pass /api calls to the server on port 4000.
export default defineConfig({
  plugins: [react()],
  server: { proxy: { '/api': 'http://localhost:4000' } },
});
