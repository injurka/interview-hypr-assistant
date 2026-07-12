import antfu from '@antfu/eslint-config'

export default antfu({
  formatters: true,
  rules: {
    'node/prefer-global/process': 'off',
    'node/prefer-global/buffer': 'off',
    'unicorn/prefer-node-protocol': 'off',
    'no-console': 'off',
  },
  ignores: ['bun.lock'],
})
