/** After small.wasm was built: writes its version into src/makers/fauna/small/small.ts and the cameras of its pictures into src/makers/ground/kept.json. node --experimental-strip-types tools/fauna/small.ts */
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { OLD_NAME, SMALL_IDS, pictureOf, smallSky } from '../../src/makers/fauna/small/pictures.ts';

// Coarse bodies and no hairs: cameras do not hang on them. Two minutes and a half.
const bytes = readFileSync('src/makers/fauna/small/small.wasm'), version = createHash('sha256').update(bytes).digest('hex').slice(0, 12), HOME = 'src/makers/fauna/small/small.ts', FILE = 'src/makers/ground/kept.json';
writeFileSync(HOME, readFileSync(HOME, 'utf8').replace(/(small\.wasm', import\.meta\.url\), ')[0-9a-f]{12}/, `$1${version}`));
const module = new WebAssembly.Module(bytes), fine = (v: number[]) => v.map(x => Math.round(x * 1e5) / 1e5), kept = JSON.parse(readFileSync(FILE, 'utf8')) as Record<string, object>, { at, level } = kept.meadow as { at: number[]; level: number };
for (const id of SMALL_IDS) {
  const c = new WebAssembly.Instance(module, { env: { land: () => 0 } }).exports as unknown as { memory: WebAssembly.Memory; room(n: number): number; at(): number; made(n: number): number }, p = pictureOf(id), b = new TextEncoder().encode(`picture ${OLD_NAME[p] ?? p} e=20 hair=0`), t = performance.now();
  const o = c.room(b.length); new Uint8Array(c.memory.buffer, o, b.length).set(b); const n = c.made(b.length), h = [...new Float32Array(c.memory.buffer, c.at(), 19)];
  kept[id] = { at, level, eye: fine(h.slice(0, 3)), look: fine(h.slice(3, 6)), fov: h[6], sky: smallSky(id) };
  // The table of lights was typed from the maker's.
  const { sun, haze } = smallSky(id); if ([h[9]! - sun![0], h[10]! - sun![1], 10 * (h[11]! - haze!)].some(x => Math.abs(x) > 0.01)) throw Error(`${id}: its light is ${h.slice(9, 12)}`);
  console.log(id, (4 * n / 1e6).toFixed(1), 'MB', ((performance.now() - t) / 1000).toFixed(1), 's');
}
writeFileSync(FILE, `{\n${Object.entries(kept).map(([k, x]) => `${JSON.stringify(k)}:${JSON.stringify(x)}`).join(',\n')}\n}\n`);
