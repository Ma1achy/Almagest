// Galaxies per square degree and magnitude (r band), from the fair sample of the catalogue's own law. Needs no tiles.
// Bundle with esbuild and run as: node counts.mjs OUT.json
import { writeFileSync } from 'node:fs';
import { openCatalogue } from '../../../src/universe/catalogue';
import { chiAt } from '../../../src/universe/cosmology';
import { KNOTS } from '../../../src/universe/interface';
import { magnitudeOf } from '../../../src/universe/light';
const s = openCatalogue(), n = new Float64Array(40), SQUARE = 3282.8;
for (let k = 0; k < KNOTS.length - 1 && KNOTS[k]! < 14; k++) {
  const a = s.sampleAt(k), b = s.sampleAt(k + 1), parts = k ? 6 : 40, l0 = Math.log1p(KNOTS[k]!), l1 = Math.log1p(KNOTS[k + 1]!);
  for (let j = 0; j < parts; j++) {
    const at = (f: number) => Math.expm1(l0 + (l1 - l0) * f), f = (j + 0.5) / parts, z = at(f), V = (chiAt(at((j + 1) / parts)) ** 3 - chiAt(at(j / parts)) ** 3) / 3 / SQUARE;
    for (const [q, w] of [[a, 1 - f], [b, f]] as const) for (let i = 0; i < q.weight.length; i++) { const m = Math.floor(magnitudeOf(q.light, 8 * i, 1 / (1 + z), chiAt(z) * (1 + z), z)); if (m >= 0 && m < 40) n[m]! += V * w * q.weight[i]!; }
  }
}
const mag = Array.from({ length: 19 }, (_, i) => 11.5 + i);
writeFileSync(process.argv[2]!, JSON.stringify({ mag, per_deg2: mag.map(m => n[Math.floor(m)]) }));
console.log(mag.map(m => `${m}: ${n[Math.floor(m)]!.toPrecision(3)}`).join('  '));
