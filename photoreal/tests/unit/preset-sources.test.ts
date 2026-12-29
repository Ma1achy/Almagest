import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import * as chosen from '../../src/photometric/chosen-presets';
import * as generated from '../../src/photometric/generated/config';

const { PRESETS, SCENARIO_RECIPES, INHERITED, CHOSEN, CHOSEN_SCENARIOS } = chosen, { ELLIPTICAL_BASE, MERGER_BASE } = generated;

type Values = Record<string, unknown>;
type Table = Record<string, Record<string, [unknown, string]>>;
const table = JSON.parse(readFileSync(new URL('../../docs/preset-sources.json', import.meta.url), 'utf8')) as {
  sources: Record<string, string>; settings: string[]; heldOutNumbers: number[]; seedsOfHeldOutNumbers: Record<'presets' | 'scenarios', string[]>;
  presets: Table; bases: Table; scenarios: Table; inherits: Record<string, string[]>; retired: Record<'presets' | 'scenarios', Record<string, Values>>;
};
/** Values nobody wrote a source for, or that rest on no measurement (docs/provenance.md). This only ever goes down. */
const UNKNOWN = 597, OPEN = ['unknown', 'no measure'];

const recipes = Object.fromEntries(SCENARIO_RECIPES.map(s => [s.id, s.params as Values]));
const groups: [string, Record<string, Values>, Table][] = [
  ['presets', PRESETS as unknown as Record<string, Values>, table.presets],
  ['bases', { elliptical: ELLIPTICAL_BASE as Values, merger: MERGER_BASE as Values, start: INHERITED as unknown as Values }, table.bases],
  ['scenarios', recipes, table.scenarios],
];
/** What the table and the engine disagree on. */
const faults = (values: Record<string, Values>, entries: Table) => [...new Set([...Object.keys(values), ...Object.keys(entries)])].flatMap(id => {
  const own = values[id], held = entries[id];
  if (!own || !held) return [`${id}: ${own ? 'not in the table' : 'no longer in the engine'}`];
  const keys = new Set([...Object.keys(own).filter(k => !table.settings.includes(k)), ...Object.keys(held)]);
  return [...keys].flatMap(k => {
    if (!(k in own)) return [`${id}.${k}: no longer in the engine`];
    const row = held[k];
    if (!row) return [`${id}.${k}: no source`];
    if (JSON.stringify(row[0]) !== JSON.stringify(own[k])) return [`${id}.${k}: changed from ${JSON.stringify(row[0])} to ${JSON.stringify(own[k])}, and the source is still that of the old value`];
    return row[1] === 'unknown' || table.sources[row[1]] ? [] : [`${id}.${k}: source "${row[1]}" is not described`];
  });
});

describe('sources of the preset values', () => {
  it.each(groups)('%s: every value has its entry', (_, values, entries) => { expect(faults(values, entries)).toEqual([]); });
  it('unknown sources only become fewer', () => {
    const open = groups.flatMap(([, , t]) => Object.values(t).flatMap(v => Object.values(v))).filter(r => OPEN.includes(r[1])).length;
    expect(open, 'a new value needs a source; where one was found, lower UNKNOWN').toBe(UNKNOWN);
  });
  it('sees a new, a changed and a missing value', () => {
    const t: Table = { a: { bar: [1, 'unknown'] } };
    expect(faults({ a: { bar: 1, seed: 3 } }, t)).toEqual([]);
    expect(faults({ a: { bar: 1, ring: 2 } }, t)).toEqual(['a.ring: no source']);
    expect(faults({ a: { bar: 2 } }, t)[0]).toContain('changed');
    expect(faults({ a: {} }, t)).toEqual(['a.bar: no longer in the engine']);
    expect(faults({ a: { bar: 1 }, b: {} }, t)).toEqual(['b: not in the table']);
    expect(faults({ a: { bar: 1 } }, { a: { bar: [1, 'somewhere'] } })[0]).toContain('not described');
  });
  it('no further seed has the number of a held-out galaxy', () => {
    const named = (values: Record<string, Values>) => Object.keys(values).filter(k => table.heldOutNumbers.includes(values[k]!.seed as number)).sort();
    expect({ presets: named(groups[0]![1]), scenarios: named(recipes) }).toEqual(table.seedsOfHeldOutNumbers);
  });
  it('lists what each scene takes from the values under all of them', () => { expect(chosen.inherits()).toEqual(table.inherits); });
});

