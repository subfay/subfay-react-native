import { defineConfig } from 'tsup';

export default defineConfig({
  entry: ['src/index.ts', 'src/ui/index.ts'],
  format: ['cjs', 'esm'],
  dts: { resolve: true },
  clean: true,
  external: ['react', 'react-native'],
  plugins: [
    {
      // esbuild wraps require() in a helper in ESM output. Metro only resolves literal
      // require('name') calls; through the helper, 'react-native' is an unknown module,
      // which closes a release app even inside try/catch.
      name: 'literal-require',
      renderChunk(code) {
        return { code: code.replace(/\b__require\(/g, 'require(') };
      },
    },
  ],
});
