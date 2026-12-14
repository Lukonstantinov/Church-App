import js from '@eslint/js';
import tseslint from 'typescript-eslint';
import reactHooks from 'eslint-plugin-react-hooks';
import globals from 'globals';

export default tseslint.config(
  { ignores: ['**/dist/**', '**/.wrangler/**', '**/worker-configuration.d.ts', '**/coverage/**'] },
  js.configs.recommended,
  ...tseslint.configs.recommended,
  {
    rules: {
      '@typescript-eslint/no-unused-vars': [
        'error',
        { argsIgnorePattern: '^_', varsIgnorePattern: '^_' },
      ],
      '@typescript-eslint/consistent-type-imports': 'error',
    },
  },
  {
    files: ['apps/webapp/**/*.{ts,tsx}', 'apps/stage/src/ui/**/*.{ts,tsx}'],
    languageOptions: { globals: globals.browser },
    plugins: { 'react-hooks': reactHooks },
    rules: reactHooks.configs.recommended.rules,
  },
  {
    files: [
      'scripts/**/*.{ts,mjs}',
      '**/scripts/**/*.mjs',
      '*.js',
      '**/vitest.config.ts',
      '**/drizzle.config.ts',
      '**/vite.config.ts',
      'apps/stage/src/{core,electron,common}/**/*.ts',
      'apps/stage/src/serve.ts',
      'apps/stage/test/**/*.ts',
    ],
    languageOptions: { globals: globals.node },
  },
);