describe('values of ours over the generated ones', () => {
  const physical = (v: Values) => Object.fromEntries(Object.entries(v).filter(([k]) => !(chosen.SETTINGS as readonly string[]).includes(k)));
  // A file written anew by the generator: every number another one, and a key more in each.
  const anew = (v: object): Values => ({ ...Object.fromEntries(Object.entries(v).map(([k, x]) => [k, typeof x === 'number' ? x + 1 : x])), outerRing: .5, seed: 628 });
  it('come through whatever the generated file says', () => {
    const presets = chosen.presetsOver(Object.fromEntries(Object.entries(generated.PRESETS).map(([k, v]) => [k, anew(v)])) as never) as unknown as Record<string, Values>;
    for (const [id, v] of Object.entries(CHOSEN)) expect(physical(presets[id]!), id).toEqual(v);
    const again = Object.fromEntries(chosen.recipesOver(generated.SCENARIO_RECIPES.map(r => ({ ...r, params: anew(r.params) as never }))).map(r => [r.id, r]));
    for (const [id, v] of Object.entries(CHOSEN_SCENARIOS)) { expect(physical(again[id]!.params as Values), id).toEqual(v.params); expect(again[id]!.preset, id).toBe(v.preset); }
    expect(presets.flocculent!.outerRing).toBe(.5);
  });
  it('are what the engine uses, all of them and nothing else', () => {
    for (const [id, v] of Object.entries(CHOSEN)) expect(physical(PRESETS[id as keyof typeof PRESETS] as unknown as Values), id).toEqual(v);
    for (const [id, v] of Object.entries(CHOSEN_SCENARIOS)) expect(physical(recipes[id]!), id).toEqual(v.params);
  });
  it('hold an old number only where a source gives it again or nothing was measured', () => {
    // [preset or scenario, value]: the same as before. Any other old number that returns fails here.
    const same = (['presets', 'scenarios'] as const).flatMap(g => Object.entries(table.retired[g]).flatMap(([id, old]) => {
      const base = g === 'presets' ? id : SCENARIO_RECIPES.find(r => r.id === id)!.preset ?? '';
      const now: Values = { ...PRESETS[base as 'spiral'] as object, ...(g === 'presets' ? {} : recipes[id]) };
      return Object.keys(old).filter(k => now[k] === old[k]).map(k => `${g} ${id}.${k}: ${(table[g][id]![k] ?? table.presets[base]![k])![1]}`);
    }));
    expect(same).toMatchInlineSnapshot(`
      [
        "presets spiral.bulgeFlat: no measure",
        "presets spiral.thick: thickness SDSS",
        "presets spiral.halo: halo SDSS",
        "presets spiral.arms: arms GZ2",
        "presets spiral.armWidth: no measure",
        "presets spiral.barLen: unbarred",
        "presets spiral.ring: unbarred",
        "presets spiral.nRings: unbarred",
        "presets spiral.dust: dust law",
        "presets barred.thick: thickness SDSS",
        "presets barred.halo: halo SDSS",
        "presets barred.arms: arms GZ2",
        "presets barred.barAngleDeg: free",
        "presets barred.nRings: ring at bar end",
        "presets edge_on.bulge: classical bulge SDSS",
        "presets edge_on.halo: halo SDSS",
        "presets edge_on.arms: arms GZ2",
        "presets edge_on.barAngleDeg: free",
        "presets edge_on.nRings: no measure",
        "presets edge_on.warpAngleDeg: free",
        "scenarios rosse_hand_drawn_arms.arms: arms GZ2",
        "scenarios rosse_hand_drawn_arms.vary: no measure",
        "scenarios rosse_stellar_populations.arms: arms GZ2",
        "scenarios rosse_stellar_populations.dust: dust law",
        "scenarios rosse_layered_ring_ghost.arms: arms GZ2",
        "scenarios rosse_layered_ring_ghost.ring: no measure",
        "scenarios rosse_layered_ring_ghost.bar: no measure",
        "scenarios rosse_stellar_streams.bulgeSize: elliptical SDSS",
        "scenarios rosse_stellar_streams.streamStrength: no measure",
        "scenarios rosse_stellar_streams.streamCount: no measure",
        "scenarios rosse_stellar_streams.gcSwarm: no measure",
        "scenarios rosse_merger_parallel_tails.mStage: no measure",
        "scenarios rosse_merger_parallel_tails.mTilt: free",
        "scenarios rosse_merger_parallel_tails.mEcc: orbits simulated",
        "scenarios spiral.arms: arms GZ2",
      ]
    `);
  });
});
