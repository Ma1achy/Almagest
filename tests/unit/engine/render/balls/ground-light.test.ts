import { expect, it } from 'vitest';
import type { Vec3 } from '../../../../../src/core/physics/frames/coordinates';
import { bandAroundUm } from '../../../../../src/core/physics/light/spectrum/bands';
import { PAINT_UM } from '../../../../../src/core/physics/matter/substances/paint';
import { albedoOf } from '../../../../../src/engine/render/camera/senses/picture';
import { recipeAt } from '../../../../../src/engine/render/matter/surface/answers';
import { plugs } from '../../../../../src/session/plug/cards';
import { facesFor } from '../../../../../src/session/plug/faces';
import { NONE } from '../../../../../src/universe/common';
import { valueOf } from '../../../names/value';

const SPOTS = 200, STAR = '10/273/448/247/0>11/0/0/0/39', MOST_APART = .05;
const spots = Array.from({ length: SPOTS }, (_, i): Vec3 => { const z = 1 - (2 * i + 1) / SPOTS, a = i * 2.399963229728653, r = Math.sqrt(1 - z * z); return [r * Math.cos(a), r * Math.sin(a), z]; });
const take = facesFor(plugs, { seed: 1, how: NONE })(plugs.find(p => p.id === 'surface')!);

it.each(['A2-a', 'Ac1', 'Ad1', 'A2', 'A5'])('sends back from the ball of %s what its ground sends back', async id => {
  const asked = { address: `${STAR}>${id}`, moment: 0n }, body = valueOf(await valueOf(await take('ages')).of(asked)).body!;
  const picture = valueOf(await valueOf(await take('picture')).of(asked)), light = valueOf(await valueOf(await take('light')).of(asked)), catalogue = valueOf(await valueOf(await take('substances')).of(asked));
  const ground = [0, 0, 0];
  for (const direction of spots) albedoOf(valueOf(recipeAt(picture, catalogue, { direction, cellM: body.radius / 10 })).recipe).forEach((share, c) => { ground[c]! += share / SPOTS; });
  const ball = PAINT_UM.map(um => valueOf(light.takes(valueOf(bandAroundUm(um)))).reflected);
  console.log(id, body.make, 'air Pa', body.air.toPrecision(2), 'ground', ground.map(x => x.toFixed(3)).join(' '), 'ball', ball.map(x => x.toFixed(3)).join(' '));
  for (const [c, share] of ball.entries()) expect(Math.abs(share / ground[c]! - 1)).toBeLessThan(MOST_APART);
}, 1_800_000);
