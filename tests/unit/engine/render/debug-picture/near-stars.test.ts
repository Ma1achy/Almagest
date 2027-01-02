import { expect, it } from 'vitest';
import { valueOf } from '../../../names/value';
import { FlatScene } from '../../../../../src/engine/render/debug-picture/scene';
import { FlatStars } from '../../../../../src/engine/render/debug-picture/points/stars';
import { defaultCamera } from '../../../../../src/engine/render/camera/flight/state';
import { madeGalaxy } from '../../../../../src/engine/render/web/galaxy-work';
import { catalogueGalaxyLaws } from '../../../../../src/makers/cosmos/galaxy/laws/catalogue';
import { NONE } from '../../../../../src/universe/common';
import { sceneFrame } from '../../../../../src/universe/time/scene-frames';

it('scatters the stars near the eye above and below the plane of the disc, and holds none at the walls of their cells', async () => {
  const laws = valueOf(await catalogueGalaxyLaws({ seed: 1, how: NONE }).of({ address: '10/273/448/247/0', moment: 0n }));
  const stars = new FlatStars(sceneFrame(laws.structure.units.kpcPerUnit), madeGalaxy(laws.structure.params));
  const camera = { ...defaultCamera(640, 360), mode: 'fly' as const, flyPos: [-0.77705, -0.78628, -0.00017] as [number, number, number], fovYDeg: 50 }, out = new FlatScene();
  stars.drawCell(out, 0, 0, stars.select(camera, false).dynamicPrimCount);
  const { marks: { floats, stride, count } } = out, heights = Array.from({ length: count }, (_, i) => floats[i * stride + 2]! + floats[i * stride + 6]!);
  const pc = 1 / (1000 * laws.structure.units.kpcPerUnit), within = (width: number) => heights.filter(z => Math.abs(z) < width * pc).length;
  console.info('near stars', count, 'within a tenth of a parsec of the plane', within(.1), 'within 50', within(50), 'within 200', within(200));
  expect(count).toBeGreaterThan(1000);
  expect(within(.1) / count).toBeLessThan(.005);
  expect(within(50) / within(200)).toBeLessThan(.6);
  const lit = new FlatScene(), { spectra } = lit, weights = (shown: number) => { lit.clear(); lit.litStars = true; stars.drawCatalogue(lit, 0, stars.catalogue, camera, shown); return Array.from({ length: spectra.count }, (_, k) => spectra.floats[k * spectra.stride + 1]!); };
  const whole = weights(1), half = weights(.5);
  expect(whole.length).toBeGreaterThan(0);
  expect(half).toEqual(whole.map(x => x / 2));
  expect(weights(1)).toEqual(whole);
}, 120000);
