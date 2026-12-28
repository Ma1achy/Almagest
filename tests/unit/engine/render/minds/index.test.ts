import { expect, it } from 'vitest';
import { filmMoment, SECOND, type Moment } from '../../../../../src/universe/time/clock';
import { createMindLevels, inspectMindsAt } from '../../../../../src/engine/render/minds';
import { FlatScene } from '../../../../../src/engine/render/debug-picture/scene';
import { makeFrame } from '../../../../../src/engine/render/frame/world';
import { defaultCamera, type CameraState } from '../../../../../src/engine/render/camera/flight/state';
import { childFrame, PC_PER_KM, universeFrame } from '../../../../../src/core/physics/frames/coordinates';
import { DayGrid, deserializeMindChanges, MindRegion, selectMindRecords, type MindChange, type MindRecord } from '../../../../../src/makers/life/minds';
import { GLYPHS } from '../../../../../src/engine/render/drawing/dots';
import { openPlace, plainPlace } from '../../../makers/life/minds/plain-place';

const EARTHS_YEAR = BigInt(Math.round(86400 * 365.2422)) * SECOND;
const day = (n: number) => BigInt(n) * 86400n * SECOND;
const everyone = (region: MindRegion, time: Moment) => region.allBeingsAt(time).map(({ record, ...rest }) => ({ ...rest, species: record.id }));
const same = (a: unknown, b: unknown) => { expect(a).toStrictEqual(b); };

it('leaves birds and deer out, and imagined life and peoples until asked for', () => {
  const ids = (o = {}) => selectMindRecords(o).map(r => r.id);
  expect(ids()).toEqual(['horse', 'boar', 'wolf', 'lizard']);
  expect(ids({ imagined: true, peoples: true })).toEqual([...ids(), 'reedhorn', 'twintail', 'ossar', 'kiln-folk']);
  expect(ids({ imagined: true, peoples: true }).some(id => /bird|deer/.test(id))).toBe(false);
});

it('gives the same bits jumped to, played at 30 and 240 pictures a second, backwards, one alone and a thousand years later', () => {
  const base = 47n * EARTHS_YEAR + day(133) + 34935n * SECOND, target = filmMoment(base, 60, 1 / 30);
  const wanted = everyone(openPlace(), target);
  expect(wanted.length).toBeGreaterThan(15);
  for (const [from, step] of [[45, 1 / 30], [440, 1 / 240]] as const) {
    const played = openPlace();
    for (let n = from; filmMoment(base, n, step) < target; n++) played.allBeingsAt(filmMoment(base, n, step));
    same(everyone(played, target), wanted);
  }
  const back = openPlace();
  for (let n = 5n; n > 0n; n--) back.allBeingsAt(target + n * SECOND / 4n);
  back.allBeingsAt(target + 1000n * EARTHS_YEAR);
  same([...wanted].reverse().map(b => { const { record, ...rest } = back.beingAt(b.id.key, target)!; return { ...rest, species: record.id }; }).reverse(), wanted);
});

it('keeps years with their sun and parts of a day whole, however long the world turns', () => {
  for (const [daySteps, yearSteps] of [[86400n * SECOND, EARTHS_YEAR], [10n, 3653n], [7n, 1000n]] as const) {
    const grid = new DayGrid(daySteps, yearSteps);
    for (const year of [-5000n, -1n, 0n, 1n, 1_000_000n]) {
      const late = grid.firstDay(year) * daySteps - year * yearSteps;
      expect(late >= 0n && late < daySteps).toBe(true);
      expect(grid.yearOf(grid.firstDay(year) * daySteps)).toBe(year);
      expect(grid.yearOf(grid.firstDay(year) * daySteps - 1n)).toBe(year - 1n);
    }
    for (const parts of [3, 12]) for (let n = -30n; n < 30n; n++) {
      const start = grid.windowStart(n, parts);
      if (start === grid.windowStart(n + 1n, parts)) continue;
      expect(grid.windowOf(start, parts)).toBe(n);
      expect(grid.windowOf(grid.windowStart(n + 1n, parts) - 1n, parts)).toBe(n);
    }
  }
});

