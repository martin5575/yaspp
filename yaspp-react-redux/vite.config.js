import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'

export default defineConfig({
  // Relative asset paths: the app is served from /yaspp-react-redux/build/ on GitHub Pages
  base: './',
  plugins: [react()],
  envPrefix: ['VITE_', 'REACT_APP_'],
  build: {
    outDir: 'build',
  },
  worker: {
    format: 'es',
  },
  test: {
    globals: true,
    environment: 'node',
    include: ['src/**/*.spec.{ts,tsx}', 'scripts/**/*.spec.ts'],
    // npm run test:coverage – model core must stay at ≥ 90 % (zielbild-v2.md §6)
    coverage: {
      provider: 'v8',
      include: ['src/model/**/*.ts'],
      reporter: ['text-summary'],
      thresholds: { lines: 90, statements: 90, functions: 90 },
    },
  },
})
