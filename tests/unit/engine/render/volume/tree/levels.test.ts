import { FlatScene } from '../../../../../../src/engine/render/debug-picture/scene';
import type { FlatStars } from '../../../../../../src/engine/render/debug-picture/points/stars';
import { layers } from '../../../../../../src/engine/render/volume/scene/layers';
import { expect, it } from 'vitest';
import { defaultCamera } from '../../../../../../src/engine/render/camera/flight/state';
import { FlatTree } from '../../../../../../src/engine/render/volume/tree/content';
import { gasDiscsOf, gassy } from '../../../../../../src/engine/render/volume/light/galaxy-midplanes';
import { buildGalaxyStructureContext } from '../../../../../../src/makers/cosmos/galaxy/subsystems/galaxy-field';
import { VT_IDENTITY } from '../../../../../../src/makers/cosmos/galaxy/scene/placement';
import { findScenario } from '../../../../../../src/makers/cosmos/galaxy/presets';
import { sceneFrame } from '../../../../../../src/universe/time/scene-frames';
import { childFrame, positionAt, universeFrame } from '../../../../../../src/core/physics/frames/coordinates';
import { volumeLevels } from '../../../../../../src/engine/render/volume/gas/levels';
import { VtTree } from '../../../../../../src/engine/render/volume/tree';
import galaxy from '../../../../../../src/makers/cosmos/galaxy/laws/plug';
import plug from '../../../../../../src/makers/cosmos/galaxy/physics/nebular/plug';
import { facesFor } from '../../../../../../src/session/plug/faces';
import { NONE } from '../../../../../../src/universe/common';

it('opens the same gas and dust lattice beyond level zero near the disc without dust splats', () => {
  const { params } = findScenario('milky_way')!;
  const data = { structureCtx: buildGalaxyStructureContext(params, true) };
  const tree = new FlatTree(sceneFrame(data.structureCtx.units.kpcPerUnit), data, gasDiscsOf(data));
  const camera = { ...defaultCamera(800, 600), mode: 'fly' as const, flyPos: [0, 0, 0] as [number, number, number] };
  tree.select(camera, 2 / 800);
  expect(tree.res.stats.maxLevel).toBeGreaterThan(0);
  const gas = tree.debugTree('gas');
  expect(gas.some(node => node.level > 0 && tree.res.slotOf(node.owner))).toBe(true);
});


it('partitions gas, three dust populations, light and dark mass only across complete volume levels', async () => {
  const tree = new VtTree();
  const frame = childFrame(universeFrame(), { id: 'disc', kind: 'galaxy', unitPc: 1000 });
  const part = childFrame(frame, { id: 'part', kind: 'galaxy', unitPc: 500, offset: [1, 2, 0] });
  const system = tree.addSystem({ rotation: frame.rotation, scale: .5, translation: part.offset, aabbLo: [0, 0, 0],
    aabbHi: [.8, .8, .8], rootLevel: 1, maxLevel: 10, kpcPerUnit: 1, tableRow: 0, eyeRow: 0 });
  if (!system.ok) throw Error(system.error.message);
  const face = await facesFor([galaxy, plug], { seed: 1, how: NONE })(plug)('gas-levels');
  if (!face.ok) throw Error(face.error.kind);
  const field = await face.value.of({ address: '10/273/448/247/0', moment: 0n });
  if (!field.ok) throw Error(field.error.kind);
  const levels = volumeLevels(tree, part, frame, field.value);
  const root = levels.read(tree.roots[system.value]!.first);
  if (!root.ok) throw Error(root.error.kind);
  const cell = root.value;
  expect(cell.centrePc[0]).toBeCloseTo(1000 + cell.widthPc / 2);
  expect(levels.children(cell)).toEqual({ ok: true, value: [] });
  tree.split(cell.node);
  const finer = levels.children(cell);
  if (!finer.ok) throw Error(finer.error.kind);
  expect(finer.value).toHaveLength(8);
  for (const channel of ['gasMsun', 'darkMsun', 'lightLsun', 'largeDustMsun', 'smallDustMsun', 'verySmallDustMsun'] as const) {
    expect(cell[channel]).toBeGreaterThan(0);
    expect(finer.value.reduce((sum, part) => sum + part[channel], 0) / cell[channel]).toBeCloseTo(1, 12);
  }
  expect(finer.value[0]!.gasMsun).not.toBe(finer.value[7]!.gasMsun);
  const incomplete = volumeLevels(tree, part, frame, { gas: () => ({ ok: false, error: { kind: 'part-not-in-yet', what: 'dust' } }) });
  expect(incomplete.children(cell)).toMatchObject({ ok: false, error: { what: 'dust' } });
});

it('gives every gas-bearing part of a meeting a root even beyond one graphics table', () => {
  const { params } = findScenario('milky_way')!;
  const ctx = buildGalaxyStructureContext(params, true);
  const galaxies = Array.from({ length: 5 }, (_, i) => ({ ctx, place: { ...VT_IDENTITY, centre: [i, 0, 0] as [number, number, number] } }));
  const data = { structureCtx: ctx, galaxies };
  expect(gassy(data)).toHaveLength(galaxies.length);
  const discs = gasDiscsOf({ structureCtx: ctx });
  const flat = new FlatTree(sceneFrame(ctx.units.kpcPerUnit), data, galaxies.map(() => discs[0]!));
  expect(flat.tree.roots).toHaveLength(galaxies.length);
  expect(flat.frames.map(frame => frame.offset[0])).toEqual([0, 1, 2, 3, 4]);
});

it('returns the finest matter reading through the same owner as the selected cell outlines', async () => {
  const address = '10/273/448/247/0', asked = { address, moment: 0n };
  const take = facesFor([galaxy, plug], { seed: 1, how: NONE })(plug);
  const source = await take('galaxy'), gas = await take('gas-levels');
  if (!source.ok || !gas.ok) throw Error('Expected both faces');
  const laws = await source.value.of(asked), field = await gas.value.of(asked);
  if (!laws.ok || !field.ok) throw Error('Expected a gas-bearing galaxy');
  const data = { structureCtx: laws.value.structure };
  const frame = sceneFrame(data.structureCtx.units.kpcPerUnit);
  const tree = new FlatTree(frame, data, gasDiscsOf(data));
  const camera = { ...defaultCamera(800, 600), mode: 'fly' as const, flyPos: [0, 0, 0] as [number, number, number] };
  const scene = new FlatScene(), drawn = new Map<string, object>();
  scene.owners = new Map();
  const faults: unknown[] = [];
  layers({ address, camera, radiusM: 1, distanceM: 0, galaxy: { frame, address, radiusM: 1, stars: { tree } as FlatStars } },
    { address, time: 0n, camera, sceneOffset: [0, 0, 0], frames: { scene: frame, known: [frame] },
      focalPx: 800, at: positionAt(frame, camera.flyPos) }, scene, field.value, drawn, fault => faults.push(fault));
  expect(faults).toEqual([]);
  expect(scene.owners.get(scene.lines)?.[0]).toBe(address);
  expect(scene.by).toBe('');
  expect(drawn.get(address)).toMatchObject({ finest: { gasMsun: expect.any(Number), lightLsun: expect.any(Number) } });
});
