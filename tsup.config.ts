import { defineConfig } from 'tsup';

export default defineConfig({
  // dist/cli.js only starts the bin. dist/main.js is the module the bench imports.
  entry: ['src/cli.ts', 'src/main.ts', 'src/index.ts'],
  format: ['esm'],
  target: 'node20',
  platform: 'node',
  dts: { entry: ['src/index.ts'] },
  clean: true,
  splitting: false,
  sourcemap: false,
  esbuildPlugins: [
    {
      name: 'cli-imports-main',
      setup(build) {
        build.onResolve({ filter: /^\.\/main\.js$/ }, (args) => {
          if ((args.importer ?? '').replaceAll('\\', '/').endsWith('/src/cli.ts')) {
            return { path: './main.js', external: true };
          }
          return undefined;
        });
      },
    },
  ],
});
