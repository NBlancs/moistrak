import { resolve } from 'node:path';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: {
    alias: {
      '@': resolve(import.meta.dirname, 'src'),
      'react-native': resolve(import.meta.dirname, 'test/mocks/react-native.ts'),
      'expo-secure-store': resolve(import.meta.dirname, 'test/mocks/expo-secure-store.ts'),
    },
  },
  test: {
    include: ['test/**/*.test.ts', 'scripts/tests/**/*.test.mjs'],
  },
});
