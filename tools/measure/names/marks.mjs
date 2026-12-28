// Marks pictures and reads them back, for harm.py. Lines of JSON in, lines out: {mark: in, out} or {read: file}. Raw RGBA after two 32-bit sizes.
import { build } from 'esbuild';
import { readFileSync, writeFileSync } from 'node:fs';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('../../../', import.meta.url)), entry = `export * from './src/names/picture/index'; export { fromLayers, layersOf } from './src/names/place/index';`;
const made = await build({ stdin: { contents: entry, resolveDir: root, loader: 'ts' }, bundle: true, format: 'esm', platform: 'node', write: false, loader: { '.wgsl': 'text' }, plugins: [{ name: 'raw', setup(b) { b.onResolve({ filter: /\?raw$/ }, a => ({ path: a.path, namespace: 'raw' })); b.onLoad({ filter: /.*/, namespace: 'raw' }, () => ({ contents: '', loader: 'text' })); } }], logLevel: 'error', define: { 'import.meta.env': '{}' } });
const M = await import('data:text/javascript;base64,' + Buffer.from(made.outputFiles[0].text).toString('base64'));
const get = f => { const b = readFileSync(f), w = b.readUInt32LE(0), h = b.readUInt32LE(4); return { width: w, height: h, data: new Uint8ClampedArray(b.buffer, b.byteOffset + 8, w * h * 4) }; };
const record = { world: 1, scene: { id: 'milky_way', seed: 1719 }, moment: (987654321n << 32n) + 77n, system: { seed: 1234567890123, mass: 1, light: 0.52, age: 4.5, metals: 0.02, at: [1.7346153846153847, 0, 0.0044], star: true }, camera: { frame: 'system-1234567890123/A3/ground', offset: [3123456.789, -5212345.678, 1987654.321], turn: [0.1, -0.7, 0.3, Math.sqrt(1 - 0.59)], fov: 40, mode: 'fly', walking: true } };
for await (const line of createInterface({ input: process.stdin })) {
  const q = JSON.parse(line), t = performance.now();
  if (q.mark) { const result = M.mark(get(q.mark), record); if (!result.ok) throw Error(result.error.message); const p = result.value, b = Buffer.alloc(8 + p.data.length); b.writeUInt32LE(p.width, 0); b.writeUInt32LE(p.height, 4); b.set(p.data, 8); writeFileSync(q.out, b); console.log(JSON.stringify({ ms: performance.now() - t })); }
  else { const a = M.read(get(q.read), { effort: q.effort ?? 0 }), r = a?.record; console.log(JSON.stringify({ ms: performance.now() - t, found: !!a, right: !!r && r.system?.seed === record.system.seed && Math.abs(r.camera.offset[0] - record.camera.offset[0]) < 1e-3 && r.moment >> 32n === 987654321n, whole: !!a && !a.missing.includes('lens'), from: a?.from })); }
}
