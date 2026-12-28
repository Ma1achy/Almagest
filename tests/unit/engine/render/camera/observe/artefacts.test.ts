import { describe, expect, it } from 'vitest';
import { PHYSICAL_CAMERA_PRESETS } from '../../../../../../src/engine/render/camera/optics';
import { ghostPupil, trailSigmaPx } from '../../../../../../src/engine/render/camera/observe/artefacts';

describe('optical artefacts', () => {
  const hst = PHYSICAL_CAMERA_PRESETS.hst_acs;

  it('projects finite-distance defocus in native pixels', () => {
    const sigma = trailSigmaPx(hst, 1e7);
    expect(sigma).toBeCloseTo(0.2496, 5);
    expect(trailSigmaPx(hst, 2e7)).toBeCloseTo(sigma / 2);
    expect(trailSigmaPx({ ...hst, pixelSizeUm: 2 * hst.pixelSizeUm }, 1e7)).toBeCloseTo(sigma / 2);
  });

  it('conserves reflected light before edge cropping for each pupil', () => {
    for (const camera of [
      hst,
      PHYSICAL_CAMERA_PRESETS.jwst_nircam,
      PHYSICAL_CAMERA_PRESETS.sdss_2p5m,
    ]) {
      const pupil = ghostPupil(camera, 36);
      expect(pupil.reduce((sum, value) => sum + value, 0)).toBeCloseTo(1, 6);
      expect(pupil.every((v) => v >= 0)).toBe(true);
      expect(pupil[0]).toBe(0);
    }
  });

  it('resolves the HST secondary and vanes against the illuminated pupil', () => {
    const pupil = ghostPupil(hst, 48);
    const centre = (pupil.length - 1) / 2;
    const diagonal = centre + 20 * (Math.sqrt(pupil.length) + 1);
    expect(pupil[centre]).toBe(0);
    expect(pupil[diagonal]).toBeLessThan(pupil[centre + 28]! * 0.7);
    expect(pupil[centre + 28]).toBeGreaterThan(0);
  });
});
