import { describe, expect, it } from 'vitest';
import { limbs } from '../../../../../src/makers/life/fauna/plans/anatomy';
import { fit, type Way } from '../../../../../src/makers/built/towns/architecture/way';
import { blend } from '../../../../../src/makers/shared/records/design/blend';
import { descentOf } from '../../../../../src/makers/shared/records/design/descent';
import { designs } from '../../../../../src/makers/shared/records/design/designs';
import { draw } from '../../../../../src/makers/shared/records/draw';
import type { Animal } from '../../../../../src/makers/shared/records/families/life/creature';
import { fits } from '../../../../../src/makers/shared/records/design/fits';
import type { DesignRecord, Place } from '../../../../../src/makers/shared/records/form';
import { lend } from '../../../../../src/makers/shared/records/design/lend';
import { inRange, numberAt, settingOf } from '../../../../../src/makers/shared/records/places';
import { systemsOf, unreached } from '../../../../../src/makers/shared/records/reach';
import { read, written } from '../../../../../src/makers/shared/records/design/recipe';
import { vary } from '../../../../../src/makers/shared/records/design/vary';
import { recordsAsked } from '../../../../../src/makers/shared/records/verb';
import UNREACHED from './unreached.json';

const bases = designs();
const got = (id: string): DesignRecord => { const r = bases.original(id); if (!r.ok) throw new Error(id); return r.value; };
const MILD: Place = { causes: { warmth: 285, pull: 8.5, air: 1.4e5, light: 1300, tech: 0.7 }, imagined: ['life', 'peoples'] };
const grownAll = (far: number): DesignRecord[] => bases.originals.flatMap(o => [1, 2].flatMap(seed => { const v = vary(o, seed, far, bases); return v.ok ? [v.value] : []; }));
const some = grownAll(0.7);

describe('variants keep the taste of their design', () => {
  it('nearly all hold their laws, and each number stays in its range', () => {
    expect(some.length).toBeGreaterThan(1.85 * bases.originals.length);
    for (const v of some) for (const [key, handle] of Object.entries(v.numbers)) if (handle.scale !== 'light') expect(inRange(handle, settingOf(v.body, handle)), `${v.recipe.base} ${key}`).toBe(true);
  });
  it('a coat moves as one: its marks keep their places against its ground', () => {
    const at = ['coat', 'body'], o = got('creature:threestep'), v = vary(o, 4, 1, bases);
    if (!v.ok) throw new Error('refused');
    const share = (body: unknown, i: number) => numberAt(body, [...at, 'back', i]) / numberAt(body, [...at, 'belly', i]);
    expect(numberAt(v.value.body, [...at, 'back', 0])).not.toBe(numberAt(o.body, [...at, 'back', 0]));
    for (const i of [0, 1, 2]) expect(share(v.value.body, i)).toBeCloseTo(share(o.body, i), 9);
  });
  it('a legged body stands on its feet and its legs carry its weight', () => {
    const foot = (a: Animal) => Math.min(...limbs(a.plan).filter(l => l.a.does === 'bear').flatMap(l => l.st.map(s => s.p[2])));
    const own = got('creature:threestep').body as Animal, held = [1, 2, 3, 4, 5, 6].flatMap(seed => { const v = vary(got('creature:threestep'), seed, 0.8, bases); return v.ok ? [v.value.body as Animal] : []; });
    expect(held.length).toBeGreaterThan(3);
    for (const animal of held) expect(foot(animal)).toBeCloseTo(foot(own) * animal.plan.cell / own.plan.cell, 5);
  });
  it('one grown larger in every length has legs thicker than its size alone gives', () => {
    const o = got('creature:threestep'), GROWN = 1.2, numbers = Object.fromEntries(Object.entries(o.numbers).flatMap(([k, h]) => { const v = settingOf(o.body, h); return h.unit === 'm' && typeof v === 'number' ? [[k, v * GROWN]] : []; }));
    const big = read(JSON.stringify({ v: 1, base: o.id, lent: [], numbers, choices: {} }), bases);
    if (!big.ok) throw new Error(JSON.stringify(big.error));
    const legs = (a: Animal) => a.plan.axes.filter(x => x.does === 'bear').map(x => x.w[0]!);
    legs(big.value.body as Animal).forEach((w, i) => expect(w / legs(o.body as Animal)[i]!).toBeGreaterThan(GROWN * Math.sqrt(GROWN)));
  });
  it('a building made of two still sheds water', () => {
    for (const from of ['fach-frame', 'sod-stave']) {
      const v = lend(got('building:alpine-loft'), 'roof', `building:${from}`, 'roof', bases);
      expect(v.ok && fit(v.value.body as Way).why).toEqual([]);
    }
  });
});

