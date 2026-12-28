import { expect } from 'vitest';
import { PRESETS } from '../../../../../../../../../src/makers/cosmos/galaxy/presets/galaxies';
import { buildGalaxyStructureContext as build } from '../../../../../../../../../src/makers/cosmos/galaxy/subsystems/galaxy-field';
import { emitHiiNebulaeSubsystem } from '../../../../../../../../../src/makers/cosmos/galaxy/subsystems/hii-nebulae';
import { emitGasFieldDust } from '../../../../../../../../../src/makers/cosmos/galaxy/subsystems/dust/gas';
import { SplatBufferWriter, type EmitPrimitiveArgs } from '../../../../../../../../../src/makers/cosmos/galaxy/subsystems/writer';
import { sfActivityOf } from '../../../../../../../../../src/makers/cosmos/galaxy/scene/stellar/populations';

export const p = PRESETS.spiral;

export function draw(params: typeof p) {
  const ctx = build(params);
  const writer = new SplatBufferWriter(380);
  const knots: EmitPrimitiveArgs[] = [];
  writer.emit = s => knots.push(s);
  emitHiiNebulaeSubsystem(writer, ctx, 380, 100, sfActivityOf(params));
  const { splats } = emitGasFieldDust(ctx.gas!, 512, 1);
  return [
    ...knots.map(s => ({ ...s, id: s.seedId, flux: s.lum1e6Lsun })),
    ...splats.map((s, id) => ({ ...s, id, flux: s.tau * s.sx * s.sy * 1e4 })),
  ];
}

export function change(a: ReturnType<typeof draw>, b: ReturnType<typeof draw>) {
  expect(a.length).toBe(b.length);
  let sum = 0, total = 0, retained = 0;
  for (const [i, s] of a.entries()) {
    const t = b[i]!;
    if (s.id === t.id) retained++;
    const d = Math.hypot(s.x - t.x, s.y - t.y, s.z - t.z, s.sx - t.sx, s.sy - t.sy, s.sz - t.sz);
    sum += d * s.flux + .01 * Math.abs(s.flux - t.flux);
    total += s.flux;
  }
  expect(retained).toBe(a.length);
  return sum / total;
}
