// Pipe stdout to arm-mask.json alongside morphology.py's scene readbacks.
// Use the same kinematic arm definition as ism-continuity.test.ts.
import { PRESETS } from '../../src/makers/galaxy/galaxy-presets';
import {
  buildGalaxyStructureContext, evalSpiralKinematics, spiralArmAngleAtR,
} from '../../src/makers/galaxy/subsystems/galaxy-field';

function mask(name: 'spiral' | 'barred') {
  const c = buildGalaxyStructureContext(PRESETS[name]);
  const scale = c.gas!.kpcPerUnit;
  // Tabulate at 10 pc intervals out to the 6.5 kpc aperture.
  const angles = Array.from({ length: 651 }, (_, i) => {
    const r = i / (100 * scale);
    const phase = evalSpiralKinematics(c, r).dustPhaseRad;
    return c.arms.map((_, k) => spiralArmAngleAtR(c, k, r, phase));
  });
  return {
    lo: Math.max(2, 1.1 * c.params.barLen * c.wBar * scale),
    hi: Math.min(6.5, c.rCorotation * scale),
    sinPitch: Math.sin(Math.atan(c.tanPitch)),
    angles,
  };
}

console.log(JSON.stringify({ spiral: mask('spiral'), barred: mask('barred') }));
