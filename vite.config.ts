import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  base: './',
  build: {
    target: 'chrome110',
    modulePreload: false,
    rollupOptions: {
      input: { devtools: 'devtools.html', panel: 'panel.html' },
    },
  },
  test: {
    pool: 'threads',
    include: process.argv.includes('tests/comparison.bench.ts')
      ? ['tests/comparison.bench.ts']
      : process.argv.includes('tests/benchmark.ts')
        ? ['tests/benchmark.ts']
        : ['tests/**/*.test.{ts,tsx}'],
  },
});
