import baseConfig from '../../eslint.config.mjs';

export default [
  ...baseConfig,
  {
    files: ['**/*.d.ts'],
    rules: {
      // Preset-originated rules newly enforced by typescript-eslint v8 / @nx/eslint-plugin on empty schema interfaces; not user-configured.
      '@typescript-eslint/no-empty-object-type': 'off',
      '@typescript-eslint/no-empty-interface': 'off',
    },
  },
];
