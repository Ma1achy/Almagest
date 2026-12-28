import { checked } from '../../../../src/app/measure/bench/proof/checked.dev';
/** How many satellites the universe gives galaxies, beside the SAGA survey (Mao and others 2024, arXiv 2404.14498): hosts of 10^10 to 10^11 suns in stars that stand alone, satellites from 10^7.5 suns within 300 kpc on the sky. */
import type { Galaxy } from '../../../../src/universe/census/galaxy';
import { openCatalogue } from '../../../../src/universe/catalogue';
import { LEAST, pathFor } from '../../../../src/universe/catalogue/hosts';
import type { Vec3 } from '../../../../src/universe/interface';
import { recordOf } from '../../../../src/universe/time/light';
import { family, momentAt } from '../../../../src/universe/catalogue/members';

const sky = openCatalogue({ seed: 1 }), now = momentAt(0), counts: number[] = [], largest: number[] = [], byMass = new Map<number, number[]>(), want = Number(process.argv[2] ?? 300);
for (let q = 0; counts.length < want && q < 200; q++) for (const level of [9, 10]) {
  const t = checked(sky.hosts(level, [30 + q % 7, 50 + Math.floor(q / 7), 28] as Vec3));
  for (let i = 0; i < t.count && counts.length < want; i++) {
    if (t.logM[i]! < 11.6 || t.logM[i]! > 13) continue;
    const all = family({ hi: t.name[2 * i]!, lo: t.name[2 * i + 1]! }, pathFor(t.logM[i]!, t.speed[i]!), now, LEAST[2]!), host = recordOf(all[0]!, now) as Galaxy; if (host.stars < 1e10 || host.stars > 1e11) continue;
    const near = all.slice(1).filter(m => Math.hypot(m.at[0], m.at[1]) < .3 && Math.hypot(...m.at) < 1).map(m => recordOf(m, now).stars).filter(s => s > 10 ** 7.5);
    counts.push(near.length); largest.push(Math.max(0, ...near) / host.stars); const k = Math.floor((Math.log10(host.stars) - 10) / .25); byMass.set(k, [...byMass.get(k) ?? [], near.length]);
  }
}
const mean = (v: number[]) => v.reduce((a, b) => a + b, 0) / v.length;
console.log(`${counts.length} hosts: ${mean(counts).toFixed(2)} satellites each, from ${Math.min(...counts)} to ${Math.max(...counts)}; none at all: ${(100 * counts.filter(c => !c).length / counts.length).toFixed(0)} %. SAGA: 378 round 101 hosts, 3.7 each, from 0 to 13`);
console.log(`one of a fifth of the host's stars or more: ${(100 * largest.filter(x => x > .2).length / largest.length).toFixed(1)} %`);
for (const [k, v] of [...byMass].sort((a, b) => a[0] - b[0])) console.log(`host 10^${10 + k * .25} suns: ${mean(v).toFixed(2)} (${v.length} hosts)`);
