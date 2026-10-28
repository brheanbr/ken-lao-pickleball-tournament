import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { cloudflare } from '@cloudflare/vite-plugin';

// The Cloudflare plugin runs the Worker and its Durable Object inside
// `npm run dev`, and builds them alongside the app.
export default defineConfig({
  plugins: [react(), cloudflare()],
});
