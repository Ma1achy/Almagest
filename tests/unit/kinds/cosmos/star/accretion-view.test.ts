import { expect, it } from 'vitest';
import { DEBUG } from '../../../../../src/engine/run/config/debug-overlay';
import type { Cell, WorldLevel } from '../../../../../src/engine/render/level/world';
import type { WorldAsk } from '../../../../../src/engine/render/level/open-world';
import { accretionView } from '../../../../../src/kinds/cosmos/star/accretion-view';
import { placed, systemFrame } from '../../../../../src/session/star-systems/scene';
import { pairSystem } from '../../../../../src/universe/systems/stars/feeding/record';
import { nextNova, shellRadius } from '../../../../../src/universe/systems/stars/nova';
import { ownSeed } from '../../../../../src/universe/systems/record';
import { sceneFrame } from '../../../../../src/universe/time/scene-frames';
import { steps, YEAR_S } from '../../../../../src/universe/time/clock';
import { makeTestEye, sampleLevels } from '../../../engine/render/level/sample';

const system = pairSystem({ seed: 23, mass: 1.36, age: 0, metals: 0, compact: 'dwarf-nova' });
const time = nextNova(system.bodies[1]!.feeds!.rate, ownSeed(system, system.bodies[0]!), 0n)!.at;
const frame = systemFrame(system, sceneFrame(1), [0, 0, 0]);

function view(moment: bigint, selected: boolean, eyeM: number, budget = 8) {
  const eye = makeTestEye(frame, [0, 0, eyeM], moment);
  const bodies = placed(system, frame, moment, [0, 0, eyeM]);
  const sky = accretionView();
  const ask: WorldAsk = {
    request: { ...eye, viewChanged: true, debug: { ...DEBUG, ...selected && { system: 'stellar/accretion' } } },
    camera: eye.camera, bodies: null,
  };
  const levels = sky.levels(ask);
  const systemLevel: WorldLevel<Cell> = {
    here: () => [{ address: frame.id, materialize: () => ({ scene: bodies, frames: eye.frames }) }],
    size: () => ({ distanceM: eyeM, radiusM: frame.radius, errorM: 0 }),
    children: () => [],
    attached: () => Object.keys(levels),
    flat: () => {},
  };
  const { scene: out, reading } = sampleLevels({ roots: ['stars'], levels: { stars: systemLevel, ...levels } }, eye, budget);
  return { bodies, out, reading };
}

it('adds the feeding stream and the expanded nova shell through attached levels under the same budget', () => {
  const before = view(time - steps(1), true, 1e10);
  expect(before.reading.faults).toEqual([]);
  expect(before.reading.chosen['stellar/accretion']).toBe(1);
  expect(before.out.lines.count).toBeGreaterThan(0);
  expect(view(time - steps(1), false, 1e10).out.lines.count).toBe(0);
  expect(view(time - steps(1), true, 1e10, 1).out.lines.count).toBe(0);

  const after = view(time + steps(20 * YEAR_S), true, 1e15);
  expect(after.reading.faults).toEqual([]);
  const shell = after.bodies.spheres.find(sphere => sphere.shell)?.shell;
  expect(shell?.years).toBe(20);
  const drawn = after.reading.choices.find(choice => choice.level === 'stellar/accretion');
  expect(drawn?.radiusPx).toBeGreaterThan(1);
  expect(drawn?.radiusPx).toBeCloseTo(shellRadius(shell!) * after.reading.eye.focalPx / drawn!.distanceM, 9);
  expect(after.out.lines.count).toBeGreaterThan(0);
});
