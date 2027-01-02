import { expect, it, vi } from 'vitest';
import { visibleBands } from '../../../../../../src/core/physics/matter/substances/paint';
import { ARRIVES_S, isUnderWay, Passing } from '../../../../../../src/engine/run/level/passing';
import type { Sphere } from '../../../../../../src/engine/simulate/worlds/scene';
import { channelsOf } from '../../../../../../src/engine/render/picture/bands';
import { makeFlow } from '../../../../../../src/kinds/cosmos/star/feeding/flow';
import { pairOf } from '../../../../../../src/kinds/cosmos/star/feeding/pair';
import { makeStar } from '../../../../../../src/kinds/cosmos/star/feeding/star';
import { APART, TakeOver, type FedLook } from '../../../../../../src/kinds/cosmos/star/feeding/take-over';
import { StarTableCache } from '../../../../../../src/kinds/cosmos/star/picture/cache';
import { packStars, STAR_FLAG_COMES, STAR_FLAG_FEEDING, STAR_FLAG_GOES, starComposeUniformWords, type PackedStars, type StarInput } from '../../../../../../src/kinds/cosmos/star/picture/pack';
import { starRecordFromSphere } from '../../../../../../src/kinds/cosmos/star/picture/records';
import { starComposeCode } from '../../../../../../src/kinds/cosmos/star/picture/shader-code';
import { apart, feedsOf, pairSystem } from '../../../../../../src/universe/systems/stars/feeding/record';
import { able, drawNative } from '../../../../helpers/native';
import { valueOf } from '../../../../names/value';

const fed = (name: string, isCoarse = false) => ({ name, isCoarse, maps: {} }) as unknown as FedLook;

it('lets a coarse look of a fed star stand until the fine one has passed in, one pair at a time', () => {
  const over = new TakeOver(), passing = new Passing(), step = .05 / ARRIVES_S;
  expect(over.of('a', undefined)).toEqual({ stands: APART, share: 0 });
  expect(over.of('a', fed('a coarse', true))).toMatchObject({ stands: APART, comes: { name: 'a coarse' }, share: 0 });
  over.of('b', APART);
  expect(over.of('b', fed('b coarse', true)).comes).toBeUndefined();
  const shares: number[] = [];
  for (let at = 0; over.moving; at++) { expect(at).toBeLessThan(20); const beforeS = passing.nowS; over.step(passing.frame(beforeS + .05), beforeS); expect(isUnderWay(passing)).toBe(over.moving); shares.push(over.share); }
  expect(shares).toHaveLength(Math.ceil(ARRIVES_S / .05));
  expect(Math.max(...shares.slice(0, -1).map((share, i) => share - (shares[i - 1] ?? 0)))).toBeLessThanOrEqual(step + 1e-9);
  expect(over.of('a', undefined).stands.name).toBe('a coarse');
  expect(over.of('a', fed('a fine'))).toMatchObject({ stands: { name: 'a coarse' }, comes: { name: 'a fine' } });
  over.step(undefined);
  expect(over.of('a', fed('other coarse', true))).toMatchObject({ stands: { name: 'a fine' }, comes: undefined });
  expect(over.of('a', APART)).toMatchObject({ stands: { name: 'a fine' }, comes: { name: 'apart' } });
});

const VIEW = { width: 24, height: 24, focalPx: 700 };
const code = starComposeCode()
  .replace(/@group\(0\) @binding\([345]\) var \w+: [^;]+;/g, '')
  .replace(/@binding\(6\) var<storage, read_write> star_hits/, '@binding(3) var<storage, read_write> star_hits')
  .replace(/textureLoad\(hole_seen, [^,]+, 0\)/g, 'vec4u(0u)')
  .replace(/textureDimensions\(t_study\)/g, 'vec3u(1u)')
  .replace(/textureSampleLevel\(t_study, s_study, vec3f\(uv, [\d.]+\), 0\.0\)/g, 'vec4f(0.0)');

