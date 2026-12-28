import { describe, expect, it } from 'vitest';
import { cameraFocalPx, cameraRotationMatrix, defaultCamera, toUnifiedPinholeCamera } from '../../../../../../src/engine/render/camera/flight/state';
import { extrapolateCamera } from '../../../../../../src/engine/render/camera/flight/motion';

const at = (n: number) => { const c = defaultCamera(1200, 800); c.azDeg += n * 0.5; c.zoom *= 1.003 ** n; c.panGal[0] += n * 0.01; return c; };
const near = (a: ArrayLike<number>, b: ArrayLike<number>) => { for (let i = 0; i < a.length; i++) expect(a[i]).toBeCloseTo(b[i]!, 6); };

describe('closure pages', () => {
  it('predicts a steady orbit, zoom and pan exactly', () => {
    const p = extrapolateCamera(at(0), at(4), 5), q = at(24);
    near(cameraRotationMatrix(p), cameraRotationMatrix(q));
    near(p.panGal, q.panGal);
    expect(cameraFocalPx(p) / cameraFocalPx(q)).toBeCloseTo(1, 6);
  });
  it('takes the short way round north', () => {
    const a = at(0), b = at(0); a.azDeg = 359; b.azDeg = 1;
    expect(extrapolateCamera(a, b, 1).azDeg % 360).toBeCloseTo(3, 9);
  });
  it('predicts a steady turn of a free camera', () => {
    const turn = (deg: number) => { const c = toUnifiedPinholeCamera(at(0)), h = deg * Math.PI / 360; c.flyQuat = [0, Math.sin(h), 0, Math.cos(h)]; return c; };
    near(cameraRotationMatrix(extrapolateCamera(turn(0), turn(2), 10)), cameraRotationMatrix(turn(22)));
  });
});