it('changes nothing before the moment somebody changed something, and what follows after it', () => {
  const plain = openPlace(), book = plain.yearBook(2n), victim = book.deaths.filter(d => d.cause === 'hunted').at(-1)!, at = victim.at - day(20);
  const changed = openPlace(), before = at - 7n * SECOND, was = everyone(plain, before);
  const hunter = book.meetings.find(m => m.id === victim.meetingId)!.sideA.beingId;
  same(everyone(changed, before), was);
  changed.recordChange({ id: 'taken', kind: 'remove', at, beingKey: hunter.key });
  same(everyone(changed, before), was);
  same(changed.yearBook(2n).meetings.filter(m => m.start < at), book.meetings.filter(m => m.start < at));
  expect(changed.beingAt(hunter, at)).toBeNull();
  expect(changed.yearBook(2n).meetings.some(m => m.start > at && m.sideA.beingId.key === hunter.key)).toBe(false);
  expect(changed.yearBook(2n).deaths.find(d => d.id.key === victim.id.key)).toMatchObject({ cause: 'sickness', hunterId: null });
  expect(changed.yearBook(3n).holders.size).toBe(book.holders.size);
});

it('says what a saved list of changes lacks, and gives back a whole one', () => {
  const list: MindChange[] = [{ id: 'a', kind: 'scare', at: 5n, durationS: 3, placeM: [1, 2], radiusM: 9 }, { id: 'b', kind: 'market', at: 9n, placeM: [1, 2], radiusM: 9, goods: ['salt'] }];
  const region = openPlace();
  for (const change of list) region.recordChange(change);
  same(deserializeMindChanges(region.store.toJSON()), { ok: true, value: list });
  expect(deserializeMindChanges('[{"id":"a","kind":"scare","at":"5"}]')).toMatchObject({ ok: false, error: { kind: 'unreadable', why: expect.stringContaining('place') as string } });
  expect(deserializeMindChanges('[{"id":"late","at":"1e3"}]')).toMatchObject({ ok: false, error: { kind: 'unreadable', why: 'late: Choose a time on the universe clock' } });
  expect(deserializeMindChanges('{')).toMatchObject({ ok: false });
});

it('keeps numbers steady for a thousand years, more on richer land, none on bare', () => {
  const living = (y: number, year: bigint) => openPlace({}, { yieldKgCm2Yr: y }).livingAt(year * EARTHS_YEAR + day(150));
  expect(living(0, 1n)).toBe(0);
  expect(living(0.9, 1n)).toBeGreaterThan(living(0.1, 1n));
  const region = openPlace(), full = region.populations.reduce((n, p) => n + p.capacityTotal, 0), counts: number[] = [];
  for (let year = 0n; year < 1000n; year += 5n) counts.push(region.livingAt(year * EARTHS_YEAR + day(150)));
  const mean = (from: number) => counts.slice(from, from + 40).reduce((a, b) => a + b, 0) / 40;
  expect(Math.min(...counts)).toBeGreaterThan(0.45 * full);
  expect(Math.max(...counts)).toBeLessThanOrEqual(full);
  expect(Math.abs(mean(0) - mean(160)) / full).toBeLessThan(0.08);
}, 60_000);

it('follows one from beside its mother to its death, and tells who never was', () => {
  const region = openPlace(), birth = region.yearBook(5n).births.find(b => b.mother)!, found = region.followBeingLife(birth.id.key);
  if (!found.ok) throw Error(found.error.kind);
  const { bornAt, diedAt, id, mother } = found.value, hour = 3600n * SECOND;
  expect(region.beingAt(id, bornAt - 1n)).toBeNull();
  const young = region.beingAt(id, bornAt + hour)!, parent = region.beingAt(mother!, bornAt + hour)!;
  expect(young.shoulderHeightM).toBeLessThan(0.75 * young.record.body.shoulderM);
  expect(Math.hypot(young.positionM[0] - parent.positionM[0], young.positionM[1] - parent.positionM[1])).toBeLessThan(5 * young.record.body.spacingM);
  expect(region.beingAt(id, diedAt - SECOND)).not.toBeNull();
  expect(region.beingAt(id, diedAt + 1n)).toBeNull();
  expect(region.followBeingLife('world:3/steppe/horse:0:0@77.5')).toMatchObject({ ok: false, error: { kind: 'no-such-being' } });
});

