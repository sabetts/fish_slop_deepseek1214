import { readFileSync, writeFileSync, readdirSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const srcDir = join(root, 'src');
const jsDir = join(srcDir, 'js');

const template = readFileSync(join(srcDir, 'index.html'), 'utf8');
const css = readFileSync(join(srcDir, 'styles.css'), 'utf8');
const jsFiles = readdirSync(jsDir).filter((f) => f.endsWith('.js')).sort();
const js = jsFiles
  .map((f) => `// ---- ${f} ----\n` + readFileSync(join(jsDir, f), 'utf8').trim())
  .join('\n\n');

const banner = `/* The Drowned Light - a dependency-free WebGL2 underwater experience.
   Built ${new Date().toISOString().slice(0, 10)} from src/ by tools/build.mjs. Edit source files, not this file. */`;

const html = template
  .replace('/*__CSS__*/', () => css.trim())
  .replace('/*__JS__*/', () => `${banner}\n(function () {\n'use strict';\n${js}\n})();`);

if (html.includes('/*__CSS__*/') || html.includes('/*__JS__*/')) {
  throw new Error('Template placeholder was not replaced');
}
mkdirSync(join(root, 'dist'), { recursive: true });
const out = join(root, 'dist', 'index.html');
writeFileSync(out, html, 'utf8');
console.log(`built dist/index.html  (${(html.length / 1024).toFixed(1)} KB, ${jsFiles.length} js modules)`);
