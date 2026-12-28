import type { InsideBodyInput, ShellZone } from './records';
import { surfaceHeat } from './heat';
import { rockyLayers } from './layers';
import { coreState } from './core';

export function rockyZones(
  input: InsideBodyInput,
  surface: ReturnType<typeof surfaceHeat>,
  layers: ReturnType<typeof rockyLayers>,
  core: ReturnType<typeof coreState>,
) {
  const { meanRadiusM, meanDensity, surfaceFluxWm2 } = surface;
  const { coreInv, mantleInv, crustInv, waterInv, crustThickM, grid, coreRadiusM, rockTopM } = layers;
  const {
    innerCoreRadiusM, perovskiteRadiusM, iceShellThicknessM, oceanBottomRadiusM,
    hasOcean, hasHighPressureIce, convectiveCoreW
  } = core;
  const zones: ShellZone[] = [];
  const pushZone = (z: ShellZone) => {
    if (z.outerRadiusM > z.innerRadiusM + 1) zones.push(z);
  };

  const massBetween = (r0: number, r1: number): number => {
    const idxAt = (r: number) => Math.min(grid.count - 1, Math.max(0, Math.round((r / meanRadiusM) * (grid.count - 1))));
    const m0 = grid.enclosedMassKg[idxAt(r0)]!;
    const m1 = grid.enclosedMassKg[idxAt(r1)]!;
    return Math.max(0, (m1 - m0) / input.massKg);
  };
  const meanRhoBetween = (r0: number, r1: number): number => {
    const vol = (4 * Math.PI / 3) * (r1 ** 3 - r0 ** 3);
    return vol > 0 ? (massBetween(r0, r1) * input.massKg) / vol : meanDensity;
  };

  if (coreRadiusM > 1) {
    if (innerCoreRadiusM > 1) {
      pushZone({
        name: 'Inner core',
        innerRadiusM: 0,
        outerRadiusM: innerCoreRadiusM,
        massShare: massBetween(0, innerCoreRadiusM),
        matter: 'iron-nickel',
        phase: 'solid',
        convection: 'conductive',
        burning: 'none',
        meanDensityKgM3: meanRhoBetween(0, innerCoreRadiusM),
        electricalConductivitySm: 1.1e6,
        elements: coreInv,
      });
    }
    if (coreRadiusM > innerCoreRadiusM + 1) {
      pushZone({
        name: innerCoreRadiusM > 1 ? 'Outer core' : 'Liquid core',
        innerRadiusM: innerCoreRadiusM,
        outerRadiusM: coreRadiusM,
        massShare: massBetween(innerCoreRadiusM, coreRadiusM),
        matter: 'iron-alloy',
        phase: 'liquid',
        convection: convectiveCoreW > 0 ? 'convective' : 'conductive',
        burning: 'none',
        meanDensityKgM3: meanRhoBetween(innerCoreRadiusM, coreRadiusM),
        electricalConductivitySm: 8.5e5,
        elements: coreInv,
      });
    }
  }

  const crustInnerM = crustThickM > 0 ? Math.max(coreRadiusM, rockTopM - crustThickM) : rockTopM;
  if (perovskiteRadiusM > coreRadiusM + 1000) {
    const lowerTop = Math.min(perovskiteRadiusM, crustInnerM);
    pushZone({
      name: 'Lower mantle',
      innerRadiusM: coreRadiusM,
      outerRadiusM: lowerTop,
      massShare: massBetween(coreRadiusM, lowerTop),
      matter: 'silicate-perovskite',
      phase: 'solid',
      convection: surfaceFluxWm2 > 0.01 ? 'convective' : 'conductive',
      burning: 'none',
      meanDensityKgM3: meanRhoBetween(coreRadiusM, lowerTop),
      electricalConductivitySm: 1.5,
      elements: mantleInv,
    });
    if (crustInnerM > lowerTop + 1000) {
      pushZone({
        name: 'Upper mantle',
        innerRadiusM: lowerTop,
        outerRadiusM: crustInnerM,
        massShare: massBetween(lowerTop, crustInnerM),
        matter: 'silicate-rock',
        phase: 'solid',
        convection: surfaceFluxWm2 > 0.01 ? 'convective' : 'conductive',
        burning: 'none',
        meanDensityKgM3: meanRhoBetween(lowerTop, crustInnerM),
        electricalConductivitySm: 0.05,
        elements: mantleInv,
      });
    }
  } else if (crustInnerM > coreRadiusM + 1) {
    pushZone({
      name: 'Silicate mantle',
      innerRadiusM: coreRadiusM,
      outerRadiusM: crustInnerM,
      massShare: massBetween(coreRadiusM, crustInnerM),
      matter: 'silicate-rock',
      phase: 'solid',
      convection: surfaceFluxWm2 > 0.012 ? 'convective' : 'conductive',
      burning: 'none',
      meanDensityKgM3: meanRhoBetween(coreRadiusM, crustInnerM),
      electricalConductivitySm: 0.05,
      elements: mantleInv,
    });
  }

  if (rockTopM > crustInnerM + 1) {
    pushZone({
      name: 'Crust',
      innerRadiusM: crustInnerM,
      outerRadiusM: rockTopM,
      massShare: massBetween(crustInnerM, rockTopM),
      matter: 'basalt-granite',
      phase: 'solid',
      convection: 'conductive',
      burning: 'none',
      meanDensityKgM3: meanRhoBetween(crustInnerM, rockTopM),
      electricalConductivitySm: 1e-3,
      elements: crustInv,
    });
  }

  if (meanRadiusM > rockTopM + 1) {
    const oceanTopR = meanRadiusM - iceShellThicknessM;
    if (hasHighPressureIce && oceanBottomRadiusM > rockTopM + 1) {
      pushZone({
        name: 'High-pressure ice',
        innerRadiusM: rockTopM,
        outerRadiusM: oceanBottomRadiusM,
        massShare: massBetween(rockTopM, oceanBottomRadiusM),
        matter: 'high-pressure-ice',
        phase: 'solid',
        convection: 'convective',
        burning: 'none',
        meanDensityKgM3: meanRhoBetween(rockTopM, oceanBottomRadiusM),
        electricalConductivitySm: 1e-2,
        elements: waterInv,
      });
    }
    if (hasOcean && oceanTopR > oceanBottomRadiusM + 1) {
      pushZone({
        name: iceShellThicknessM > 1 ? 'Subsurface ocean' : 'Global ocean',
        innerRadiusM: hasHighPressureIce ? oceanBottomRadiusM : rockTopM,
        outerRadiusM: oceanTopR,
        massShare: massBetween(hasHighPressureIce ? oceanBottomRadiusM : rockTopM, oceanTopR),
        matter: 'water-ocean',
        phase: 'liquid',
        convection: 'convective',
        burning: 'none',
        meanDensityKgM3: meanRhoBetween(hasHighPressureIce ? oceanBottomRadiusM : rockTopM, oceanTopR),
        // source: Hand & Chyba 2007 Icarus 189, 424 saline subsurface ocean conductivity ~0.5-3 S/m
        electricalConductivitySm: 2.5,
        elements: waterInv,
      });
    }
    if (iceShellThicknessM > 1) {
      const iceInner = hasOcean ? oceanTopR : rockTopM;
      pushZone({
        name: 'Ice shell',
        innerRadiusM: iceInner,
        outerRadiusM: meanRadiusM,
        massShare: massBetween(iceInner, meanRadiusM),
        matter: 'ice-ih',
        phase: 'solid',
        convection: iceShellThicknessM > 25000 ? 'convective' : 'conductive',
        burning: 'none',
        meanDensityKgM3: meanRhoBetween(iceInner, meanRadiusM),
        electricalConductivitySm: 1e-5,
        elements: waterInv,
      });
    }
  }
  return { zones, meanRhoBetween, crustInnerM };
}
