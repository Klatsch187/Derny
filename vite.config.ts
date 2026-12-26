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
      // The code for the Android app is of no use in a browser.
      const app = Object.values(bundle).flatMap((f) => (f.type === 'chunk' && f.moduleIds.every((id) => /\/src\/native\/|@capacitor/.test(id)) ? [f.fileName] : []));
      const files = ['./', ...fixed, ...Object.keys(bundle).filter((f) => f !== 'index.html' && !f.endsWith('.map') && !app.includes(f))];
      const source = readFileSync('src/sw.js', 'utf8').replace('__VERSION__', hash.digest('hex').slice(0, 12)).replace('__FILES__', JSON.stringify(files));
      this.emitFile({ type: 'asset', fileName: 'sw.js', source });
    },
  };
}

/** Writes licenses.txt for the libraries and fonts that are part of the build. */
function licenses(): Plugin {
  return {
    name: 'derny-licenses',
    apply: 'build',
    generateBundle() {
      const { dependencies } = JSON.parse(readFileSync('package.json', 'utf8')) as { dependencies: Record<string, string> };
      const parts = Object.keys(dependencies)
        .sort()
        .map((name) => {
          const dir = `node_modules/${name}`;
          const file = readdirSync(dir).find((f) => /^licen[sc]e/i.test(f));
          const { version, license } = JSON.parse(readFileSync(`${dir}/package.json`, 'utf8')) as { version: string; license: string };
          return `${name} ${version} (${license})\n\n${file ? readFileSync(`${dir}/${file}`, 'utf8').trim() : ''}`;
        });
      this.emitFile({ type: 'asset', fileName: 'licenses.txt', source: `${parts.join(`\n\n${'-'.repeat(72)}\n\n`)}\n` });
    },
  };
}

const { version } = JSON.parse(readFileSync('package.json', 'utf8')) as { version: string };

export default defineConfig({
  base: './',
  define: { __VERSION__: JSON.stringify(version) },
  plugins: [preact(), licenses(), offline()],
  build: { target: 'es2022' },
  // Rides are stored per address, so this must never move to another port by itself.
  preview: { host: '127.0.0.1', port: 4173, strictPort: true },
});
