import type { Params } from '../lines/params';
import { lensRingOverrides } from './lens/ring';

/**
 * The parameters the page sets on top of a preset (the default variant): every realism flag on,
 * the lens presets' ring overrides, and v21's extras the page leaves out. Both engines draw from the
 * same object, and the GPU tests take it from here so that what they compare is what the page draws.
 */
export function pageOverrides(name: string): Partial<Params> {
  return {
    dustAuto: 1,
    bulgeAuto: 1,
    starsAuto: 1,
    cosmicAuto: 1,
    strokesAuto: 1,
    lineWorld: 1,
    thinAuto: 1,
    armsAuto: 1,
    skyAuto: 1,
    lensAuto: 1,
    skyLit: 1,
    ...lensRingOverrides(name, true),
    dynAuto: 1,
    orbitAuto: 1,
    discAuto: 1,
    barAuto: 1,
    barEnds: 1,
    typeAuto: 1,
    spiralLit: 1,
    mergerLit: 1,
    popAuto: 1,
    depthAuto: 1,
    lensLock: 2,
    occlAuto: 1,
    coreAuto: 1,
    mergeAuto: 1,
    shellAuto: 1,
    lensField: 1,
    nbody: 1,
    // v21's torn library drawings are straight dashes and zigzags once the tides carry them; the
    // page leaves them to the preset that is about them
    mWarp: name === 'Sketches, torn apart' ? 1 : 0,
    lens: 0,
    shells: 0,
    trails: 0,
    arrow: 0,
    bubbles: 0,
  };
}
