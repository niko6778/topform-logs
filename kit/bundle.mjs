// Samler Parse Mirrors moduler til to filer. I browseren findes node:fs ikke: datafilerne ligger i kit-data.json i stedet.
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';
const out = process.argv[2];
const stubs = {
  name: 'node-stubs',
  setup(b) {
    b.onResolve({ filter: /^(node:|express$)/ }, a => ({ path: a.path, namespace: 'stub' }));
    b.onLoad({ filter: /.*/, namespace: 'stub' }, a => {
      const real = {
        'node:fs': `const readFileSync = f => { const d = globalThis.__kitData[f.split('/').pop()]; if (d === undefined) throw new Error('missing data ' + f); return JSON.stringify(d); };
          module.exports = new Proxy({ readFileSync, existsSync: () => false }, { get: (t, k) => t[k] || (() => {}) });`,
        'node:path': `const join = (...p) => p.filter(Boolean).join('/'); module.exports = { join, resolve: join, dirname: x => x, basename: x => x.split('/').pop() };`,
        'node:util': `module.exports = { promisify: f => f };`,
      }[a.path] || `const p = new Proxy(function () {}, { get: (t, k) => k === '__esModule' ? false : k === Symbol.toPrimitive ? () => '' : p, apply: () => p, construct: () => p }); module.exports = p;`;
      return { contents: real, loader: 'js' };
    });
  },
};
const common = { bundle: true, minify: true, legalComments: 'none', target: 'es2022', logLevel: 'warning', define: { 'process.env.NODE_ENV': '"production"' } };
await build({ ...common, entryPoints: ['kit/simkit.ts'], outfile: path.join(out, 'simkit.js'), format: 'iife', globalName: 'SimKit', platform: 'browser', plugins: [stubs], banner: { js: 'var process=globalThis.process||{env:{},platform:"browser",argv:[],on(){},cwd:()=>"",version:"v22",versions:{}};' } });
await build({ ...common, entryPoints: ['kit/deep.ts'], outfile: path.join(out, 'deep.mjs'), format: "esm", platform: "neutral", mainFields: ["module", "main"], plugins: [stubs] });
const dir = 'data/wowsims', data = {};
for (const f of fs.readdirSync(dir)) if (/^(items|enchants|consumables|procs|warrior-stances|stat-sources|spell-names|npcs|tank-stats|no-threat|talent-entries)\.json$|\.apl\.json$/.test(f)) data[f] = JSON.parse(fs.readFileSync(path.join(dir, f)));
fs.writeFileSync(path.join(out, 'kit-data.json'), JSON.stringify(data));
// Talenttræerne for sig: de vises også uden simulatoren
const talents = {};
for (const f of fs.readdirSync(path.join(dir, 'talents'))) talents[path.basename(f, '.json')] = JSON.parse(fs.readFileSync(path.join(dir, 'talents', f))).map(t => ({ name: t.name, talents: t.talents.map(x => [x.name, x.maxPoints, x.spellId]) }));
fs.writeFileSync(path.join(out, 'talents.json'), JSON.stringify(talents));
