import { rmSync } from 'node:fs';
import { build } from 'esbuild';
import { alertTemplate } from './alert-template.mjs';

// Existing domain modules remain native ESM. The UI barrel is bundled as one
// local module so React and Radix are resolved at build time, not by browsers.
const entry = new URL('../src/ui/index.ts', import.meta.url);
const out = new URL('../dist/browser/ui/', import.meta.url);
// tsc checks all UI modules, but the bundle is their sole browser entry.
rmSync(out, { recursive: true, force: true });
await build({
  entryPoints: [entry.pathname],
  outfile: new URL('index.js', out).pathname,
  bundle: true,
  format: 'esm',
  platform: 'browser',
  target: 'es2022',
  // Keep dependency strings escaped on one line in the checked-in bundle.
  supported: { 'template-literal': false },
  jsx: 'automatic',
  minify: true,
  define: { __PIWORK_ALERT__: JSON.stringify(alertTemplate()), 'process.env.NODE_ENV': '"production"' },
  legalComments: 'inline',
});
