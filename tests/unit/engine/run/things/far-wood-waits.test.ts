import { expect, it } from 'vitest';
import type { AnyKind, Cell } from '../../../../../src/engine/run/things/kind';
import { ItemIndex, type Seen } from '../../../../../src/engine/run/things/items';
import { cellKey } from '../../../../../src/engine/run/things/kind';
import { outOfRange } from '../../../../../src/engine/run/level/choose';
import { cellMiddle, inCell, Placer, placing, type NearGround, type PlaceAsk } from '../../../../../src/engine/run/things/place';
import { Comings } from '../../../../../src/engine/run/level/comings';
import { GivingWay } from '../../../../../src/engine/run/level/gives-way';
import { arrivalStep } from '../../../../../src/engine/run/level/passing';
import { INSTANCE_WORDS } from '../../../../../src/engine/render/crowds/types';
import { stepThings, takersReady } from '../../../../../src/engine/render/things/parts';
import type { SolidItem } from '../../../../../src/engine/render/things/scene';
import { farWood } from '../../../../../src/kinds/life/forest-canopy/world';
import { template } from '../../../../../src/kinds/shared/template/world';

const radiusM = 6e6, ground: NearGround = { body: 'a', frame: 'a/ground', radiusM, gravity: 9.8, seed: 1, eyeM: [0, 0, radiusM + 2] };
const NEAR_M = 100;
const post = (id: string, layers: NonNullable<AnyKind['place']>['layers'], rangeM?: AnyKind['rangeM']): AnyKind => ({ ...template, id, reachM: () => 20, ...rangeM && { rangeM }, place: { layers,
  *items(_ctx: unknown, c: Cell) { yield { n: 0, place: { frame: c.frame, offset: inCell(c, .5, .5).map(x => x * radiusM) as [number, number, number], turn: [0, 0, 0, 1] }, data: {} }; } } }) as unknown as AnyKind;
const tree = post('tree', [{ cellM: 60, reachM: 200 }]), far = post('far-wood', [{ cellM: 130, reachM: 400, givesWay: { near: [{ kind: 'tree' }] } }], () => [NEAR_M, Infinity]);
const offM = (a: Cell, b: Cell) => Math.hypot(...cellMiddle(a, radiusM).dir.map((x, i) => (x - cellMiddle(b, radiusM).dir[i]!) * radiusM));

function world() {
  const source = placing([tree, far]), index = new ItemIndex(), placer = new Placer(index), held = new Set<string>(), asks = new Map<string, PlaceAsk>();
  const key = (ask: PlaceAsk) => `${ask.kind}|${cellKey(ask.cell)}`, done = new Set<string>();
  const jobs = { begin() {}, retain() {}, hopeless: () => false, ask: (_: unknown, _job: string, data: PlaceAsk) => { asks.set(key(data), data); return ''; },
    take: () => [...asks].filter(([name]) => !held.has(name) && !done.has(name)).map(([name, data]) => { done.add(name); return { key: names.get(name)!, made: source.jobs!.cell!.run(data) as { items: unknown[] } }; }) };
  const names = new Map<string, string>();
  const asked = jobs.ask;
  jobs.ask = (s, job, data) => { names.set(key(data), (s as { id: string }).id + '|' + job + '|' + JSON.stringify(data)); return asked(s, job, data); };
  return { index, placer, held, asks, names, update: () => placer.update([tree, far], [ground], () => ({}), () => jobs as never, source) };
}

it('keeps the far wood over each place whose near trees are not placed, and over no other', async () => {
  const { jobKey } = await import('../../../../../src/engine/run/jobs/queue');
  const { index, placer, held, asks, names, update } = world(), source = placing([tree, far]);
  update();
  for (const [name, ask] of asks) names.set(name, jobKey(source, 'cell', ask));
  const trees = [...asks.values()].filter(({ kind }) => kind === 'tree'), late = trees[Math.floor(trees.length / 2)]!;
  held.add(`tree|${cellKey(late.cell)}`);
  for (let i = 0; i < 4; i++) { update(); for (const [name, ask] of asks) names.set(name, jobKey(source, 'cell', ask)); }
  const woods = [...index.all()].filter(({ kind }) => kind.id === 'far-wood'), holding = woods.filter(({ holds }) => holds);
  expect(woods.length).toBeGreaterThan(10);
  expect(holding.length).toBeGreaterThan(0);
  expect(holding.length).toBeLessThan(woods.length / 2);
  const reach = (a: Cell, b: Cell) => cellMiddle(a, radiusM).reachM + cellMiddle(b, radiusM).reachM;
  for (const wood of woods) expect(!!wood.holds).toBe(offM(wood.cell, late.cell) < reach(wood.cell, late.cell));
  const near = (entry: (typeof woods)[number]) => outOfRange({ entry, originM: 10, distM: 0 } as unknown as Seen);
  expect(near(holding[0]!)).toBe(false);
  expect(near(woods.find(({ holds }) => !holds)!)).toBe(true);
  held.clear();
  update();
  update();
  expect(placer.awaiting.size).toBe(0);
  expect([...index.all()].some(({ holds }) => holds)).toBe(false);
});

const item = (key: string, form: number): SolidItem => { const placed = new Float32Array(INSTANCE_WORDS); new Uint32Array(placed.buffer)[16] = form; return { key, frame: 'a', at: [0, 0, 0], radiusM: 1, words: new Uint32Array(1), placed }; };
it.each([false, true])('never lets a wood stand open while the shader of its trees is made: far and near trees together cover every pixel (out of range meanwhile %s)', drops => {
  const comings = new Comings<SolidItem>(), ways = new GivingWay(), wood = item('a|8|0,1,1|0|far-wood|0', 0), oak = item('a|9|0,2,2|3|tree|0', 1);
  const programs = [{ id: 'far-wood', source: '', givesWay: { near: [{ kind: 'tree' }] } }, { id: 'tree', source: '' }];
  let before = 0;
  const look = (nowS: number, isReady: boolean, items: readonly SolidItem[]) => {
    const wanted = new Map(items.map(one => [one.key, one])), drawn = [...comings.drawn(wanted).values()], passes = [true, isReady || 'coming' as const];
    const takes = takersReady(programs, passes, new Map());
    stepThings(comings, drawn, [true, isReady], true, nowS, one => takes(one, 'near') && takes(one, 'far'));
    ways.step(drawn, takes, arrivalStep(nowS, before), ({ key }) => wanted.has(key));
    before = nowS;
    const [from, to] = comings.shows(wood.key), [begins, ends] = comings.shows(oak.key), byDistance = 0;
    return { far: (to - from) * (1 + (byDistance - 1) * ways.of(wood.key)[0]), near: ends - begins };
  };
  look(0, false, [wood]);
  for (let frame = 1; frame < 200; frame++) {
    const { far: shown, near } = look(frame / 60, frame > 120, drops && frame > 20 ? [oak] : [wood, oak]);
    expect(shown + near, `frame ${frame}`).toBeGreaterThan(.99);
    if (frame <= 120) expect(shown).toBe(1);
  }
});

it('names for each layer of the far wood who takes over from it, on the near side and the far', () => {
  const ways = farWood.place!.layers.map(({ givesWay }) => givesWay);
  expect(ways.map(way => way?.near?.[0]!.kind)).toEqual(['tree', 'tree', 'far-wood', 'far-wood']);
  expect(ways.slice(0, 2).every(way => way?.far?.[0]!.layers?.includes(2))).toBe(true);
});
