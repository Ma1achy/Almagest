import { expect, it } from 'vitest';
import { galaxyMatter } from '../../../../../../src/engine/render/volume/galaxies/matter';
import { GalaxyHead } from '../../../../../../src/engine/render/volume/galaxies/layout';
import { BASE_GALAXY_RECORDS, proceduralParamsFromRecord } from '../../../../../../src/makers/cosmos/galaxy/laws/records';
import { buildGalaxyStructureContext } from '../../../../../../src/makers/cosmos/galaxy/subsystems/galaxy-field';

const half = (h: number) => { const e = (h >> 10) & 31, m = h & 1023; return (h & 32768 ? -1 : 1) * (e ? 2 ** (e - 15) * (1 + m / 1024) : 2 ** -24 * m); };

it('spreads the thin glowing gas of a disc a kiloparsec from the births that light it, and loses none', () => {
  const side = 128, ctx = buildGalaxyStructureContext(proceduralParamsFromRecord(BASE_GALAXY_RECORDS[5]!), true), { rows } = galaxyMatter(ctx, side);
  const words = new Uint32Array(rows.buffer), at = 4 * words[GalaxyHead.float('maps', 'gasAux')]!, rMin = rows[GalaxyHead.float('gasGeom', 'rMin')]!, ln = rows[GalaxyHead.float('gasGeom', 'lnSpan')]!;
  let glow = 0, births = 0, uneven = 0, clumped = 0, rings = 0;
  for (let i = 0; i < side; i++) {
    const r = rMin * Math.exp(ln * (i + .5) / side), kpc = r * ctx.units.kpcPerUnit, a = [], b = [];
    for (let j = 0; j < side; j++) {
      const o = at + 2 * (i * side + j);
      a.push(half(words[o]! >>> 16)); b.push(half(words[o + 1]! & 0xffff));
    }
    const sum = (x: number[]) => x.reduce((p, q) => p + q, 0), rms = (x: number[]) => Math.sqrt(sum(x.map(q => (q * side / sum(x) - 1) ** 2)) / side);
    glow += r * r * sum(a); births += r * r * sum(b);
    if (kpc > 4 && kpc < 8) { uneven += rms(a); clumped += rms(b); rings++; }
  }
  expect(rings).toBeGreaterThan(3);
  expect(uneven / rings).toBeLessThan(.6 * clumped / rings);
  expect(glow / births).toBeGreaterThan(.9);
  expect(glow / births).toBeLessThan(1.1);
});
