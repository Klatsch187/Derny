import { defineConfig } from 'vitest/config';

export default defineConfig({
  define: { __VERSION__: '"1.9.2"' },
  test: { include: ['tests/unit/**/*.test.ts'], environment: 'node' },
});
