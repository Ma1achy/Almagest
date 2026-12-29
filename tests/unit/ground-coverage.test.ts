import { mkdirSync, writeFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { CELLS, faceOf, finestLevel, texelM } from '../../src/core/cube';
import { world, sheet } from '../../src/kinds/planet/land/relief';
import { groundMakers } from '../../src/makers/land/surface';
import { Rand } from '../../src/makers/land/noise';
import { sampleWorlds } from './ground-sample';

it.runIf(process.env.GROUND_SURVEY === 'after')('counts actual maker contributions on 200 ordinary worlds', () => {
  const results: { system: number; body: string; kind: string; seed: number; sites: number;
    counts: Record<string, { hits: number; weight: number }> }[] = [];
  const sites = 32;
  for (const p of sampleWorlds(200)) {
    const counts = Object.fromEntries(groundMakers.map(m => [m.name, { hits: 0, weight: 0 }]));
    const w = world(p.land, p.radiusM, (m, weight) => {
      const entry = counts[m.name]!;
      entry.hits++;
      entry.weight += weight;
    });
    const level = Math.min(finestLevel(p.radiusM), Math.ceil(Math.log2(texelM(p.radiusM, 0) / .02)));
    const directions = new Rand(p.land.seed);
    for (let i = 0; i < sites; i++) {
      const { face, u, v } = faceOf(directions.dir()), n = CELLS / 2 * 2 ** level;
      const s = sheet(w, face, level, Math.round(n * (u + 1)), Math.round(n * (v + 1)), 1, 1);
      expect(Number.isFinite(s.h[0]!) && Number.isFinite(s.lost[0]!)).toBe(true);
    }
    results.push({ system: p.system, body: p.body, kind: p.kind, seed: p.land.seed, sites, counts });
  }
  const totals = groundMakers.map(({ name }) => {
    const rows = results.map(r => r.counts[name]!);
    return { name, worlds: rows.filter(c => c.hits > 0).length, hits: rows.reduce((n, c) => n + c.hits, 0),
      area: rows.reduce((n, c) => n + c.weight, 0) / (results.length * sites) };
  });
  console.log(totals);
  mkdirSync('out', { recursive: true });
  writeFileSync('out/coverage.json', JSON.stringify({ totals, results }, null, 2));
  expect(results).toHaveLength(200);
  for (const entry of totals) expect(entry.hits, entry.name).toBeGreaterThan(0);
}, 900000);
