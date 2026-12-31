import { expect, it } from 'vitest';
import { drawnCode } from '../../../../../src/kinds/shared/registry/drawn';
import { sourceOfKind } from '../../../../../src/kinds/shared/registry/world';
import { groundPrograms } from '../ground/programs';
import { programSize } from '../picture/program-size';

// source: OURS, inlined as SwiftShader compiles it; a noise that called its hash from eight places made a laid thing 85 613 lines, a normal that called the ground four times made its relief 39 017
const THINGS = { tree: 6_000, herb: 5_000, fern: 5_000, 'far-wood': 5_000, 'place-things': 30_000, works: 30_000, animal: 25_000 } as const;
const GROUND = { 'ground-relief-grains': 16_000, 'ground-relief-crystal': 13_000, 'ground-relief-layered': 11_000, 'ground-stones-grains': 18_000 } as const;

it('keeps the program of each thing in its budget', async () => {
  for (const [id, most] of Object.entries(THINGS)) {
    const code = await drawnCode({ id, source: sourceOfKind(id)! });
    expect(code.ok, id).toBe(true);
    if (code.ok) expect(programSize(code.value, 'thingHit').inlined, id).toBeLessThan(most);
  }
});

it('keeps the relief of the ground in its budget', () => {
  const programs = groundPrograms();
  for (const [id, most] of Object.entries(GROUND)) expect(programSize(programs[id]!, 'groundGeometry').inlined, id).toBeLessThan(most);
});
