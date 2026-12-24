import js from '@eslint/js';
import svelte from 'eslint-plugin-svelte';
import { defineConfig, globalIgnores } from 'eslint/config';
import ts from 'typescript-eslint';

export default defineConfig(
  globalIgnores(['dist/', '.bench/', 'spec/', '.firmware/', '.reference/', '.claude/']),
  js.configs.recommended,
  ts.configs.strictTypeChecked,
  svelte.configs.recommended,
  {
    languageOptions: {
      parserOptions: {
        projectService: { allowDefaultProject: ['eslint.config.js'] },
        extraFileExtensions: ['.svelte'],
      },
    },
  },
  {
    files: ['**/*.svelte', '**/*.svelte.ts'],
    languageOptions: { parserOptions: { parser: ts.parser } },
    // The type check does it.
    rules: { 'no-undef': 'off' },
  },
  {
    // The page's code, and the simulator, which `npm run dev` with `?simulate` runs in the page.
    files: ['src/**/*.ts', 'src/**/*.svelte', 'test/companion.ts', 'test/firmware.ts'],
    ignores: ['**/*.test.ts'],
    rules: {
      'no-restricted-globals': [
        'error',
        ...['Buffer', 'process', 'require', '__dirname'].map((name) => ({
          name,
          message: 'Node only: this code runs in the browser.',
        })),
      ],
    },
  },
);
