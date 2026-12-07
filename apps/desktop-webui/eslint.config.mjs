import parser from '@babel/eslint-parser';

export default [{
  files: ['src/ui/**/*.{ts,tsx}', 'src/app.ts'],
  languageOptions: { parser, parserOptions: { requireConfigFile: false, babelOptions: { plugins: [['@babel/plugin-syntax-typescript', { isTSX: true }], '@babel/plugin-syntax-jsx'] } } },
  rules: {
    'no-debugger': 'error',
    'no-duplicate-case': 'error',
    'no-unreachable': 'error',
  },
}];
