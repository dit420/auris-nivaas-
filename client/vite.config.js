import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { nodePolyfills } from 'vite-plugin-node-polyfills';

export default defineConfig({
  plugins: [
    react(),
    nodePolyfills({
      include: ['events', 'util', 'stream', 'buffer'],
      globals: { Buffer: true, global: true, process: true },
    }),
  ],
  define: {
    // global is implicitly handled by the plugin, but keeping it as a fallback
    global: 'globalThis',
  },
  server: {
    port: 5173,
    open: true,
  },
});
