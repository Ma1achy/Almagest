import { beforeAll, expect, it } from 'vitest';
import { CELLS, nodeAt } from '../../../../../src/core/math/geometry/cube';
import { bandWidthHz } from '../../../../../src/core/physics/light/spectrum/bands';
import { NONE, type MaterialRow } from '../../../../../src/core/physics/matter/types';
import { SUBSTANCES } from '../../../../../src/core/physics/matter/substances';
import { substanceFloats } from '../../../../../src/engine/render/matter/table';
import { lookedAt } from '../../../../../src/engine/render/camera/developed/numbers';
import { observedBands } from '../../../../../src/engine/render/debug-picture/light/bands';
import { channelsOf } from '../../../../../src/engine/render/picture/bands';
import { groundRows } from '../../../../../src/engine/render/matter/surface/ground-rows';
import { samplePatch } from '../../../../../src/kinds/land/planet/land/ground/patch';
import { SIDE } from '../../../../../src/kinds/land/planet/land/ground/under';
import { FACES, root } from '../../../../../src/kinds/land/planet/land/page/first';
import { placeOf } from '../../../../../src/kinds/land/planet/land/placement';
import { world } from '../../../../../src/makers/land/planet-sites/land/ground/relief';
import type { GroundMean } from '../../../../../src/makers/land/planet-sites/living/gives';
import { bodyLight } from '../../../../../src/makers/shared/light/adapters/system';
import { recordLight } from '../../../../../src/makers/shared/light/sources/answer';
import { surfaceOf } from '../../../../../src/session/deep-field/dated-surface';
import { meanOf } from '../../../../../src/session/deep-field/ground-mean';
import { plugs } from '../../../../../src/session/plug/cards';
import { facesFor } from '../../../../../src/session/plug/faces';
import { NONE as LIFELESS } from '../../../../../src/universe/common';
import { places } from '../../../../../src/universe/systems/orbits/orbit';
import type { SystemAgeState } from '../../../../../src/universe/ages/system';
import { valueOf } from '../../../names/value';

// source: measured, the heights lie 1 to 63 m apart
const STAR = '10/273/448/247/0>11/0/0/0/39', MOST_APART = .05, MOST_APART_M = 75;
const bands = observedBands(lookedAt(undefined, 'signature').obs), { windows } = valueOf(channelsOf(bands));
const sentBack = (row: MaterialRow) => {
  const parts = row.sub.flatMap((id, i) => id === NONE || !row.share[i] ? [] : [{ sent: substanceFloats(SUBSTANCES[id]!, bands), share: row.share[i]! }]), all = parts.reduce((sum, { share }) => sum + share, 0);
  return [0, 1, 2].map(c => parts.reduce((sum, { sent, share }) => sum + share * sent[c]! / all, 0));
};
let state: SystemAgeState;
beforeAll(async () => {
  const take = facesFor(plugs, { seed: 1, how: LIFELESS })(plugs.find(p => p.id === 'surface')!);
  state = valueOf(await valueOf(await take('ages')).of({ address: STAR, moment: 0n })).system!;
}, 600_000);

it.each(['A2-a', 'Ac1', 'Ad1', 'A2', 'A5', 'A4-a'])('sends back from the ball of %s what its six root pages send back, and stands at their height', id => {
  const { system, ageGyr } = state, body = system.bodies.find(b => b.id === id)!, land = surfaceOf(system, body, 0n).land!, made = world(land, body.radius);
  const ground = [0, 0, 0];
  let area = 0, heightM = 0;
  for (const face of FACES) {
    const page = samplePatch(made, root(face), SIDE), rows = groundRows(page.names, placeOf({ land })).slice(0, page.names.length).map(row => row && sentBack(row)), { length } = page.names;
    for (let y = 0; y < SIDE; y++) for (let x = 0; x < SIDE; x++) {
      const u = nodeAt(0, (x + .5) * CELLS / SIDE), v = nodeAt(0, (y + .5) * CELLS / SIDE), part = (1 + u * u + v * v) ** -1.5 / 4;
      for (const at of [0, 1, SIDE + 1, SIDE + 2]) {
        const n = y * (SIDE + 1) + x + at, drawn = rows.reduce((sum, row, k) => row ? sum + page.shares[n * length + k]! : sum, 0);
        area += part; heightM += part * page.heightM[n]!;
        rows.forEach((row, k) => row?.forEach((sent, c) => { ground[c]! += part * sent * page.shares[n * length + k]! / drawn; }));
      }
    }
  }
  const mean = valueOf(meanOf(land, body.radius)), sentBy = (told: GroundMean) => {
    const light = recordLight(valueOf(bodyLight(`${STAR}>${id}`, body, system, ageGyr, places(system, 0n), undefined, told)), { address: `${STAR}>${id}`, moment: 0n });
    return [0, 1, 2].map(c => {
      const own = windows.filter(({ channel }) => channel === c).map(({ band, weight }) => ({ part: weight * bandWidthHz(band), sent: valueOf(light.takes(band)).reflected }));
      return own.reduce((sum, { part, sent }) => sum + part * sent, 0) / own.reduce((sum, { part }) => sum + part, 0);
    });
  };
  const ball = sentBy(mean);
  for (const [c, share] of ball.entries()) expect(Math.abs(share / (ground[c]! / area) - 1)).toBeLessThan(MOST_APART);
  expect(Math.abs(mean.heightM - heightM / area)).toBeLessThan(MOST_APART_M);
}, 600_000);
