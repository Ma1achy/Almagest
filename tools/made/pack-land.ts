/** The solved land of a region (cloud/planet-climate site.ts) for src/makers/made/towns/land.ts: node --experimental-strip-types tools/made/pack-land.ts IN.site OUT.bin */
import { readFileSync, writeFileSync } from 'node:fs';
import { packGrid } from '../../src/makers/made/towns/grid.ts';

const N = 768, STEP = [1, 0.1, 0.05], HALF = [40000, 11500, 3000], b = readFileSync(process.argv[2]!), n = b.readInt32LE(4), many = b.readInt32LE(40), squares = new Map<number, Float32Array[]>(); let o = 48;
if (n !== N) throw new Error(`${n} cells, not ${N}`);
for (let k = 0; k < many; k++) { const half = Math.round(b.readDoubleLE(o)); o += 8; squares.set(half, [0, 1].map(f => new Float32Array(b.buffer.slice(b.byteOffset + o + 4 * n * n * f, b.byteOffset + o + 4 * n * n * (f + 1))))); o += 16 * n * n; }
const packs = HALF.map((half, k) => {
  const h = squares.get(half)![0]!, cell = 2 * half / N;
  // Of the widest only what is read: from where the next begins to blend out, to the farthest hills.
  return packGrid(Int32Array.from(h, (z, i) => { const m = Math.max(Math.abs((i % N + 0.5) * cell - half), Math.abs((Math.floor(i / N) + 0.5) * cell - half)); return k || m > 8600 && m < 31500 ? Math.round(z / STEP[k]!) : 0; }), N);
});
packs.push(packGrid(Int32Array.from(squares.get(11500)![1]!, a => Math.round(16 * Math.max(a, 20))), N));
writeFileSync(process.argv[3]!, Buffer.concat([Buffer.from(Uint32Array.from(packs.map(p => p.length)).buffer), ...packs])); console.log(packs.map(p => p.length));
