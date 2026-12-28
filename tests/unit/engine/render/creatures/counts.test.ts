import { assert, expect, it } from 'vitest';
import { bodyOf } from '../../../../../src/makers/life/creatures';
import { runBodiesVerb } from '../../../../../src/engine/simulate/creatures/inspect';
import { drawBodyDebugIntoFlatScene } from '../../../../../src/engine/render/creatures/draw';
import { FlatScene } from '../../../../../src/engine/render/debug-picture/scene';

it.each(['grow', 'limits'] as const)('matches the %s counts to the lines and marks actually drawn', action => {
  const species = { id: 'wolf', baseId: 'wolf', seed: 3, massKg: 42, heightM: 0.82 };
  const individual = { seed: species.seed, ageShare: 0.55 };
  const body = bodyOf(species, individual);
  assert(body.ok);
  const drawn = drawBodyDebugIntoFlatScene(new FlatScene(), body.value);
  expect(drawn.massBalls.length).toBeGreaterThan(body.value.flesh.length);
  const result = runBodiesVerb({ action, target: species.id, massKg: species.massKg, heightM: species.heightM, ...individual });
  expect(result).toMatchObject({
    ok: true,
    value: { action, summary: { debugLineCount: drawn.boneLines.length, debugBallCount: drawn.massBalls.length } },
  });
});