describe('names', () => {
  it('nothing grown carries the name of an original, anywhere in it but in its descent', () => {
    const namesOf = (list: readonly DesignRecord[]) => list.flatMap(o => [o.name, o.id.split(':')[1]!]).filter(n => n.length > 3).map(n => n.toLowerCase());
    const allNames = namesOf(bases.originals);
    for (const v of some) {
      const ownNames = namesOf(bases.ofKind(v.kind));
      const { near: _, movers: __, look: ___, ...whole } = v.body as Readonly<Record<string, unknown>>, body = v.recipe.base.match(/^(base|base-kind|craft|instrument|alien-machine|green|little):/) ? { id: whole.id, name: whole.name, base: whole.base, what: whole.what } : whole;
      const titleWords = new Set(JSON.stringify([v.id, v.name]).toLowerCase().match(/"[^"]+"/g)?.map(w => w.slice(1, -1)));
      const bodyWords = new Set(JSON.stringify(Object.hasOwn(body, 'plan') && v.kind === 'creature' ? (v.body as Animal).plan.name : { ...body, stores: '', ...body === whole && { base: '' } }).toLowerCase().match(/"[^"]+"/g)?.map(w => w.slice(1, -1)));
      expect(allNames.filter(n => titleWords.has(n)), v.recipe.base).toEqual([]);
      expect(ownNames.filter(n => bodyWords.has(n)), v.recipe.base).toEqual([]);
    }
  });
  it('the owner\'s design is his alone, and stays as he wrote it', () => {
    const was = structuredClone(got('world:rock-world')), v = [1, 2, 3, 4, 5, 6].flatMap(s => { const r = vary(got('world:rock-world'), s, 1, bases); return r.ok ? [r.value] : []; });
    expect(v.length).toBeGreaterThan(0);
    for (const x of v) expect([x.author, /rock/.test(x.name + x.id)]).toEqual(['grown', false]);
    expect(got('world:rock-world')).toEqual(was);
  });
  it('what lives among the stones is not told of', () => {
    const list = recordsAsked({ args: ['list'], flags: {} }, bases);
    expect(JSON.stringify(list)).not.toMatch(/boulder|lith\b|living (rock|stone)/i);
    expect(JSON.stringify(bases.originals.map(o => [o.id, o.name, o.goesWith]))).not.toMatch(/boulder|lith\b/i);
  });
});

describe('star life', () => {
  const STAR: Place = { where: 'star', causes: { time: 4.6 }, imagined: ['life'] };
  it('is by name the owner\'s, with credit, and is asked for only where imagined life is on', () => {
    expect([got('creature:astrophage').name, got('creature:taumoeba').name]).toEqual(['Astrophage', 'Taumoeba']);
    expect(recordsAsked({ args: ['show', 'creature:astrophage'], flags: {} }, bases)).toMatchObject({ ok: true, answer: { credit: expect.stringContaining('Andy Weir') } });
    expect(fits(got('creature:astrophage'), STAR).score).toBeGreaterThan(0);
    expect(fits(got('creature:astrophage'), { ...STAR, imagined: [] }).score).toBe(0);
  });
  it('is never drawn on the ground, nor a land animal on a star', () => {
    for (let seed = 0; seed < 40; seed++) for (const [place, home] of [[MILD, undefined], [STAR, 'star']] as const) {
      const one = draw('creature', place, seed, bases);
      expect(one.ok && got(one.value.record.recipe.base).where).toBe(home);
    }
  });
  it('varies and blends in the one mixer, and its light keeps the lines of carbon dioxide', () => {
    const v = vary(got('machine:living-astrophage-drum'), 3, 1, bases), was = got('machine:living-astrophage-drum').body as { numbers: Record<string, number> };
    if (!v.ok) throw new Error(v.error.kind);
    const now = (v.value.body as typeof was).numbers;
    expect(now['outerDiameterM']).not.toBe(was.numbers['outerDiameterM']);
    expect([now['lureBandShortUm'], now['lureBandLongUm']]).toEqual([was.numbers['lureBandShortUm'], was.numbers['lureBandLongUm']]);
    expect(blend('creature:loose-whirl', 'creature:weir', 0.5, 1, bases).ok).toBe(false);
  });
});

it('two of a family blend at any share, whichever parts are lent', () => {
  for (const [first, second] of [['creature:loose-whirl', 'creature:wound-helix'], ['creature:astrophage', 'creature:lantern'], ['creature:splitting-helix', 'creature:loose-whirl'], ['creature:astrophage-two-core-carrier', 'creature:thermal-drifter'], ['creature:taumoeba', 'creature:netter']] as const)
    for (const share of [0.2, 0.5, 0.8]) for (const seed of [1, 2, 3, 4]) { const v = blend(first, second, share, seed, bases); expect(v.ok || v.error, `${first} ${second} ${share} ${seed}`).toBe(true); }
});

describe('one recipe, one thing', () => {
  it('is read back bit for bit, asked in any order', () => {
    const again = some.map(v => written(v)).reverse().map(text => read(text, bases)).reverse();
    again.forEach((r, i) => expect(r.ok && JSON.stringify(r.value)).toBe(JSON.stringify(some[i])));
  });
  it('also when varied twice, lent and blended', () => {
    const lent = lend(got('building:alpine-loft'), 'roof', 'building:fach-frame', 'roof', bases), twice = lent.ok ? vary(lent.value, 5, 0.5, bases) : lent, thrice = twice.ok ? vary(twice.value, 6, 0.5, bases) : twice;
    const mixed = blend('building:alpine-loft', 'building:fach-frame', 0.4, 3, bases);
    for (const made of [thrice, mixed]) {
      if (!made.ok) throw new Error(made.error.kind);
      expect(read(written(made.value), bases)).toEqual(made);
      expect(descentOf(made.value, bases).bases.reduce((sum, b) => sum + b.share, 0)).toBeCloseTo(1, 12);
    }
    expect(mixed.ok && descentOf(mixed.value, bases).bases.map(b => b.id)).toEqual(['building:alpine-loft', 'building:fach-frame']);
  });
  it('is small', () => expect(Math.max(...some.filter(v => v.kind === 'building').map(v => written(v).length))).toBeLessThan(900));
});

describe('refusals say why', () => {
  const kindOf = (r: ReturnType<typeof read>) => r.ok ? 'made' : r.error.kind;
  const house = { v: 1, base: 'building:alpine-loft', lent: [], numbers: {}, choices: {} };
  it.each([
    ['{', 'bad-recipe'], [JSON.stringify({ ...house, v: 9 }), 'bad-recipe'], [JSON.stringify({ ...house, base: 'nobody' }), 'unknown-design'],
    [JSON.stringify({ ...house, numbers: { width: 900 } }), 'out-of-range'], [JSON.stringify({ ...house, numbers: { wings: 2 } }), 'no-handle'],
    [JSON.stringify({ ...house, choices: { 'roof cover': 'gold' } }), 'no-such-choice'], [JSON.stringify({ ...house, lent: [{ slot: 'roof', from: 'building:fach-frame', fromSlot: 'wall' }] }), 'does-not-fit'],
    [JSON.stringify({ ...house, lent: [{ slot: 'roof', from: 'creature:weir', fromSlot: 'back' }] }), 'unlike-kinds'],
    [JSON.stringify({ v: 1, base: 'world:rock-world', lent: [], numbers: { 'air pressure': 7e6 }, choices: {} }), 'breaks-law'],
  ])('%s', (text, kind) => expect(kindOf(read(text, bases))).toBe(kind));
  it('an amount that is none', () => { expect(kindOf(vary(got('building:alpine-loft'), 1, NaN, bases))).toBe('bad-amount'); expect(kindOf(blend('building:alpine-loft', 'building:fach-frame', 2, 1, bases))).toBe('bad-amount'); });
});

describe('what a place draws', () => {
  it('fits it, is a variant and never an original, and is the same each time', () => {
    for (const kind of ['creature', 'building', 'world'] as const) for (let seed = 0; seed < 12; seed++) {
      const one = draw(kind, MILD, seed, bases);
      if (!one.ok) throw new Error(`${kind} ${seed} ${JSON.stringify(one.error)}`);
      expect(one.value.record.author).toBe('grown');
      expect(fits(got(one.value.record.recipe.base), MILD).score).toBeGreaterThan(0);
      expect(draw(kind, MILD, seed, bases)).toEqual(one);
    }
  });
  it('nothing imagined where that is off, and the reason', () => {
    const none = draw('creature', { ...MILD, imagined: [] }, 1, bases);
    expect(none.ok || none.error).toMatchObject({ kind: 'nothing-fits', why: 'imagined life is off' });
  });
  it('what is not known is told and refuses nothing', () => expect(fits(got('building:alpine-loft'), { causes: { warmth: 280 }, imagined: [] })).toEqual({ score: 1, why: [], unknown: ['pull', 'air', 'tech'] }));
  it('every design is within reach of some generated world, but for those listed; the list only shrinks', () => expect(unreached(bases, systemsOf(96))).toEqual(UNREACHED));
});

it('the verb answers each action and says what is wrong', () => {
  const ask = (...args: string[]) => recordsAsked({ args, flags: { place: 'warmth=285,pull=8.5,air=140000,life' } }, bases);
  for (const args of [['list', 'world'], ['show', 'world:sel'], ['fits', 'world:sel'], ['vary', 'world:sel', '3'], ['lend', 'building:alpine-loft', 'roof', 'building:fach-frame'], ['blend', 'building:alpine-loft', 'building:fach-frame'], ['draw', 'creature', '2'], ['sheet', 'building:black-tent']]) expect(ask(...args).ok, args.join(' ')).toBe(true);
  expect(ask('vary', 'nobody')).toEqual({ ok: false, says: 'No design is called nobody' });
  expect(ask('dance').ok).toBe(false);
});
