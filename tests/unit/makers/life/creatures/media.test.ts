import { describe, expect, it } from 'vitest';
import { bodyOf, getBaseBodyDesign, listBaseBodyDesigns, MEDIA, moverOfBody, resolveWorldLimits, speciesFromWeb, type BodySpeciesInput, type GrownBody, type IndividualSpec, type Medium } from '../../../../../src/makers/life/creatures';
import { earthLandFaunaBases } from '../../../../../src/makers/life/biospheres/bases/land-fauna';
import { alike } from '../../../../../src/makers/life/biospheres/habitat/media';
import type { PlaceSpecies } from '../../../../../src/makers/life/biospheres/web';
import { speciesMedia } from '../../../../../src/engine/simulate/creatures/habitat';
import { CASTS } from '../../../../../src/makers/life/creatures/cast/bodies';
import { readBones } from '../../../../../src/makers/life/creatures/cast/bones';
import { limbs } from '../../../../../src/makers/life/fauna/plans/anatomy';
import { DESIGNS } from '../../../../../src/makers/life/fauna/plans/bodies';
import { designs } from '../../../../../src/makers/shared/records/design/designs';
import { movers } from '../../../../../src/makers/shared/records/families/mover';
import { vary } from '../../../../../src/makers/shared/records/design/vary';
import { compileBody } from '../../../../../src/makers/shared/motion/record';
import { poseBodyAt } from '../../../../../src/engine/simulate/motion/pose';
import { WAY_FIELD_SPECS } from '../../../../../src/makers/built/ways/record';
import { steps } from '../../../../../src/universe/time/clock';

const EARTH = resolveWorldLimits();
const grown = (ask: BodySpeciesInput, who?: IndividualSpec): GrownBody => { const made = bodyOf(ask, who); if (!made.ok) throw new Error(`${ask.id}: ${JSON.stringify(made.error)}`); return made.value; };
const base = (id: string, who?: IndividualSpec): GrownBody => { const d = getBaseBodyDesign(id); if (!d.ok) throw new Error(id); const { kind, trophic, referenceMassKg: massKg, referenceHeightM: heightM, referenceLengthM: lengthM } = d.value; return grown({ id, seed: 1, baseId: id, kind, trophic, massKg, heightM, lengthM }, who); };
function placesOf({ joints }: GrownBody): (readonly number[])[] {
  const at = new Map<string, readonly number[]>();
  for (const { id, parent, restOffsetM } of joints) at.set(id, parent === null ? [0, 0, 0] : at.get(parent)!.map((v, k) => v + restOffsetM[k]!));
  return [...at.values()];
}
const lives = (b: GrownBody): Medium[] => MEDIA.filter(m => b.living.ways[m].share > 0.1);

const MIXES: readonly (readonly Medium[])[] = [['land'], ['water'], ['air'], ['land', 'water'], ['land', 'air'], ['water', 'air'], ['land', 'water', 'air']];
const mixed = (mix: readonly Medium[], seed: number, who?: IndividualSpec) => grown({ id: mix.join('-'), seed, massKg: 2, heightM: 0.35, media: Object.fromEntries(mix.map(m => [m, 1])) }, who);

describe('land, water and air, alone and mixed', () => {
  for (const mix of MIXES) it(`${mix.join(', ')}: lives in just these, whatever its seed`, () => { for (let seed = 1; seed <= 40; seed++) expect(lives(mixed(mix, seed)), `seed ${seed}`).toEqual([...mix]); });
  it('a mixture pays for it in each of its media', () => {
    const over = (mix: readonly Medium[], m: Medium) => mixed(mix, 5).living.ways[m].overBest;
    expect(over(['land', 'water'], 'land')).toBeGreaterThan(over(['land'], 'land'));
    expect(over(['land', 'water'], 'water')).toBeGreaterThan(over(['water'], 'water'));
    expect(over(['water', 'air'], 'air')).toBeGreaterThan(over(['air'], 'air'));
  });
  for (const mix of MIXES) it(`${mix.join(', ')}: a year and a life go without a leap`, () => {
    const STEPS = 200, follow = (who: (share: number) => IndividualSpec) => { let was: GrownBody | undefined; for (let i = 0; i <= STEPS; i++) { const now = mixed(mix, 5, who(i / STEPS)); if (was) for (const m of MEDIA) expect(Math.abs(now.living.now[m] - was.living.now[m]), `${m} at ${i}`).toBeLessThan(0.08); was = now; } };
    follow(seasonPhase => ({ seed: 3, ageShare: 0.6, seasonPhase }));
    follow(ageShare => ({ seed: 3, ageShare, seasonPhase: 0.4 }));
  });
});

