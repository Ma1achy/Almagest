import { expect, it, vi } from 'vitest';
import { scenes } from '../../../../../src/kinds/life/animal/scenes';
import { animal } from '../../../../../src/kinds/life/animal/world';
import { errorsOf, factsOf, levelsOf } from '../../../../../src/engine/render/things/levels';
import * as skin from '../../../../../src/engine/simulate/life/fauna/skin';
import { appearanceAcross, measuredM } from '../../../../../src/engine/simulate/surface/measure';
import { facesOf } from '../../../../../src/engine/simulate/solid/geometry/bodies';
import type { Made } from '../../../../../src/makers/shared/records/things';
import { CORNER } from '../../../../../src/makers/life/fauna/plans/words';

function paint(mesh: Made, channel: number) {
  const light = Float32Array.from({ length: mesh.words.length / CORNER },
    (_, v) => mesh.words[CORNER * v + CORNER - 1]! >>> (8 * channel) & 255);
  return { ...facesOf(mesh, CORNER), light };
}

it('keeps projected cover and each tone within two percent through both reductions before the mark', () => {
  const item = scenes.find(s => s.name === 'scale')!.items.find(i => i.data.form.being.cast?.name === 'brachiosaurus')!;
  const form = levelsOf(animal, item);
  const reduction = vi.spyOn(skin, 'skinLevel');
  expect(form.levels[0]!.slots[0]!.corners).toBe(60);
  for (const level of [1, 2]) {
    const slot = form.levels[level]!.slots[0]!;
    const made = animal.jobs![slot.job!]!.run(item.data.form);
    expect(reduction).toHaveBeenCalledTimes(level);
    const full = reduction.mock.calls.at(-1)![0], near = skin.skinMesh(full), mesh = skin.skinMesh(made);
    expect(mesh.index.length / 3).toBeLessThan(level === 1 ? 1000 : 8000);
    expect(mesh.index.length).toBeGreaterThan(level === 1 ? 60 : 3000);
    expect(mesh.index.every(v => v * CORNER < mesh.words.length)).toBe(true);
    expect(made.corners! * item.data.form.pieces[0]).toBeGreaterThanOrEqual(mesh.index.length);
    expect(made.words.subarray(made.words[4])).toEqual(full.words.subarray(full.words[4]));
    expect(made.words.subarray(8, made.words[2])).toEqual(full.words.subarray(8, full.words[2]));
    const errors = errorsOf(form, new Map([[slot.key!, factsOf(made)]]));
    expect(errors[level]).toBe(Math.max(measuredM(made.error!), errors[level + 1]!));
    expect(errors[level]).toBeLessThan(errors[0]!);
    expect(made.error!.coverage).toBeLessThanOrEqual(.02);
    expect(made.error!.light).toBeLessThanOrEqual(.02);
    for (const channel of [0, 1, 2]) {
      const difference = appearanceAcross(paint(near, channel), paint(mesh, channel), 256);
      expect(difference.light).toBeLessThanOrEqual(.02);
    }
  }
  reduction.mockRestore();
}, 300000);
