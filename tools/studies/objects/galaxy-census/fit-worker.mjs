// One line in: JSON of LAW changes. One line out: the relations the fit compares.
import './hooks.mjs';
import { createInterface } from 'node:readline';
const src = new URL('../../../../src/', import.meta.url).href;
const { LAW, forgetMeans } = await import(src + 'universe/census/galaxy.ts'), { sampleSpace } = await import(src + 'universe/census/population.ts');
const start = structuredClone(LAW), hosts = Number(process.argv[2] ?? 420);
const erf = x => { const t = 1 / (1 + 0.3275911 * Math.abs(x)), y = 1 - (((((1.061405429 * t - 1.453152027) * t) + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x); return x < 0 ? -y : y; };
for await (const line of createInterface({ input: process.stdin })) {
  const { law, zs, mass } = JSON.parse(line);
  Object.assign(LAW, start, law); forgetMeans();
  const out = zs.map(z => {
    const all = sampleSpace(z, hosts, 7, z > 5 ? 9 : 10), blur = Math.hypot(0.1, 0.05 + 0.04 * Math.min(z, 5)), now = all[0].galaxy.t;
    const n = mass.map(() => [0, 0, 0, 0]);
    let rate = 0, stars = 0;
    for (const { galaxy: g, weight: w } of all) {
      rate += w * g.sfr; stars += w * g.stars;
      const m = Math.log10(g.stars), quiet = 1 / (1 + Math.exp((Math.log10(g.sfr / g.stars) - Math.log10(0.2 / (now * 1e9))) / 0.05));
      mass.forEach((c, i) => {
        const k = 0.5 * (erf((c + 0.1 - m) / blur / 1.4142) - erf((c - 0.1 - m) / blur / 1.4142)) / 0.2 * w;
        n[i][0] += k; n[i][1] += k * quiet; n[i][2] += k * (1 - quiet) * Math.log10(g.sfr); if (g.satellite) n[i][3] += k;
      });
    }
    return { z, phi: n.map(x => Math.log10(x[0] + 1e-12)), quiet: n.map(x => x[1] / (x[0] + 1e-20)), sfr: n.map(x => x[2] / (x[0] - x[1] + 1e-20)), sat: n.map(x => x[3] / (x[0] + 1e-20)), rate: Math.log10(rate), stars: Math.log10(stars) };
  });
  process.stdout.write(JSON.stringify(out) + '\n');
}
