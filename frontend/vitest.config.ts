import { fileURLToPath } from 'node:url'
import { defineConfig, mergeConfig } from 'vitest/config'
import viteConfig from './vite.config.ts'

// Separate from vite.config.ts so build tweaks (aliases, plugins) are inherited
// without the test setup leaking into the production bundle config.
//
// The Toyota TPS pipeline runs `npm test -- --coverage ...` in this folder and
// feeds the LCOV report to SonarCloud, which scans from the repository root.
// The test root is therefore the repo root, so LCOV paths come out as
// `frontend/src/...` and resolve in Sonar. `npm run coverage` does the same locally.
export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      root: fileURLToPath(new URL('..', import.meta.url)),
      environment: 'jsdom',
      include: ['frontend/src/**/*.test.{ts,tsx}'],
      restoreMocks: true,
      coverage: {
        provider: 'v8',
        include: ['frontend/src/**/*.{ts,tsx}'],
        reporter: ['text-summary', 'lcov'],
        reportsDirectory: 'frontend/coverage',
      },
    },
  }),
)
