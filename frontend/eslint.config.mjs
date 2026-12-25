// @ts-check
import withNuxt from './.nuxt/eslint.config.mjs'

export default withNuxt({
  files: ['app/layouts/**/*.vue'],
  // A rule of Vue 2: a Vue 3 layout may have a header, a main part and a footer side by side.
  rules: { 'vue/no-multiple-template-root': 'off' },
})
