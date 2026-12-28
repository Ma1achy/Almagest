import { valueOf } from '../../../../names/value';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';
import { keptBack, VoteService, type VotedGalaxy } from '../../../../../../src/makers/cosmos/galaxy/votes/service';
import { GALAXY_TYPE_NAMES, ofType, type GalaxyType } from '../../../../../../src/makers/cosmos/galaxy/votes/tools';
import vectors from './gz2-catalogue.json';

const file = readFileSync('public/votes/gz2.bin'), served: typeof fetch = async () => new Response(new Uint8Array(file));
const shares: number[] = [], service = new VoteService('votes', s => shares.push(s), served);
const sha = (b: Uint8Array | Float64Array | BigUint64Array) => createHash('sha256').update(Buffer.from(b.buffer, b.byteOffset, b.byteLength)).digest('hex');

it('unpacks to the same columns, places and numbers', async () => {
  const cat = valueOf(await service.catalogue()), want = vectors.sha256 as Record<string, string>; expect(shares.at(-1)).toBe(1);
  expect(cat.n).toBe(vectors.n); expect(Object.keys(cat.cols)).toEqual(vectors.fields);
  for (const f of vectors.fields) expect(sha(cat.cols[f]!), f).toBe(want[f]);
  for (const f of ['ra', 'dec', 'objid'] as const) expect(sha(cat[f]), f).toBe(want[f]);
  const counts = vectors.typeCounts as Record<string, number>, first = vectors.typeFirst as Record<string, number[]>;
  for (const t of GALAXY_TYPE_NAMES) { const all = valueOf(ofType(cat, t)); expect(all.length, t).toBe(counts[t]); expect(all.slice(0, 5), t).toEqual(first[t]); }
});
it('makes galaxies of the kind that was asked for, the same one each time', async () => {
  const at = (type: GalaxyType, draw: number) => service.answer({ do: 'random', type, draw }), N = 40;
  const share = async (type: GalaxyType, has: (g: VotedGalaxy['made']) => boolean) => {
    let n = 0;
    for (let k = 0; k < N; k++) {
      const g = (valueOf(await at(type, k / N)))!.made;
      for (const [name, v] of Object.entries(g.params)) if (typeof v === 'number') expect(Number.isFinite(v), name).toBe(true);
      n += +has(g);
    }
    return n / N;
  };
  const bar = (g: VotedGalaxy['made']) => g.params.bar > .3, arms = (g: VotedGalaxy['made']) => g.params.arms > 0 && g.params.armStrength > .35;
  expect(await share('barred', bar)).toBeGreaterThan(.65);
  expect(await share('smooth', bar)).toBeLessThan(.15);
  expect(await share('a spiral', arms)).toBeGreaterThan(.8);
  expect(await share('irregular', arms)).toBeLessThan(.1);
  expect(await share('edge-on', g => g.cameraPatch.inclDeg > 70)).toBe(1);
  expect(await share('ring', g => g.params.ring > .2)).toBe(1);
  expect(await share('merger', g => !!g.params.mergerActive)).toBeGreaterThan(.8);
  expect(valueOf(await at('merger', .3))).toEqual(valueOf(await at('merger', .3)));
});
it('finds one by its number and by its place, and never one that is kept back', async () => {
  const r = vectors.rows[1]!, g = (valueOf(await service.answer({ do: 'find', text: r.objid })))!; expect(g.objid).toBe(r.objid);
  expect((valueOf(await service.answer({ do: 'find', text: `${r.ra}, ${r.dec}` })))!.objid).toBe(r.objid);
  expect(valueOf(await service.answer({ do: 'find', text: '587722981741363299' }))).toBeNull();
  const cat = valueOf(await service.catalogue()); let held = 0;
  for (let i = 0; i < cat.n; i++) if (keptBack(cat.ra[i]!, cat.dec[i]!)) {
    held++;
    if (held < 12) expect(valueOf(await service.answer({ do: 'find', text: String(cat.objid[i]) }))).toBeNull();
  }
  expect(held).toBeGreaterThan(0);
});
