import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import process from 'node:process';
import {fileURLToPath} from 'node:url';
import license from 'rollup-plugin-license';
import {defineConfig} from 'vitest/config';

const host = process.env.TAURI_DEV_HOST;

export default defineConfig(() => ({
  plugins: [
    react(),
    tailwindcss(),
    license({
      thirdParty: {
        allow: {
          test: '(MIT OR ISC OR 0BSD OR BSD-2-Clause OR BSD-3-Clause OR Apache-2.0 OR MPL-2.0)',
          failOnUnlicensed: true,
          failOnViolation: true,
        },
        output: {
          file: fileURLToPath(
            new URL(
              './src-tauri/target/licences/javascript.txt',
              import.meta.url
            )
          ),
          template: javascriptNotices,
        },
      },
    }),
  ],
  resolve: {
    alias: {'@': fileURLToPath(new URL('./src', import.meta.url))},
  },
  // Pre-bundling breaks anitomy-ng's WebAssembly import in dev.
  optimizeDeps: {exclude: ['anitomy-ng']},
  clearScreen: false,
  server: {
    port: 1420,
    strictPort: true,
    host: host || false,
    hmr: host ? {protocol: 'ws', host, port: 1421} : undefined,
    watch: {ignored: ['**/src-tauri/**']},
  },
  test: {
    environment: 'node',
    include: ['src/**/*.test.ts'],
  },
}));

function javascriptNotices(dependencies: Array<license.Dependency>): string {
  const sections = dependencies.map(dependency =>
    [
      '-'.repeat(80),
      `${dependency.name} ${dependency.version} (${dependency.license})`,
      repositoryUrl(dependency.repository),
      '',
      dependency.licenseText ?? '',
      dependency.noticeText ?? '',
    ]
      .filter(line => line !== null)
      .join('\n')
      .trimEnd()
  );
  return [
    'Licences of the JavaScript packages in Dub\n==========================================',
    ...sections,
  ].join('\n\n');
}

function repositoryUrl(
  repository: license.Dependency['repository']
): string | null {
  if (repository === null) return null;
  return typeof repository === 'string' ? repository : repository.url;
}
