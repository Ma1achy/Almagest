import { expect, it } from 'vitest';
import { firstLightWaiting } from '../../../../src/engine/render/frame/light-readiness';
import type { BareRenderer } from '../../../../src/engine/render/frame/render.gpu';
import { FlatScene } from '../../../../src/engine/render/debug-picture/scene';
import { universeFrame } from '../../../../src/core/physics/frames/coordinates';
import type { LuminousSpace } from '../../../../src/engine/render/volume/scene/radiance';

it('names which parts of the first light picture are still being made', () => {
  const scene = new FlatScene(), startup: { firstLightMs?: number } = {};
  const pending = { startup, scene, answer: undefined as { reading: { eye: { address: string } } } | undefined };
  const flat = pending as BareRenderer;
  expect(firstLightWaiting({ debug: {} })).toBe('Waiting for the graphics device');
  expect(firstLightWaiting({ debug: {}, flat })).toBe('Waiting for the frame worker');
  pending.answer = { reading: { eye: { address: '' } } };
  expect(firstLightWaiting({ debug: {}, flat })).toBe('Waiting for coarse web light');
  pending.answer = { reading: { eye: { address: '10/273/448/247/0' } } };
  expect(firstLightWaiting({ debug: {}, flat })).toBe('Waiting for the light of this galaxy');
  const space = (light: object) => ({ frame: universeFrame(), cell: [0, 0, 0], light }) as unknown as LuminousSpace, own = { address: '10/273/448/247/0', own: 0, parts: [] as object[] };
  scene.spaces.push(space({ address: '9/158/219/99/2', own: 1, parts: [{}] }), space(own));
  expect(firstLightWaiting({ debug: {}, flat }), 'a neighbour is no light of this galaxy, and a galaxy without its matter is dark').toBe('Waiting for the light of this galaxy');
  own.parts.push({});
  expect(firstLightWaiting({ debug: {}, flat }), 'the web holds back no galaxy').toBe('Waiting for the first light picture to draw');
  own.parts.pop();
  own.own = 1;
  expect(firstLightWaiting({ debug: {}, flat }), 'matter that was refused is not waited for').toBe('Waiting for the first light picture to draw');
  own.own = 0;
  scene.spaces.push({ frame: universeFrame(), cell: [0, 0, 0], emitters: [{}] } as unknown as LuminousSpace);
  expect(firstLightWaiting({ debug: {}, flat }), 'a world in the light of its star waits for no galaxy').toBe('Waiting for the first light picture to draw');
  pending.answer = { reading: { eye: { address: '' } } };
  scene.apply({ spaces: [], edits: [], webLight: {
    revision: 1, count: 1, rows: new Float32Array(12), generalCandidates: 0, bands: { rows: new Float32Array(4), limitM: 1 },
  } });
  expect(firstLightWaiting({ debug: {}, flat })).toBe('Waiting for the first light picture to draw');
  startup.firstLightMs = 1;
  expect(firstLightWaiting({ debug: {}, flat })).toBeUndefined();
  expect(firstLightWaiting({ debug: { system: 'normals' } })).toBeUndefined();
});

it('says that the draws of a bare view are still coming', () => {
  const host = { drawsWaiting: 'Waiting for the draws of this view' as string | undefined }, flat = { startup: {}, host } as BareRenderer;
  expect(firstLightWaiting({ debug: { system: 'normals' }, flat })).toBe('Waiting for the draws of this view');
  host.drawsWaiting = undefined;
  expect(firstLightWaiting({ debug: { system: 'normals' }, flat })).toBeUndefined();
});
