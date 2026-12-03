import { defineConfig, mergeConfig } from 'vitest/config'
import viteConfig from './vite.config.ts'

// Separate from vite.config.ts so build tweaks (aliases, plugins) are inherited
// without the test setup leaking into the production bundle config.
// The Toyota TPS pipeline runs `npm test -- --coverage ...` and feeds the LCOV
// report to SonarCloud; `npm run coverage` produces the same report locally.
export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      environment: 'jsdom',
      include: ['src/**/*.test.{ts,tsx}'],
      restoreMocks: true,
      coverage: {
        provider: 'v8',
        include: ['src/**/*.{ts,tsx}'],
        reporter: ['text-summary', 'lcov'],
        reportsDirectory: 'coverage',
      },
    },
  }),
)
