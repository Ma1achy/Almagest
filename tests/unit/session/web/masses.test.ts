import { expect, it } from 'vitest';
import { across, add, dot, magnitude, scale, sub, unit } from '../../../../src/core/math/vec';
import { gravityM3KgS2, lightSpeedMS, parsecM } from '../../../../src/core/physics/constants';
import { separationPc, universeFrame, type FramePosition, type Vec3 } from '../../../../src/core/physics/frames/coordinates';
import lensPlug from '../../../../src/engine/render/light/lens/plug';
import galaxy from '../../../../src/makers/cosmos/galaxy/laws/plug';
import gravity from '../../../../src/makers/cosmos/galaxy/physics/plug';
import type { Plug } from '../../../../src/session/plug/contract';
import { facesFor } from '../../../../src/session/plug/faces';
import { HOME } from '../../../../src/universe/address/home';
import { WHOLE_UNIVERSE } from '../../../../src/universe/address/place-key';
import { openCatalogue } from '../../../../src/universe/catalogue';
import { NONE } from '../../../../src/universe/common';
import { TODAY } from '../../../../src/universe/time/now';
import web from '../../../../src/universe/web/plug';
import { valueOf } from '../../names/value';

const reader: Plug = { id: 'looks-far', name: 'Looks far', ticket: 'test', reads: ['gravity', 'lens'] };

// source: Hernquist 1990, ApJ 356, 359, equations 33, 34 and 37: the share of the mass within a ring of s scale radii
function massWithin(s: number): number {
  if (Math.abs(s - 1) < 1e-3) return 1 / 3;
  const x = s < 1 ? Math.acosh(1 / s) / Math.sqrt(1 - s * s) : Math.acos(1 / s) / Math.sqrt(s * s - 1);
  return s * s * (x - 1) / (1 - s * s);
}

it('bends light by the halos ahead as the law of its profile says, from the lens face of the whole universe', async () => {
  const take = facesFor([web as Plug, galaxy as Plug, gravity as Plug, lensPlug as Plug], { seed: 1, how: NONE })(reader), asked = { address: WHOLE_UNIVERSE, moment: 0n };
  const lens = valueOf(await valueOf(await take('lens')).of(asked)), root = universeFrame(), home = valueOf(openCatalogue({ seed: 1 }).recordNow(HOME, TODAY.eta)).place;
  const from: FramePosition = { frame: root, cell: [...home.cell] as Vec3, offset: [...home.offset] as Vec3 }, farthestM = 5e7 * parsecM;
  const around = valueOf(lens.matterAlong!({ from, direction: [0, 0, 1], wideRad: .5, farthestM }, 4000));
  expect(around.scope).toBe('web');
  expect(around.records.length).toBeGreaterThan(0);
  for (const { profile } of around.records) expect(profile.kind).toBe('extended');
  const heaviest = around.records.reduce((a, b) => b.massKg > a.massKg ? b : a), { offsetM, massKg, profile } = heaviest;
  if (profile.kind !== 'extended') throw new Error('A halo is no point');
  expect(magnitude(sub(offsetM, scale(separationPc(from, heaviest.place), parsecM))) / magnitude(offsetM)).toBeLessThan(1e-6);
  const side = across(unit(offsetM)), aim = unit(add(offsetM, side, profile.scaleM));
  const narrow = { from, direction: aim, wideRad: 1.5 * profile.scaleM / magnitude(offsetM), farthestM: 3 * magnitude(offsetM) };
  const { sourceDirection } = valueOf(lens.trace(narrow, 4000, [0, 0, 0])), turned = sub(sourceDirection!, aim);
  let bent: Vec3 = [0, 0, 0];
  for (const { offsetM: at, massKg: kg, profile: shape } of valueOf(lens.matterAlong!(narrow, 4000)).records) {
    if (shape.kind !== 'extended') throw new Error('A halo is no point');
    const towards = sub(at, scale(aim, dot(at, aim))), awayM = magnitude(towards);
    bent = add(bent, unit(towards), 4 * gravityM3KgS2 * kg * massWithin(awayM / shape.scaleM) / (lightSpeedMS ** 2 * awayM)) as Vec3;
  }
  expect(4 * gravityM3KgS2 * massKg / 3 / (lightSpeedMS ** 2 * profile.scaleM) / magnitude(bent)).toBeGreaterThan(.2);
  expect(magnitude(sub(turned, bent)) / magnitude(bent)).toBeLessThan(.1);
}, 120_000);
