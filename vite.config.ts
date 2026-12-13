import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import { siteVersion } from './src/siteVersion';

export default defineConfig({
  plugins: [react(), {
    name: 'site-version',
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: 'site-version.json', source: JSON.stringify({ version: siteVersion }) });
    },
  }],
  base: "/",
  server: { headers: { 'Referrer-Policy': 'no-referrer' } },
  preview: { headers: { 'Referrer-Policy': 'no-referrer' } },
});
