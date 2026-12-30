import { describe, expect, it } from 'vitest';
import { interfaceReflectance, thinFilmReflectance } from '../../../../../../src/engine/render/camera/lens/coating';
import { traceParaxialLens } from '../../../../../../src/engine/render/camera/lens/paraxial';
import { glassIndexAtNm } from '../../../../../../src/engine/render/camera/lens/prescription';
import { analyzeLensOptics } from '../../../../../../src/engine/render/camera/lens/raytrace';
import { LENS_PRESCRIPTIONS } from '../../../../../../src/engine/render/camera/lens/tables';
import { LENS_DESIGNS } from '../../../../../../src/engine/render/camera/capture/lenses';

describe('Pass 0: one lens table drives paraxial focal length, f-number, coatings, cat-eye and aberrations', () => {
  it('verifies paraxial focal length, wide-open f-number and back focal distance for every lens table', () => {
    const required = ['double-gauss-50', 'retrofocus-24', 'telephoto-135', 'phone-wide-7', 'mirror-500', 'cooke-triplet-50', 'petzval-85'];
    for (const id of required) {
      const prescription = LENS_PRESCRIPTIONS[id]!;
      expect(prescription, id).toBeDefined();
      const summary = traceParaxialLens(prescription.surfaces);
      const eflRelErr = Math.abs(summary.effectiveFocalLengthMm - prescription.nominalFocalLengthMm) / prescription.nominalFocalLengthMm;
      const fNumRelErr = Math.abs(summary.wideOpenFNumber - prescription.fNumberRange[0]) / prescription.fNumberRange[0];
      const lastThickness = prescription.surfaces.at(-1)!.thicknessMm;
      expect(eflRelErr, `${id} EFL ${summary.effectiveFocalLengthMm}`).toBeLessThan(0.01);
      expect(fNumRelErr, `${id} f/${summary.wideOpenFNumber}`).toBeLessThan(0.02);
      expect(Math.abs(summary.backFocalDistanceMm - lastThickness), `${id} BFD`).toBeLessThan(0.05);
      expect(summary.backFocalDistanceMm, `${id} positive BFD`).toBeGreaterThan(2);
    }

    const mirrorSummary = traceParaxialLens(LENS_PRESCRIPTIONS['mirror-500']!.surfaces);
    expect(mirrorSummary.obstructionRatio).toBeGreaterThan(0.32);
    expect(mirrorSummary.obstructionRatio).toBeLessThan(0.45);
  });

  it('computes dispersive Schott glass indices and Macleod thin-film reflectance by angle and wavelength', () => {
    // source: Schott N-BK7 (n_d=1.5168, v_d=64.17): n_F - n_C = (n_d - 1)/v_d = 0.008054
    const nD = glassIndexAtNm(1.5168, 64.17, 587.56);
    const nF = glassIndexAtNm(1.5168, 64.17, 486.13);
    const nC = glassIndexAtNm(1.5168, 64.17, 656.27);
    expect(nD).toBeCloseTo(1.5168, 5);
    expect(nF - nC).toBeCloseTo((1.5168 - 1) / 64.17, 5);

    // source: Fresnel normal reflectance for n=1.52 glass = ((0.52)/(2.52))^2 = 0.04258
    const rUncoated = thinFilmReflectance(1.0, 1.52, 0, 550, []);
    expect(rUncoated).toBeCloseTo(Math.pow(0.52 / 2.52, 2), 5);

    // source: Macleod single quarter-wave MgF2 (n=1.38) on n=1.52 glass = ((1.38^2 - 1.52)/(1.38^2 + 1.52))^2 = 0.01260
    const rMgf2 = thinFilmReflectance(1.0, 1.52, 0, 550, [{ index: 1.38, opticalThicknessNm: 137.5 }]);
    expect(rMgf2).toBeCloseTo(Math.pow((1.38 * 1.38 - 1.52) / (1.38 * 1.38 + 1.52), 2), 4);

    // Quarter-wave MgF2 rises in blue and red relative to 550 nm design wavelength (classic magenta reflection)
    const rMgf2Blue = thinFilmReflectance(1.0, 1.52, 0, 440, [{ index: 1.38, opticalThicknessNm: 137.5 }]);
    const rMgf2Red = thinFilmReflectance(1.0, 1.52, 0, 660, [{ index: 1.38, opticalThicknessNm: 137.5 }]);
    expect(rMgf2Blue).toBeGreaterThan(rMgf2 * 1.15);
    expect(rMgf2Red).toBeGreaterThan(rMgf2 * 1.05);

    // Broadband Q-H-Q multi-coat stays below 0.5% at 550 nm and below single-MgF2 across visible band
    const multiSurface = LENS_PRESCRIPTIONS['retrofocus-24']!.surfaces[0]!;
    const rMulti550 = interfaceReflectance(1.0, 1.62, 0, 550, multiSurface);
    const rMultiOblique = interfaceReflectance(1.0, 1.62, 0.9, 550, multiSurface);
    expect(rMulti550).toBeLessThan(0.005);
    expect(rMulti550).toBeLessThan(rMgf2);
    expect(rMultiOblique).toBeGreaterThan(rMulti550 * 2);
  });

  it('derives transmission, vignetting, cat-eye, breathing and aberrations from the surface table alone', () => {
    const petzval = analyzeLensOptics(LENS_PRESCRIPTIONS['petzval-85']!);
    const gauss = analyzeLensOptics(LENS_PRESCRIPTIONS['double-gauss-50']!);
    const wide = analyzeLensOptics(LENS_PRESCRIPTIONS['retrofocus-24']!);
    const tele = analyzeLensOptics(LENS_PRESCRIPTIONS['telephoto-135']!);

    expect(petzval.transmission).toBeLessThan(gauss.transmission);
    expect(petzval.swirl).toBeGreaterThan(wide.swirl);
    expect(petzval.vignettingStops).toBeGreaterThan(0.8);
    expect(tele.breathing).toBeGreaterThan(wide.breathing);
    expect(Math.abs(gauss.longitudinalSphericalMm)).toBeGreaterThan(0.05);
    expect(Math.abs(gauss.longitudinalChromaticMm)).toBeGreaterThan(0.05);
    expect(LENS_DESIGNS['mirror-500']!.focalLengthMm).toBeCloseTo(500, 0);
    expect(LENS_DESIGNS['telephoto-135']!.focalLengthMm).toBeCloseTo(135, 0);
  });
});
