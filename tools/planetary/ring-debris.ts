/** Packs the maps of ring-debris.py for the engine: node ring-debris.mjs FOLDER OUT (esbuild first). */
import { readFileSync, writeFileSync } from 'node:fs';
import { DEBRIS_ROOM, packDebris, packLine, readDebris, readLine } from '../../src/photometric/body/rings/debris';

const [from, out] = process.argv.slice(2) as [string, string];
for (const name of ['young', 'cross']) {
  const b = readFileSync(`${from}/${name}.f32`), made = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)), at = JSON.parse(readFileSync(`${from}/${name}.json`, 'utf8')) as { r0: number; r1: number; line?: number };
  if (at.line !== undefined) { const f = await packLine(made, at.line), t = (await readLine(f.buffer)).texels; writeFileSync(`${out}/${name}.debris`, f); let off = 0, all = 0; for (let i = 0; i < made.length / 3; i++) for (let c = 0; c < 2; c++) { all += Math.sqrt(made[3 * i + c]!); off += Math.abs(Math.sqrt(t[4 * i + c]!) - Math.sqrt(made[3 * i + c]!)); } console.log(name, f.length, 'bytes; roots of its depths are off by', (off / all).toFixed(4)); continue; }
  const f = await packDebris(made, at.r0, at.r1), back = await readDebris(f.buffer), n = DEBRIS_ROOM[0] * DEBRIS_ROOM[1];
  writeFileSync(`${out}/${name}.debris`, f); let off = 0, all = 0; for (let i = 0; i < n; i++) { const d = made[5 * i]! + made[5 * i + 1]!, e = back.texels[4 * i]! + back.texels[4 * i + 1]!; off += Math.abs(Math.exp(-2 * e) - Math.exp(-2 * d)); all += 1 - Math.exp(-2 * d); }
  console.log(name, f.length, 'bytes; light passed is off by', (off / all).toFixed(4), 'of what is taken');
}
