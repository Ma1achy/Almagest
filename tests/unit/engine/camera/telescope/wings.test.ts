import { describe, expect, it } from 'vitest';
import { PHYSICAL_CAMERA_PRESETS } from '../../../../../src/engine/camera/optics';
import { wingAt, wingShare, wingsOf } from '../../../../../src/engine/camera/telescope/wings';

describe('far wings of an instrument', () => {
  for (const id of ['hst_acs', 'jwst_nircam', 'amateur_cmos'] as const) it(`gives up the light it draws: ${id}`, () => {
    // Wide enough a source that rays between pixels lose nothing; far out only the round part and the rays go on.
    const w = wingsOf(PHYSICAL_CAMERA_PRESETS[id], [.65, .55, .45], 17), reach = 20, side = 600;
    let sum = 0;
    for (let y = -side; y <= side; y++) for (let x = -side; x <= side; x++) if (Math.max(Math.abs(x), Math.abs(y)) > reach) sum += wingAt(w, x, y, 1);
    const inside = wingShare(w, reach + .5, .01, 1) - wingShare(w, side + .5, .01, 1);
    expect(sum / inside).toBeGreaterThan(.97);
    expect(sum / inside).toBeLessThan(1.03);
  });
  it('spreads more light from a small mirror and in the eye', () => {
    const share = (id: keyof typeof PHYSICAL_CAMERA_PRESETS) => wingShare(wingsOf(PHYSICAL_CAMERA_PRESETS[id], [.65, .55, .45], 17), 10, 4, 1);
    expect(share('human_eye')).toBeGreaterThan(share('amateur_cmos'));
    expect(share('amateur_cmos')).toBeGreaterThan(share('hst_acs'));
  });
});
