import type { RisingSteam } from '../../../land/terrain/site';
import smokes from './smokes.json';

interface KeptSmoke { readonly groundM: number; readonly finestM: number; readonly puffs: readonly number[] }
const SMOKES: Readonly<Record<string, readonly KeptSmoke[]>> = smokes;
// source: rust/src/craft/engines/smoke.rs `Smoke::new`: a puff thins out to 1.2 of its radius, and light finds 0.62 of its stuff on the way
const ROUND = 1.2, FOUND = 0.62, CELLS = 110, WORDS = 5;

export function smokeOf(line: string): RisingSteam | undefined {
  const kept = SMOKES[line]?.[0];
  return kept && smokeFrom(kept.puffs, kept.groundM);
}
export function smokeFrom(puffs: readonly number[], groundM: number): RisingSteam | undefined {
  if (!puffs.length) return;
  const count = puffs.length / WORDS, at = (i: number, k: number) => puffs[WORDS * i + k]!;
  const least = [Infinity, Infinity, Infinity], most = [-Infinity, -Infinity, -Infinity];
  for (let i = 0; i < count; i++) for (let k = 0; k < 3; k++) {
    least[k] = Math.min(least[k]!, at(i, k) - ROUND * at(i, 3));
    most[k] = Math.max(most[k]!, at(i, k) + ROUND * at(i, 3));
  }
  const halfM = Math.max(most[0]! - least[0]!, most[1]! - least[1]!) / 2, middle = [(least[0]! + most[0]!) / 2, (least[1]! + most[1]!) / 2] as const, lowM = Math.max(groundM, least[2]!), topM = most[2]!;
  const finestM = Math.max(2 * halfM, topM - lowM) / CELLS, binM = 8 * finestM, bin = (x: number) => Math.floor(x / binM);
  // source: OURS, a puff thinner than a cell reaches a little beyond the cloud, hence the bins about it
  const firstBin = [0, 1, 2].map(k => bin(least[k]!) - 2) as [number, number, number], many = [0, 1, 2].map(k => bin(most[k]!) + 3 - firstBin[k]!) as [number, number, number];
  const bins: (number[] | undefined)[] = Array(many[0] * many[1] * many[2]);
  const binAt = (x: number, y: number, z: number) => x < 0 || y < 0 || z < 0 || x >= many[0] || y >= many[1] || z >= many[2] ? -1 : (z * many[1] + y) * many[0] + x;
  for (let i = 0; i < count; i++) {
    const reach = ROUND * Math.max(at(i, 3), 1.25 * finestM), [from, to] = [-reach, reach].map(off => [0, 1, 2].map(k => bin(at(i, k) + off) - firstBin[k]!));
    for (let x = from![0]!; x <= to![0]!; x++) for (let y = from![1]!; y <= to![1]!; y++) for (let z = from![2]!; z <= to![2]!; z++) {
      const key = binAt(x, y, z);
      if (key >= 0) (bins[key] ??= []).push(i);
    }
  }
  return { middle, halfM, lowM, topM, finestM,
    lossPerM(x, y, z, wideM) {
      const held = z < groundM ? undefined : bins[binAt(bin(x) - firstBin[0], bin(y) - firstBin[1], bin(z) - firstBin[2])];
      if (!held) return 0;
      let sum = 0;
      for (const i of held) {
        // source: smoke.rs, a puff smaller than a cell is spread over it and keeps what it holds across
        const own = at(i, 3), radius = Math.max(own, 1.25 * Math.min(wideM, binM / 8)), away = ((x - at(i, 0)) ** 2 + (y - at(i, 1)) ** 2 + (z - at(i, 2)) ** 2) / (ROUND * radius) ** 2;
        if (away < 1) sum += at(i, 4) * (own / radius) ** 2 * (1 - away) ** 2;
      }
      return FOUND * sum;
    } };
}
