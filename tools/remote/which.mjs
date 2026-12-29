// Test files that reach a maker in Rust, with the makers each reaches.
import { build } from 'esbuild'; import { execSync } from 'node:child_process'; import { readFileSync, writeFileSync } from 'node:fs';
const tests = execSync("git ls-files 'tests/unit/*.test.ts'", { encoding: 'utf8' }).trim().split('\n'), of = new Map(), wasm = f => { if (!of.has(f)) { let t = ''; try { t = readFileSync(f, 'utf8'); } catch { /* not a file */ } of.set(f, [...t.matchAll(/([\w-]+\.wasm)/g)].map(m => m[1])); } return of.get(f); };
const need = new Set('alien-seas rock sky-isles cast fungi small-green ground niches rivers valley crags faults geology sea weather'.split(' ').map(n => n + '.wasm')), list = [];
for (const t of tests) try {
  const r = await build({ entryPoints: [t], bundle: true, write: false, metafile: true, format: 'esm', platform: 'node', packages: 'external', logLevel: 'silent', plugins: [{ name: 'q', setup(b) { b.onResolve({ filter: /\?/ }, a => ({ path: a.path, external: true })); b.onResolve({ filter: /\.(wasm|bin|wgsl|css|png)$/ }, a => ({ path: a.path, external: true })); } }] });
  const has = new Set(Object.keys(r.metafile.inputs).flatMap(wasm).filter(w => need.has(w))); if (has.size) list.push([t, ...has]);
} catch (e) { console.log('not read', t, String(e.message).slice(0, 100)); }
writeFileSync('out/tests.txt', list.map(l => l[0]).join('\n')); console.log(list.length, 'test files reach the makers'); for (const w of need) console.log(' ', w, list.filter(l => l.includes(w)).length);