it('costs no more after a jump of a thousand years than after a step, and nothing up close from afar', () => {
  const time = 3n * EARTHS_YEAR + day(140) + 40000n * SECOND, key = openPlace().allBeingsAt(time)[0]!.id;
  const cost = (jump: bigint) => {
    const region = openPlace();
    region.groupAt(key.speciesId, key.groupIndex, time);
    region.resetWorkCounters();
    region.groupAt(key.speciesId, key.groupIndex, time + jump);
    return region.work;
  };
  const step = cost(9n * SECOND), jump = cost(1000n * EARTHS_YEAR);
  expect(jump.companySteps).toBeLessThanOrEqual(2 * Math.max(step.companySteps, 481 * 24));
  expect(jump.windowPlansBuilt).toBeLessThanOrEqual(3);
  const far = openPlace(), sum = far.farSummaryAt(time);
  expect(far.work).toMatchObject({ companySteps: 0, meetingSteps: 0 });
  const near = far.allBeingsAt(time), doing: Record<string, number> = {};
  for (const b of near) doing[b.activity] = (doing[b.activity] ?? 0) + 1;
  expect(sum.doing).toMatchObject(doing);
  expect([sum.totalLiving, far.livingAt(time)]).toEqual([near.length, near.length]);
});

it('shelters from a storm that the happenings name, and says so', () => {
  const start = 2n * EARTHS_YEAR + day(100), storm = { id: 's', kind: 'storm', start, end: start + day(1), placeM: [0, 0], radiusM: 9000, strength: 1, label: 'the squall' } as const;
  const region = openPlace({}, { happenings: [storm] }), group = region.groupAt('horse', 0, start + 50000n * SECOND);
  if (!group.windowPlan.meeting) expect(group.members.map(m => [m.activity === 'shelter' || m.activity === 'travel', m.reason.includes('the squall')])).toEqual(group.members.map(() => [true, true]));
  expect(region.farSummaryAt(start + 50000n * SECOND).doing.shelter).toBeGreaterThan(0);
});

it('tells when a world has too few days in its year', () => {
  expect(MindRegion.open({ universeSeed: 1, regionAddress: 'x', faces: plainPlace({ yearDays: 1 }) })).toEqual({ ok: false, error: { kind: 'year-too-short', days: 1 } });
});

it('needs no code for a new kind', () => {
  const horse = selectMindRecords()[0]!, kept = JSON.stringify(horse), pony: MindRecord = { ...horse, id: 'pony', label: 'pony', body: { ...horse.body, massKg: 180, shoulderM: 1.1 } };
  const region = openPlace({ records: [pony] });
  expect(region.allBeingsAt(day(500)).every(b => b.record.id === 'pony')).toBe(true);
  expect(JSON.stringify(horse)).toBe(kept);
});

it('is one mark from far, a mark a group nearer, and everybody close by; the far does none of the near work', () => {
  const root = universeFrame(), frame = childFrame(root, { id: 'place', kind: 'body', unitPc: PC_PER_KM / 1000 }), time = 2n * EARTHS_YEAR + day(140) + 40000n * SECOND;
  const look = (heightM: number) => {
    const region = openPlace(), scene = new FlatScene(GLYPHS), flyPos: [number, number, number] = [0, 0, heightM];
    const camera: CameraState = { ...defaultCamera(1512, 945), mode: 'fly', winding: 1, flyQuat: [0, 0, 0, 1], fovYDeg: 60, flyPos };
    const world = { roots: ['minds'], levels: createMindLevels([{ region, frame }], { showTimeline: false, showDayLines: false }) };
    const reading = makeFrame(world, { address: 'x', time, camera, frames: { scene: frame, known: [frame] } }, { errorPx: 1, budget: 4096 }, scene);
    expect(reading.faults).toEqual([]);
    return { chosen: reading.chosen, marks: scene.marks.count, work: region.work, region };
  };
  const far = look(2e10), near = look(3000);
  expect(far).toMatchObject({ chosen: { minds: 1 }, marks: 1, work: { windowPlansBuilt: 0, companySteps: 0 } });
  expect(near.marks).toBe(near.region.livingAt(time));
  expect(inspectMindsAt(near.region, time)).toMatchObject({ totalLiving: near.marks, meetingsNotAsPlanned: [] });
});
