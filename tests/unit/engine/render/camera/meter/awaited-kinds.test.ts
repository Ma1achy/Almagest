import { expect, it } from 'vitest';
import { able } from '../../../../helpers/native';
import { marchedParts } from '../../../../../../src/engine/render/volume/galaxies/matter';
import { catalogueGalaxyLaws } from '../../../../../../src/makers/cosmos/galaxy/laws/catalogue';
import { openGalaxyLaws } from '../../../../../../src/makers/cosmos/galaxy/laws/face';
import { BASE_GALAXY_RECORDS } from '../../../../../../src/makers/cosmos/galaxy/laws/records';
import { aimCamera, defaultCamera, type CameraState } from '../../../../../../src/engine/render/camera/flight/state';
import { raysThrough } from '../../../../../../src/engine/render/camera/meter/awaited';
import { NONE } from '../../../../../../src/universe/common';
import { valueOf } from '../../../../names/value';
import { draw, openGalaxy } from '../../volume/galaxies/run';

const W = 144, H = 96, EYES = { 'face on': [0, -1, 8.4], tilted: [0, -6.4, 5.4], 'edge on': [0, -8.4, .5] } as const;
const LUMA = [.2, .7, .1] as const;
const mean = (light: readonly number[]) => light.reduce((sum, x) => sum + x, 0) / light.length;
const brightest = (light: readonly number[]) => [...light].sort((a, b) => b - a)[Math.floor(.005 * light.length)]!;

it.runIf(able)('expects of six kinds of galaxy, all ways round, the light the marched one gives', async () => {
  const opening = valueOf(await catalogueGalaxyLaws({ seed: 1, how: NONE }).of({ address: '10/273/448/247/0', moment: 0n }));
  const kinds = [{ name: 'opening', ctx: opening.structure }, ...BASE_GALAXY_RECORDS.map(record => ({ name: record.address, ctx: openGalaxyLaws(record).structure }))];
  const rows = kinds.flatMap(({ name, ctx }) => {
    const open = openGalaxy(marchedParts(ctx)[0]!, 128);
    return Object.entries(EYES).map(([way, eye]) => {
      const camera: CameraState = { ...defaultCamera(W, H), mode: 'fly', place: undefined, flyPos: [...eye], flyQuat: [0, 0, 0, 1], fovYDeg: 50 };
      aimCamera(camera, [0, 0, 0]);
      const picture = draw(open, { eye: [...eye], at: [0, 0, 0], fov: 50 }, W, H), drawn = Array.from({ length: W * H }, (_, i) => picture.light(i % W, Math.floor(i / W)).reduce((sum, x, c) => sum + x * LUMA[c]!, 0)), law = raysThrough(ctx.params, camera).map(({ column }) => column);
      return { of: `${name}, ${way}`, mean: mean(law) / mean(drawn), brightest: brightest(law) / brightest(drawn) };
    });
  });
  if (process.env.SHOW) console.log(rows.map(row => `${row.of} ${row.mean.toFixed(2)} ${row.brightest.toFixed(2)}`).join('\n'));
  for (const row of rows) {
    expect(row.mean, row.of).toBeGreaterThan(.8);
    expect(row.mean, row.of).toBeLessThan(1.4);
    expect(row.brightest, row.of).toBeGreaterThan(.6);
    expect(row.brightest, row.of).toBeLessThan(2.2);
  }
}, 300_000);
