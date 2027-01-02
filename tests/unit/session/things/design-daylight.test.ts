import { expect, it } from 'vitest';
import { dot, unit, sub } from '../../../../src/core/math/vec';
import { failed, succeeded } from '../../../../src/core/result';
import { visibleBands } from '../../../../src/core/physics/matter/substances/paint';
import { NONE } from '../../../../src/universe/common';
import { lightAtBody } from '../../../../src/engine/render/matter/surface/answers';
import { openLight } from '../../../../src/makers/shared/light/sources/open';
import { lightHere } from '../../../../src/session/surface/sphere';
import { designNamed } from '../../../../src/session/worlds/design';
import { builtDesignNames } from '../../../../src/session/worlds/design/built';
import { bodyOfFrame } from '../../../../src/engine/render/things/grounds';
import { groundOf } from '../../../../src/engine/simulate/surface/frame';
import { steps } from '../../../../src/universe/time/clock';

const asked = { address: designNamed('kind-spring-air')!.address, moment: steps(0) };
const light = openLight(async face => failed({ kind: 'not-in-yet', face, asker: 'the test' }) as never, { seed: 21, how: NONE });

it('gives what stands on the ground of a design the sun of that design, which no catalogue holds', async () => {
  const none = await lightAtBody(light, asked);
  expect(none).toMatchObject({ ok: false, error: { what: 'catalogue place' } });
  const lit = await lightHere(async () => succeeded(light) as never, asked), day = lit.ok ? lit.value.daylight?.(visibleBands) : undefined;
  if (!day?.ok) throw new Error(JSON.stringify(lit.ok ? day : lit.error));
  const { scene } = designNamed('kind-spring-air')!, sun = scene.spheres.find(s => s.temperatureK > 0)!, world = scene.spheres.find(s => s.land)!;
  expect(day.value.lamps).toHaveLength(1);
  expect(dot(unit(day.value.lamps[0]!.disc.positionM), unit(sub(sun.position, world.position)))).toBeCloseTo(1, 9);
});

it('lights a craft over a bare world by the sun of its scene, with no ground to ask', async () => {
  const design = designNamed('made-row-ours')!, { scene } = design, world = scene.spheres.find(s => s.id === 'world')!, sun = scene.spheres.find(s => s.temperatureK > 0)!;
  const address = bodyOfFrame(groundOf(scene, 'world'));
  expect(address).toBe(design.address);
  const lit = await lightHere(async () => succeeded(light) as never, { address: address!, moment: steps(0) }), day = lit.ok ? lit.value.daylight?.(visibleBands) : undefined;
  if (!day?.ok) throw new Error(JSON.stringify(lit.ok ? day : lit.error));
  expect(day.value.lamps[0]!.disc.radiusM).toBe(sun.radiusM);
  expect(dot(unit(day.value.lamps[0]!.disc.positionM), unit(sub(sun.position, world.position)))).toBeGreaterThan(0.9);
});

it('gives the studio the share of its lamp and the light of its walls', async () => {
  const address = designNamed('made-row-ours')!.address, lit = await lightHere(async () => succeeded(light) as never, { address, moment: steps(0) });
  const bare = await lightHere(async () => succeeded(light) as never, { address: designNamed('made-ring')!.address, moment: steps(0) });
  const day = lit.ok ? lit.value.daylight?.(visibleBands) : undefined, sunny = bare.ok ? bare.value.daylight?.(visibleBands) : undefined;
  if (!day?.ok || !sunny?.ok) throw new Error('no light');
  const { fluxNmgy, air } = day.value.lamps[0]!;
  // source: rust/src/craft/views/scenes.rs `row`, 16 times the disc and 5.5 % of its light, over walls of 10 klm/m2/sr
  expect(fluxNmgy[1]! / sunny.value.lamps[0]!.fluxNmgy[1]!).toBeCloseTo(16 * .055, 1);
  expect(air[1]).toBe(1);
  expect(air[5]! * fluxNmgy[1]! / sunny.value.lamps[0]!.fluxNmgy[1]!).toBeCloseTo(26.7 / 133, 2);
  expect(sunny.value.angles).toBeGreaterThan(2);
});

it('gives the things and the smoke of every kind of built stage a daylight, with land or without', async () => {
  // source: OURS, the light of a stage is found by what its world has; one stage of each such kind stands for its like, and every one that smokes is asked itself
  const kinds = new Map(builtDesignNames.map(name => { const design = designNamed(name)!, { land, air, ringWorld, studio, planet, smoke, groundDesign } = design.scene.spheres.find(({ id }) => id === design.body)!;
    return [JSON.stringify([!!land, !!air, !!ringWorld, !!studio, !!planet?.giant, !!groundDesign, smoke && 'line' in smoke && smoke.line]), name] as const; }));
  const dark: string[] = [];
  for (const name of kinds.values()) {
    const lit = await lightHere(async () => succeeded(light) as never, { address: designNamed(name)!.address, moment: steps(0) }), day = lit.ok ? lit.value.daylight?.(visibleBands) : lit;
    if (!day?.ok) dark.push(name + ' ' + JSON.stringify(day?.error));
  }
  expect(dark).toEqual([]);
  expect([...kinds.values()]).toContain('made-launch-dawn');
}, 300_000);

it('reddens the low sun over the launch at dawn by the air of its stage', async () => {
  const sunOver = async (name: string) => { const lit = await lightHere(async () => succeeded(light) as never, { address: designNamed(name)!.address, moment: steps(0) }), day = lit.ok ? lit.value.daylight?.(visibleBands) : lit; if (!day?.ok) throw new Error(JSON.stringify(day?.error)); return day.value.lamps[0]!; };
  const dawn = await sunOver('made-launch-dawn'), bare = await sunOver('made-ring');
  const blueKept = (lamp: typeof dawn) => lamp.air[2]! / lamp.air[0]!;
  expect(blueKept(dawn)).toBeLessThan(blueKept(bare));
}, 60_000);
