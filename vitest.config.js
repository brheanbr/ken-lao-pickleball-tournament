import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';

// Tests run without the Cloudflare plugin: the Worker logic under test is plain
// JavaScript, and the app is tested against a local reducer.
export default defineConfig({
  plugins: [react()],
});
