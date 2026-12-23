import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';
import svgr from 'vite-plugin-svgr';
import { fileURLToPath } from 'node:url';
import { execSync } from 'node:child_process';

// A stamp the user can read off the screen and quote back: the commit the build came from and when it
// was built. It changes on every deploy, so "which build are you running" is a question with an answer.
function buildStamp(): string {
  let commit = 'dev';
  try {
    commit = execSync('git rev-parse --short HEAD', { encoding: 'utf8' }).trim();
  } catch {
    commit = process.env.GITHUB_SHA ? process.env.GITHUB_SHA.slice(0, 7) : 'dev';
  }
  const at = new Date();
  const day = at.getDate().toString().padStart(2, '0');
  const month = at.toLocaleString('en-GB', { month: 'short' });
  const hh = at.getHours().toString().padStart(2, '0');
  const mm = at.getMinutes().toString().padStart(2, '0');
  return `v ${commit} \u00b7 ${day} ${month} ${hh}:${mm}`;
}

export default defineConfig({
  base: '/smart-home-automation/',
  define: {
    __BUILD_STAMP__: JSON.stringify(buildStamp()),
  },
  plugins: [
    react(),
    svgr({
      svgrOptions: {
        icon: true,
        exportType: 'named',
        namedExport: 'ReactComponent',
      },
    }),
  ],
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
    },
    dedupe: ['react', 'react-dom'],
  },
});