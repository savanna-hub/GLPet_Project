import js from '@eslint/js'
import prettier from 'eslint-config-prettier'
import reactHooks from 'eslint-plugin-react-hooks'
import globals from 'globals'
import tseslint from 'typescript-eslint'

export default tseslint.config(
  {
    ignores: [
      '**/node_modules/**',
      '**/dist/**',
      '**/out/**',
      '**/release/**',
      '**/coverage/**',
      '**/.out/**',
      '**/test-results/**',
      '**/playwright-report/**',
    ],
  },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    rules: {
      // 编码规范（实现方案 §3.13）：禁止 any、类型导入显式化
      '@typescript-eslint/no-explicit-any': 'error',
      '@typescript-eslint/consistent-type-imports': 'error',
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      eqeqeq: ['error', 'always'],
    },
  },
  {
    files: [
      'apps/desktop/src/renderer/**/*.{ts,tsx}',
      'apps/web-demo/src/**/*.{ts,tsx}',
      'packages/ui/src/**/*.{ts,tsx}',
    ],
    languageOptions: { globals: { ...globals.browser } },
    ...reactHooks.configs.flat.recommended,
  },
  {
    files: [
      'apps/desktop/src/main/**/*.ts',
      'apps/desktop/src/preload/**/*.ts',
      'apps/server/src/**/*.ts',
      'apps/server/scripts/**/*.mjs',
      'scripts/**/*.ts',
      '*.config.{ts,mjs,js}',
      'apps/*/*.config.ts',
      'apps/*/electron.vite.config.ts',
      'apps/*/vite.config.ts',
      'vitest.config.mts',
    ],
    languageOptions: { globals: { ...globals.node } },
  },
  // 分层依赖硬约束（实现方案 §3.1，CI 用 ESLint 边界规则检查）
  {
    files: ['packages/core/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            { name: 'electron', message: 'packages/core 必须保持零平台依赖（实现方案 §3.1）' },
            { name: 'react', message: 'packages/core 必须保持零平台依赖（实现方案 §3.1）' },
            { name: 'react-dom', message: 'packages/core 必须保持零平台依赖（实现方案 §3.1）' },
            { name: 'fs', message: 'packages/core 必须保持零平台依赖（实现方案 §3.1）' },
          ],
          patterns: ['node:*', '@gulu/ui', '@gulu/ui/*'],
        },
      ],
    },
  },
  {
    files: ['packages/ui/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            { name: 'electron', message: 'packages/ui 零 Electron 依赖（实现方案 §3.1）' },
            {
              name: '@gulu/core',
              message: 'packages/ui 不 import core 内部实现，只接收 Bridge 注入（实现方案 §3.1）',
            },
          ],
          patterns: ['@gulu/core/*'],
        },
      ],
    },
  },
  {
    files: ['apps/server/**/*.{ts,tsx}'],
    rules: {
      'no-restricted-imports': [
        'error',
        {
          paths: [
            { name: 'electron', message: 'apps/server 不依赖客户端包（实现方案 §3.1）' },
            { name: '@gulu/core', message: 'apps/server 不依赖客户端包（实现方案 §3.1）' },
            { name: '@gulu/ui', message: 'apps/server 不依赖客户端包（实现方案 §3.1）' },
          ],
          patterns: ['@gulu/core/*', '@gulu/ui/*'],
        },
      ],
    },
  },
  prettier,
)
