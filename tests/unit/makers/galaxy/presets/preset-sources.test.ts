import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { ELLIPTICAL_BASE, MERGER_BASE, SCENARIO_RECIPES } from '../../../../../src/makers/galaxy/presets/scenario-recipes';
import { PRESETS } from '../../../../../src/makers/galaxy/presets/galaxies';

type Values = Record<string, unknown>;
type Table = Record<string, Record<string, [unknown, string]>>;
const table = JSON.parse(readFileSync(new URL('../../../../../docs/preset-sources.json', import.meta.url), 'utf8')) as {
  sources: Record<string, string>; settings: string[]; heldOutNumbers: number[]; seedsOfHeldOutNumbers: Record<'presets' | 'scenarios', string[]>;
  presets: Table; bases: Table; scenarios: Table;
};
/** Values nobody wrote a source for (docs/provenance.md). This only ever goes down. */
const UNKNOWN = 663;

const recipes = Object.fromEntries(SCENARIO_RECIPES.map(s => [s.id, s.params as Values]));
const groups: [string, Record<string, Values>, Table][] = [
  ['presets', PRESETS as unknown as Record<string, Values>, table.presets],
  ['bases', { elliptical: ELLIPTICAL_BASE as Values, merger: MERGER_BASE as Values }, table.bases],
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
    const open = groups.flatMap(([, , t]) => Object.values(t).flatMap(v => Object.values(v))).filter(r => r[1] === 'unknown').length;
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
});
