// Names to draw: node picks.mjs <true|show|cluster|empty|group|pairs> <Gyr back> <count> <seed> <least log stars>
import './hooks.mjs';
const src = new URL('../../../src/', import.meta.url).href;
const { sampleSpace, satellites, pathOf, interest } = await import(src + 'universe/census/population.ts'), { galaxy } = await import(src + 'universe/census/galaxy.ts');
const { redshiftAt, AGE_NOW, haloBias, growth } = await import(src + 'universe/census/cosmos.ts'), { uniform } = await import(src + 'universe/census/chance.ts');
const [mode, back, count, seed, least] = [process.argv[2], ...process.argv.slice(3).map(Number)], z = back ? redshiftAt(AGE_NOW - back) : 0, t = AGE_NOW - back;
let all;
if (mode === 'cluster' || mode === 'group') {
  const n = { hi: seed, lo: 99 }, path = pathOf(n, mode === 'group' ? 2.5e13 : 3e14, z);
  all = [{ galaxy: galaxy({ name: n, path, t }), weight: 1e9 }, ...satellites(n, path, t, 10 ** (mode === 'group' ? 10 : 10.3)).map(g => ({ galaxy: g, weight: 1 }))];
} else {
  all = sampleSpace(z, 1500, seed, 9.8);
  // an empty region: matter at a fifth of the mean, haloes thinned by their own bias (lognormal), so big ones go first
  if (mode === 'empty') for (const x of all) x.weight *= Math.exp(-1.6 * haloBias(Math.log10(x.galaxy.host), z) * growth(z));
  if (mode === 'show') for (const x of all) x.weight *= interest(x.galaxy);
}
all = all.filter(x => Math.log10(x.galaxy.stars) >= least);
// share of galaxies soon to join one of at least a quarter of their mass, for the caption
const major = x => x.galaxy.next && x.galaxy.next.ratio > 0.25, sum = a => a.reduce((s, x) => s + x.weight, 0);
if (mode === 'pairs') { console.error(`${(100 * sum(all.filter(major)) / sum(all)).toFixed(1)}`); all = all.filter(major); }
// without putting back: the smallest u^(1/w) order (Efraimidis & Spirakis)
all = all.map((x, i) => ({ g: x.galaxy, k: -Math.log(uniform({ hi: seed, lo: i }, 43)) / x.weight })).sort((a, b) => a.k - b.k).slice(0, count);
console.log(JSON.stringify(all.map(({ g }) => ({ hi: g.name.hi, lo: g.name.lo, halo: g.halo, z: g.satellite ? redshiftAt(g.infall) : z, t, infall: g.satellite ? g.infall : null, host: g.host }))));
