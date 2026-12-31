import { expect, it } from 'vitest';
import { convert, convertVector } from '../../../../src/core/physics/frames/coordinates';
import { add, dot, len, sub, unit, type Vector3 } from '../../../../src/core/math/vec';
import { inFrame } from '../../../../src/core/physics/frames/stand';
import { groundOf } from '../../../../src/engine/simulate/surface/frame';
import { systemFrames } from '../../../../src/engine/simulate/worlds/scene';
import views from '../../../../src/makers/built/made/views.json';
import { designNamed } from '../../../../src/session/worlds/design';

it.each(['wheel-1-whole', 'ring', 'station', 'dock', 'moon'] as const)('looks at the %s from where its maker looked', name => {
  const { scene } = designNamed('made-' + name)!, { frame, look, laid } = scene, { eye, look: aim } = views[name];
  const ground = systemFrames(scene).known.find(f => f.id === groundOf(scene, 'world'))!;
  const at = add(laid![0]!.offset as Vector3, inFrame(laid![0]!.turn as never, aim as Vector3));
  const seen = sub(convert({ frame: ground, cell: [0, 0, 0], offset: at }, frame).offset, look!.eye as Vector3);
  void convertVector;
  expect(len(seen) / len(sub(aim as Vector3, eye as Vector3))).toBeCloseTo(1, 2);
  expect(dot(unit(seen as Vector3), look!.fwd as Vector3)).toBeGreaterThan(0.9999);
});
