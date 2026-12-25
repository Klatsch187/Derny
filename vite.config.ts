import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import preact from '@preact/preset-vite';
import { defineConfig, type Plugin } from 'vite';

/** Writes sw.js with the list of built files, so the app opens without a connection. */
function offline(): Plugin {
  return {
    name: 'derny-offline',
    apply: 'build',
    generateBundle(_, bundle) {
      const hash = createHash('sha256');
      for (const f of Object.values(bundle)) hash.update(f.fileName).update(f.type === 'chunk' ? f.code : f.source);
      const fixed = readdirSync('public').filter((f) => f !== '.nojekyll');
      for (const f of fixed) hash.update(readFileSync(`public/${f}`));
      const files = ['./', ...fixed, ...Object.keys(bundle).filter((f) => f !== 'index.html' && !f.endsWith('.map'))];
      const source = readFileSync('src/sw.js', 'utf8').replace('__VERSION__', hash.digest('hex').slice(0, 12)).replace('__FILES__', JSON.stringify(files));
      this.emitFile({ type: 'asset', fileName: 'sw.js', source });
    },
  };
}

export default defineConfig({
  base: './',
  plugins: [preact(), offline()],
  build: { target: 'es2022' },
});
