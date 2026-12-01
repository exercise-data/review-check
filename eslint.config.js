import js from '@eslint/js';
import globals from 'globals';
import reactHooks from 'eslint-plugin-react-hooks';
import reactRefresh from 'eslint-plugin-react-refresh';
import tseslint from 'typescript-eslint';
import prettier from 'eslint-config-prettier';

export default tseslint.config(
  { ignores: ['dist', 'node_modules'] },
  {
    extends: [js.configs.recommended, ...tseslint.configs.recommended, prettier],
    files: ['**/*.{ts,tsx}'],
    languageOptions: {
      ecmaVersion: 2022,
      globals: globals.browser,
    },
    plugins: {
      'react-hooks': reactHooks,
      'react-refresh': reactRefresh,
    },
    rules: {
      ...reactHooks.configs.recommended.rules,
      'react-refresh/only-export-components': ['warn', { allowConstantExport: true }],
      // 기밀성 불변조건: 앱 코드에서 네트워크 API 직접 사용 금지 (CLAUDE.md #1)
      'no-restricted-globals': [
        'error',
        {
          name: 'fetch',
          message: '외부 전송 금지 — 파일·파생 데이터는 브라우저 밖으로 나가지 않는다.',
        },
        { name: 'XMLHttpRequest', message: '외부 전송 금지.' },
        { name: 'WebSocket', message: '외부 전송 금지.' },
        { name: 'EventSource', message: '외부 전송 금지.' },
      ],
      'no-restricted-properties': [
        'error',
        { object: 'navigator', property: 'sendBeacon', message: '외부 전송 금지.' },
      ],
    },
  },
  {
    files: ['scripts/**/*.mjs'],
    extends: [js.configs.recommended, prettier],
    languageOptions: { globals: globals.node },
  },
);
