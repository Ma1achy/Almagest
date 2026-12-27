import { expect, it } from 'vitest';
import { ItemIndex } from '../../../../src/engine/things/items';
import { Jobs } from '../../../../src/engine/jobs';
import { cellKey, type AnyKind, type Cell } from '../../../../src/engine/kind';
import { inCell, Placer, placing, type NearGround, type PlaceAsk } from '../../../../src/engine/place';
import { tree } from '../../../../src/kinds/tree/world';
import { farWood } from '../../../../src/kinds/far-wood/world';
import { herb } from '../../../../src/kinds/herb/world';
import { WORLD_KINDS } from '../../../../src/kinds/world';
import { FlatThings } from '../../../../src/session/things/index';

const R = 6e6, later = () => new Promise(r => setImmediate(r));
const ground = (body: string, eastM = 0): NearGround => { const l = Math.hypot(eastM, R); return { body, frame: `${body}/ground`, radiusM: R, gravity: 9.8, seed: 1, eyeM: [eastM / l * (R + 2), 0, R / l * (R + 2)] }; };
const post = (id: string, fields?: AnyKind['fields']) => ({ id, fields, reachM: () => 1, place: { layers: [{ cellM: 100, reachM: 150 }],
  *items(ctx: { settings: unknown }, c: Cell) { yield { n: 0, place: { frame: c.frame, offset: inCell(c, .5, .5).map(x => x * R), turn: [0, 0, 0, 1] }, data: { settings: ctx.settings } }; } } }) as unknown as AnyKind;
const plain = post('plain'), shaded = post('shaded', { reads: ['cover'] }), rock = post('rock'),
  shade = post('shade', { owns: [{ id: 'shade', field: 'cover', value: () => ({ share: 1, heightM: 1, light: 0 }) }] });

function visit() {
  const made: PlaceAsk[] = [], index = new ItemIndex(), placer = new Placer(index);
  const source = placing([plain, shaded, rock, shade]), jobs = new Jobs({ size: 2, stop() {}, run: async (_s, _j, data) => { made.push(data as PlaceAsk); return source.jobs!.cell!.run(data) as object; } });
  const settings: Record<string, Record<string, unknown>> = {};
  /** Updates until all is made; says what was made on the way, and checks that nothing that stood was taken away meanwhile. */
  async function until(kinds: AnyKind[], grounds: NearGround[]) {
    const from = made.length, stood = [...index.all()].filter(e => grounds.some(g => g.frame === e.cell.frame) && kinds.includes(e.kind)).map(e => e.key);
    for (let i = 0; i < 200; i++) {
      placer.update(kinds, grounds, k => settings[k.id] ?? {}, () => jobs, source);
      const now = new Set([...index.all()].map(e => e.key));
      expect(stood.filter(key => !now.has(key))).toEqual([]);
      if (placer.idle && i > 2) break;
      await later();
    }
    expect(placer.idle).toBe(true);
    return made.slice(from);
  }
  return { until, settings, index, jobs };
}

it('makes again only what follows from what changed', async () => {
  const { until, settings, index, jobs } = visit(), here = ground('a');
  const cells = (await until([plain, shaded], [here])).length / 2;
  expect(cells).toBeGreaterThan(4);
  const of = (asks: PlaceAsk[], kind: string, frame = 'a/ground') => asks.filter(a => a.kind === kind && a.cell.frame === frame).length;

  // One step of the clock: the same worlds in new records.
  expect(await until([plain, shaded], [ground('a', 1e-3)])).toEqual([]);
  // One more world near.
  const second = await until([plain, shaded], [here, ground('b')]);
  expect(second.filter(a => a.cell.frame === 'a/ground')).toEqual([]);
  expect(second.length).toBeLessThanOrEqual(2 * cells);
  // One setting of one kind.
  settings.plain = { amount: .5 };
  const changed = await until([plain, shaded], [here]);
  expect([of(changed, 'plain'), of(changed, 'shaded'), changed.length]).toEqual([cells, 0, cells]);
  expect([...index.all()].filter(e => e.kind === plain).map(e => (e.item.data as { settings: { amount: number } }).settings.amount)).toEqual(Array(cells).fill(.5));
  // A kind that makes no field comes: only its own cells.
  const rocks = await until([plain, shaded, rock], [here]);
  expect([of(rocks, 'rock'), rocks.length]).toEqual([cells, cells]);
  // The maker of a field comes: its own cells, and those of the one that reads the field.
  const shadows = await until([plain, shaded, rock, shade], [here]);
  expect([of(shadows, 'shade'), of(shadows, 'shaded'), shadows.length]).toEqual([cells, cells, 2 * cells]);
  jobs.stop();
});

it('leaves what was placed standing when a thing is put or taken by hand', () => {
  const jobs = new Jobs({ size: 1, stop() {}, run: () => new Promise(() => {}) }), flat = new FlatThings(jobs, () => {});
  const things = (flat as unknown as { things: { index: ItemIndex } }).things, kinds = [tree, farWood, herb];
  const cell = (i: number): Cell => ({ frame: 'a/ground', level: 10, at: [0, i, 0] }), item = { n: 0, place: { frame: 'a/ground', offset: [0, 0, R], turn: [0, 0, 0, 1] }, data: { reachM: 1 } };
  const marker = WORLD_KINDS.find(k => k.id === 'herb')!;
  things.index.put(cell(1), kinds[0]!, [item as never]);
  const placed = [...things.index.all()][0]!;
  const sent = { cell: cell(1), kind: placed.kind.id, item: placed.item };
  flat.set({ override: null, entries: [sent, { cell: cell(2), kind: marker.id, item: item as never }] });
  expect([...things.index.all()].map(e => cellKey(e.cell))).toEqual([cellKey(cell(1)), cellKey(cell(2))]);
  flat.set({ override: null, entries: [sent] });
  expect([...things.index.all()].map(e => cellKey(e.cell))).toEqual([cellKey(cell(1))]);
  expect((flat as unknown as { things: object }).things).toBe(things);
  jobs.stop();
});