describe('known animals', () => {
  it.each([['trout', ['water']], ['crocodile', ['land', 'water']], ['green-turtle', ['land', 'water']], ['common-frog', ['land', 'water']], ['quetzalcoatlus', ['land', 'air']], ['horse', ['land']]] as const)('%s lives in %j', (id, media) => expect(lives(base(id))).toEqual([...media]));
  it('a frog begins in the water on gills and leaves it on lungs and skin', () => {
    const young = base('common-frog', { seed: 1, ageShare: 0.01 }).living, old = base('common-frog', { seed: 1, ageShare: 0.6 }).living;
    expect(young.now.water).toBeGreaterThan(0.95); expect(young.breath.gills).toBeGreaterThan(0.95); expect(old.breath.gills).toBeLessThan(0.05); expect(old.breeds).toBe('water');
  });
  it('a turtle feeds in the water and breeds on land', () => { const { feeds, breeds } = base('green-turtle').living; expect([feeds, breeds]).toEqual(['water', 'land']); });
});

describe('one body, one set of numbers for its ways', () => {
  it('fills the record of a mover within its bounds and laws', () => {
    for (const mix of MIXES) {
      const body = mixed(mix, 5), mover = moverOfBody(body, EARTH), { land, water, air } = mover.parts;
      expect([land.enabled, water.canSwim && body.living.ways.water.share > 0, air.enabled], mix.join()).toEqual((['land', 'water', 'air'] as const).map(m => mix.includes(m)));
      expect(mover.parts.body.massKg).toBe(body.totalMassKg);
      for (const law of movers.laws) expect(law.judge(mover, mover), law.name).toEqual({ holds: true });
    }
    for (const d of listBaseBodyDesigns().filter(b => b.kind === 'animal')) for (const [part, own] of Object.entries(moverOfBody(base(d.id), EARTH).parts)) for (const [key, value] of Object.entries(own)) if (typeof value === 'number') { const [least, most] = WAY_FIELD_SPECS[`${part}.${key}`]!.range; expect(value >= least && value <= most, `${d.id} ${part}.${key} ${value}`).toBe(true); }
  });
});

describe('the bodies that were here', () => {
  it('keep the bones of their texts', () => {
    let whole = 0;
    for (const [id, cast] of Object.entries(CASTS)) {
      const { bones } = readBones(cast.text, cast.metres ?? 1), root = bones[0]!.fromM, body = base(id), at = placesOf(body);
      const kept = getBaseBodyDesign(id), pieces = kept.ok ? kept.value.parts.reduce((sum, p) => sum + p.segments.length, 0) : 0;
      if (pieces !== bones.length || body.lawNotes.some(n => n.law === 'size-food' && n.action === 'mended')) continue;
      whole++;
      const far = bones.map(b => Math.min(...at.map(p => Math.hypot(...p.map((v, k) => v - (b.toM[k]! - root[k]!))))));
      expect(Math.max(...far) / body.heightM, id).toBeLessThan(0.02);
    }
    expect(whole).toBeGreaterThan(18);
  });
  it('drawn from a plan keep every leg where it was drawn', () => {
    for (const id of ['threestep', 'lampfisher', 'cortege', 'grove', 'toll', 'umbrel', 'deadfall', 'veil', 'first ratchet']) {
      const drawn = limbs(DESIGNS[id]!.plan), root = drawn[0]!.joints[0]!, body = base(id), at = placesOf(body);
      for (const l of drawn.filter(d => d.a.does === 'bear')) for (const joint of l.joints) expect(Math.min(...at.map(p => Math.hypot(...p.map((v, k) => v - (joint[k]! - root[k]!))))) / body.heightM, `${id} ${l.key}`).toBeLessThan(l.a.ring ? 0.015 : 1e-6);
    }
  });
  it('all grow in their own air or sea, and stand and go by the shared motion', () => {
    for (const d of listBaseBodyDesigns()) {
      const body = base(d.id), compiled = compileBody(body);
      expect(compiled.ok, d.id).toBe(true);
      if (!compiled.ok || d.kind === 'plant') continue;
      const legs = body.chains.filter(c => c.role === 'leg');
      expect(new Set(legs.map(l => l.id)).size, d.id).toBe(legs.length);
      const speed = 0.4 * body.living.ways[body.living.feeds].speedMS, pose = poseBodyAt(compiled.value, { kind: 'pieces', originMoment: 0n, waypoints: [{ atS: 0, posM: [0, 0] }, { atS: 20, posM: [20 * speed, 0] }] }, { gravityMps2: EARTH.gravityMS2 }, steps(5));
      expect(pose.engineJoints.every(Number.isFinite), d.id).toBe(true);
    }
  });
  it('the root stands over the point it walks on', () => { for (const id of ['weir', 'horse', 'deadfall', 'trout']) expect(base(id).joints[0]!.restOffsetM.slice(0, 2), id).toEqual([0, 0]); });
  it('the feet of those that stand reach the ground', () => {
    for (const id of ['weir', 'threestep', 'glazier', 'horse', 'wolf', 'person', 'triceratops', 'spanneck', 'coatrack']) {
      const compiled = compileBody(base(id)); if (!compiled.ok) throw new Error(id);
      const { unreached } = poseBodyAt(compiled.value, { kind: 'pieces', originMoment: 0n, waypoints: [{ atS: 0, posM: [0, 0] }, { atS: 20, posM: [0, 0] }] }, { gravityMps2: EARTH.gravityMS2 }, steps(4));
      for (const u of unreached) if (u.kind === 'foot') expect(u.shortM / compiled.value.hipHeightM, `${id} ${u.chainId}`).toBeLessThan(0.02);
    }
  });
  it('are records that vary and hold their laws', () => {
    const bases = designs();
    for (const id of ['creature:crocodile', 'creature:trout', 'plant:oak']) { const o = bases.original(id); if (!o.ok) throw new Error(id); const far = vary(o.value, 7, 0.6, bases); expect(far.ok, id).toBe(true); if (far.ok) expect(far.value.body).not.toEqual(o.value.body); }
  });
});

