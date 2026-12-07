import { existsSync } from 'node:fs';
import { build } from 'esbuild';

// Existing domain modules remain native ESM. The UI barrel is bundled as one
// local module so React and Radix are resolved at build time, not by browsers.
const entry = new URL('../src/ui/index.ts', import.meta.url);
if (existsSync(entry)) {
  await build({
    entryPoints: [entry.pathname],
    outfile: new URL('../dist/browser/ui/index.js', import.meta.url).pathname,
    bundle: true,
    format: 'esm',
    platform: 'browser',
    target: 'es2022',
    jsx: 'automatic',
    define: { 'process.env.NODE_ENV': '"production"' },
    legalComments: 'inline',
  });
}
