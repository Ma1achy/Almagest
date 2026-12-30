import { expect, it } from 'vitest';
import { PC_PER_KPC } from '../../../../../../../src/core/physics/frames/coordinates';
import { defaultCamera } from '../../../../../../../src/engine/render/camera/flight/state';
import { stellarView } from '../../../../../../../src/engine/render/camera/flight/stellar';
import { MILKY_WAY } from '../../../../../../../src/makers/cosmos/galaxy/catalogue/milky-way';
import { KAPPA_D } from '../../../../../../../src/makers/cosmos/galaxy/physics/gas/light/metallicity';
import { generateGalaxySplats } from '../../../../../../../src/makers/cosmos/galaxy/presets/procedural/emission';
import { PRESETS } from '../../../../../../../src/makers/cosmos/galaxy/presets/galaxies';
import { tierBudgets } from '../../../../../../../src/makers/cosmos/galaxy/subsystems/galaxy-field';
import { CameraStarfieldRefiner } from '../../../../../../../src/makers/cosmos/galaxy/subsystems/stars/camera-starfield';
import { metaFlags, RADIATIVE_SPLAT_3D_FLOATS, SplatFlags, Word } from '../../../../../../../src/makers/cosmos/galaxy/types';
import { solarCamera } from '../../../../../../../tools/measure/dust/dust-metrics';

const params = { ...PRESETS.spiral, nStellar: 2400, smallNebulae: false };

it('recovers the face-on extinction from the live dust density at the solar circle', () => {
  const gas = generateGalaxySplats(params).structureCtx.gas!;
  const { flyPos: [x, y] } = solarCamera(gas.kpcPerUnit);
  const tau = gas.tauFaceOn(MILKY_WAY.r0Kpc, Math.atan2(y, x));
  expect(tau).toBeGreaterThan(0);
  const stepPc = 1;
  const limitPc = 10 * PC_PER_KPC;
  let columnMsunPc2 = 0;
  for (let zPc = -limitPc + stepPc / 2; zPc < limitPc; zPc += stepPc) {
    columnMsunPc2 += stepPc * gas.dustRho(x, y, zPc / (PC_PER_KPC * gas.kpcPerUnit));
  }
  expect(KAPPA_D * columnMsunPc2 / tau).toBeCloseTo(1, 2);
});

it('keeps dust extinction in the field when the camera opens star cells', () => {
  const scene = generateGalaxySplats(params);
  const refiner = new CameraStarfieldRefiner();
  refiner.setModel('columns', scene.structureCtx, scene.resolvedStarLum1e6LsunR);
  const cap = tierBudgets(params.qualityTier).octreeDynamicCap;
  const buf = new Float32Array(cap * RADIATIVE_SPLAT_3D_FLOATS);
  const camera = { ...defaultCamera(512, 512), ...solarCamera(scene.structureCtx.units.kpcPerUnit), mode: 'fly' as const };
  const { dynamicPrimCount } = refiner.updateDynamicOctree(stellarView(camera), buf, new Float32Array(cap), 0, cap);
  expect(dynamicPrimCount).toBeGreaterThan(0);
  const words = new Uint32Array(buf.buffer);
  for (let i = 0; i < dynamicPrimCount; i++) {
    expect(metaFlags(words[i * RADIATIVE_SPLAT_3D_FLOATS + Word.meta]!) & SplatFlags.IS_DUST_EXTINCTION).toBe(0);
  }
});
