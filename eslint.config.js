// https://docs.expo.dev/guides/using-eslint/
const { defineConfig } = require('eslint/config');
const expoConfig = require('eslint-config-expo/flat');

module.exports = defineConfig([
  expoConfig,
  {
    // Edge Functions are Deno code: they import npm:/deno: specifiers and use
    // the Deno runtime, so the RN/Expo lint and TS configs do not apply.
    ignores: ['dist/*', 'supabase/functions/*'],
  },
]);
