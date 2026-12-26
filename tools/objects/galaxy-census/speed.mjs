// What a record costs on one core: node speed.mjs
import './hooks.mjs';
const src = new URL('../../../src/', import.meta.url).href;
const { galaxy } = await import(src + 'universe/census/galaxy.ts'), { pathOf, sampleSpace } = await import(src + 'universe/census/population.ts'), { ageAt } = await import(src + 'universe/census/cosmos.ts');
const best = (n, f) => { for (let i = 0; i < 4; i++) f(); let b = Infinity; for (let i = 0; i < n; i++) { const t = performance.now(); f(); b = Math.min(b, performance.now() - t); } return b; };
const median = (n, f) => { const a = []; for (let i = 0; i < n; i++) { const t = performance.now(); f(i); a.push(performance.now() - t); } return a.sort((x, y) => x - y)[n >> 1]; };
for (const z of [0, 1, 3, 8]) {
  const t = ageAt(z), a = Array.from({ length: 1000 }, (_, i) => { const n = { hi: 3, lo: i }; return { name: n, path: pathOf(n, 10 ** (10 + 3.5 * ((i * 0.618) % 1)), z), t }; });
  console.log(`z ${z}: ${best(12, () => { for (const q of a) galaxy(q); }).toFixed(1)} us a record (best of 12 runs of 1000)`);
}
console.log(`a cell of 100 galaxies, each its own time: ${median(200, j => { for (let i = 0; i < 100; i++) { const n = { hi: j + 1000, lo: i }; galaxy({ name: n, path: pathOf(n, 10 ** (10 + 3 * ((i * 0.618) % 1)), 0.3), t: ageAt(0.3) - i * 1e-4 }); } }).toFixed(2)} ms (median of 200 cells)`);
console.log(`a cell of 100 galaxies at one time: ${median(200, j => { for (let i = 0; i < 100; i++) { const n = { hi: j + 5000, lo: i }; galaxy({ name: n, path: pathOf(n, 10 ** (10 + 3 * ((i * 0.618) % 1)), 0.3), t: ageAt(0.3) }); } }).toFixed(2)} ms (median of 200 cells)`);
let count = 0; const ms = median(20, j => { count = sampleSpace(0.1, 40, j, 10).length; });
console.log(`hosts and satellites drawn together: ${ms.toFixed(2)} ms for ${count} galaxies`);
const { sprite, packSprite, SPRITE_FLOATS } = await import(src + 'universe/census/sprite.ts');
const many = Array.from({ length: 1000 }, (_, i) => { const n = { hi: 3, lo: i }; return galaxy({ name: n, path: pathOf(n, 10 ** (10 + 3 * ((i * 0.618) % 1)), 0), t: ageAt(0) }); }), pack = new Float32Array(1000 * SPRITE_FLOATS);
console.log(`a sprite from a record: ${best(12, () => many.forEach((g, i) => packSprite(sprite(g, 0.5), ['i', 'r', 'g'], pack, i * SPRITE_FLOATS))).toFixed(2)} us`);
// a cell as nature fills it: haloes by number, above 10^10.5 Suns
const { haloDensity } = await import(src + 'universe/census/cosmos.ts'), W = Array.from({ length: 90 }, (_, i) => haloDensity(10.5 + i * 0.05, 0)), sum = W.reduce((a, b) => a + b);
const draw = u => { let i = 0; for (u *= sum; i < 89 && (u -= W[i]) > 0; i++); return 10.5 + i * 0.05; };
console.log(`a cell of 100 galaxies as nature draws them: ${median(200, j => { for (let i = 0; i < 100; i++) { const n = { hi: j + 9000, lo: i }; galaxy({ name: n, path: pathOf(n, 10 ** draw((i * 0.61803 + j * 0.37) % 1), 0), t: ageAt(0) }); } }).toFixed(2)} ms (median of 200 cells)`);
