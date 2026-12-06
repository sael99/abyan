import path from 'node:path';
import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';

export default defineConfig({
  root: import.meta.dirname,
  plugins: [react(), tailwindcss()],
  server: {
    host: '127.0.0.1',
    port: 5174,
    strictPort: true,
    fs: { allow: [import.meta.dirname, path.resolve(import.meta.dirname, '../shared'), path.resolve(import.meta.dirname, '../src'), path.resolve(import.meta.dirname, '../node_modules')] },
    proxy: {
      '^/api/(citizen/(submit|track|supplement|feedback|options|files|files/[^/]+/download)|offices|public/(bulletins|homepage|homepage/images/[^/]+|portal-content|articles/[^/]+/images/[^/]+)|verify/[^/]+)$': 'http://127.0.0.1:3000',
    },
  },
});