it.skipIf(!able)('draws the change from two stars apart to a fed one as the mean of both pictures, pixel by pixel', async () => {
  const system = pairSystem({ seed: 1, mass: 1, age: 5, metals: 0, compact: 'dwarf-nova' }), [eater, giver] = system.bodies;
  const small = { star: makeStar({ ...pairOf(feedsOf(eater!, giver!, giver!.day, 1, 0), 1).ask, small: true }), flow: makeFlow({ seed: 1, small: true }) };
  const cache = new StarTableCache((() => ({ request: async (_: unknown, job: string) => job === 'surface' ? new Promise(() => {}) : job === 'feeding-star' ? small.star : small.flow })) as unknown as ConstructorParameters<typeof StarTableCache>[0]);
  const feeds = feedsOf(eater!, giver!, giver!.day, 1, 0), apartM = apart(feeds), axes = [1, 0, 0, 0, 1, 0, 0, 0, 1], at = [-apartM, 0, 0] as [number, number, number];
  const companion = { id: 'giver', positionM: at, radiusM: giver!.radius, temperatureK: giver!.temperature };
  const spheres: [Sphere, object][] = [
    [{ id: 'eater', position: [0, 0, 0], radiusM: eater!.radius, temperatureK: eater!.temperature, eats: { feeds, seed: 1, axes, period: giver!.day, giver: 'giver' } }, { companion }],
    [{ id: 'giver', position: at, radiusM: giver!.radius, temperatureK: giver!.temperature, star: { seed: 2, day: giver!.day, gravity: 400, axes } }, {}]];
  const sight = { eye: [-apartM / 2, 0, -apartM * VIEW.focalPx / 9], camera: (v: [number, number, number]) => v } as unknown as StarInput['sight'], channels = valueOf(channelsOf(visibleBands));
  const inputs = spheres.map(([sphere, extras], i) => ({ record: starRecordFromSphere(sphere, 'g>s>' + sphere.id, 'g', 0n, extras), sight, frame: 0, unitM: 1, emitterId: i + 1, laid: undefined }));
  const pack = () => valueOf(packStars(inputs, VIEW, channels, cache));
  const draw = (packed: PackedStars) => drawNative(code, [starComposeUniformWords(packed), packed.headers, packed.tables, new Float32Array(16 * VIEW.width * VIEW.height)], [VIEW.width, VIEW.height]);
  const both = pack();
  expect(both.flags & STAR_FLAG_FEEDING).toBe(0);
  const first = await vi.waitFor(() => { const now = pack(); expect(now.flags & STAR_FLAG_COMES).toBeTruthy(); return now; });
  expect(first.flags & STAR_FLAG_GOES).toBeTruthy();
  expect([first.ways, first.distancesM]).toEqual([both.ways, both.distancesM]);
  const before = draw(both), begins = draw(first);
  for (let i = 0; i < 2; i++) cache.takeOver.step(new Passing(ARRIVES_S / 4), 0);
  const half = draw(pack());
  for (let i = 0; i < 2; i++) cache.takeOver.step(new Passing(ARRIVES_S / 4), 0);
  const whole = pack(), after = draw(whole);
  expect(whole.flags & STAR_FLAG_FEEDING).toBeTruthy();
  expect([whole.ways, whole.distancesM]).toEqual([both.ways, both.distancesM]);
  let most = 0, changed = 0, off = 0;
  for (let i = 0; i < VIEW.width * VIEW.height; i++) for (const c of [4, 5, 6]) {
    const a = before[16 * i + c]!, b = after[16 * i + c]!;
    expect(begins[16 * i + c]).toBe(a);
    most = Math.max(most, a, b); changed = Math.max(changed, Math.abs(a - b)); off = Math.max(off, Math.abs(half[16 * i + c]! - (a + b) / 2));
  }
  expect(changed / most).toBeGreaterThan(.05);
  expect(off / most).toBeLessThan(1e-4);
}, 240_000);