describe('a species of the web of life', () => {
  const q = (value: number, unit: string) => ({ value, unit, range: [value, value] as const });
  const body = {
    massKg: q(3, 'kg'), heightM: q(0.4, 'm'), lengthM: q(0.6, 'm'), canopyRadiusM: q(0.2, 'm'), generationYr: q(2, 'yr'),
    metabolicW: q(10, 'W'), speedMS: q(1, 'm/s'), groupSize: q(1, 'count'), homeRangeM2: q(100, 'm2'), lai: q(0, 'share'),
  };
  it.each(['land', 'water', 'air'] as const)('grows a body for %s from the published media', medium => {
    const source = earthLandFaunaBases(9, EARTH.gravityMS2).find(({ baseDesign }) => baseDesign.originalName === (medium === 'land' ? 'steppe horse' : 'ground beetle'))!;
    const record = { ...source, id: 'web-1', baseDesign: { ...source.baseDesign, originalName: 'none here' },
      media: alike({ [medium]: 1 }), body: medium === 'land' ? { ...body, massKg: q(60, 'kg') } : body };
    const local = { record, variant: { massScale: 1.5, heightScale: 1.25 } } as PlaceSpecies;
    const { media, habits } = speciesMedia(record);
    const input = speciesFromWeb(local, media, habits, { ...EARTH, medium: medium === 'water' ? 'water' : 'air' }, { seed: 1, gravityMS2: 9.81, airKgM3: 1.2, pressurePa: 1e5, oxygenShare: 0.21, starTempK: 5772, fluxWm2: 1361, tidallyLocked: false });
    if (!input.ok) expect.fail(input.error.kind);
    const built = grown(input.value);
    expect(built.living.ways[medium].share).toBeGreaterThan(0.4);
    expect(built.totalMassKg).toBeCloseTo(medium === 'land' ? 90 : 4.5, 6);
  });
  it('keeps different media for feeding, resting and breeding', () => {
    const source = earthLandFaunaBases(9, EARTH.gravityMS2)[0]!;
    const record = { ...source, media: { feeds: alike({ water: 1 }).feeds, rests: alike({ land: 1 }).rests,
      breeds: alike({ water: 1 }).breeds, young: alike({ water: 1 }).young } };
    expect(speciesMedia(record)).toMatchObject({ media: { land: 0.3, water: 0.7 }, habits: { feeds: 'water', rests: 'land', breeds: 'water' } });
  });
});
