// One job: no promise may fail unheard. Style is not this file's business. tools/checks/slop/promises.mjs runs it against the list of today's places.
import { parser, plugin } from 'typescript-eslint';
import { programOf } from './tools/checks/code/switches.mjs';

export default [{
  files: ['src/**/*.ts'],
  languageOptions: { parser, parserOptions: { programs: [programOf(import.meta.dirname)] } },
  plugins: { '@typescript-eslint': plugin },
  // No exceptions by comment: they would not be on the list.
  linterOptions: { noInlineConfig: true, reportUnusedDisableDirectives: 'off' },
  rules: {
    // `void` is no answer: the failure is still unheard.
    '@typescript-eslint/no-floating-promises': ['error', { ignoreVoid: false }],
    '@typescript-eslint/no-misused-promises': ['error', { checksVoidReturn: true }],
  },
}];
