/** Pieces of weather for close views from files without loss to those the engine carries: node giant-pieces.mjs OUT file.piece ... (esbuild first). Beside each, OUT/name.u8 and OUT/name.old.u8: the planes that come back and those that went in, for giant-pieces.py. */
import { readFileSync, writeFileSync } from 'node:fs';
import { packWaves, unpackPiece, unpackWhole } from '../../../src/kinds/land/planet/giants/pack';

const [out, ...files] = process.argv.slice(2) as [string, ...string[]];
for (const f of files) {
  const b = readFileSync(f), name = f.split('/').pop()!.replace('.piece', '');
  const whole = await unpackWhole(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength));
  if (!whole.ok) { console.error(f, whole.error.message); process.exitCode = 1; continue; }
  const m = { ...whole.value, steps: whole.value.planes > 3 ? 1 : .3 };
  const packed = await packWaves(m);
  if (!packed.ok) { console.error(packed.error.message); process.exitCode = 1; continue; }
  const p = packed.value, t = performance.now(), decoded = await unpackPiece(p.buffer), took = performance.now() - t, n = m.nx * m.ny;
  if (!decoded.ok) { console.error(decoded.error.message); process.exitCode = 1; continue; }
  const back = decoded.value;
  writeFileSync(`${out}/${name}.piece`, p); writeFileSync(`${out}/${name}.u8`, back.data); writeFileSync(`${out}/${name}.old.u8`, m.data); writeFileSync(`${out}/${name}.json`, JSON.stringify({ ...m, kept: back.planes, data: undefined, axes: [...m.axes] }));
  console.log(name, m.nx, m.ny, `${b.length} to ${p.length} bytes, read in ${Math.round(took)} ms; mean error by plane`, Array.from({ length: back.planes }, (_, c) => { let s = 0; for (let i = c * n; i < (c + 1) * n; i++) s += (back.data[i]! - m.data[i]!) ** 2; return Math.sqrt(s / n).toFixed(2); }).join(' '));
}
