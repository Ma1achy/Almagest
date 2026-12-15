// The Sun's neighbourhood for scenes with `localIsm` > 0: the Local Bubble,
// a cavity of hot gas the dust march carves around the Sun (dust-volume.ts).
// Without it the sky toward the Galactic poles shows the tails of the
// nearest disc packets (A_V 0.27 north, 0.07 south against Planck's 0.02-0.04).
// Data and sources: physics/data/local-ism.json; the Sun from milky-way.ts.
// The named nearby complexes (Oph, Pipe, CrA, Taurus, Aquila Rift...) are
// not packets yet: MIN_VOLUME_SIGMA (38 pc in the Milky Way) would spread a
// cloud 140 pc away over 15 deg of sky.
import localIsm from '../physics/data/local-ism.json';
import { MILKY_WAY } from '../milky-way';

/** The Sun in scene units for `kpcPerUnit`. */
export function sunScene(kpcPerUnit: number): [number, number, number] {
  return [MILKY_WAY.r0Kpc / kpcPerUnit, 0, MILKY_WAY.zSunKpc / kpcPerUnit];
}

/** Local Bubble: centre, in-plane and vertical semi-axes (scene units) and interior density floor. */
export function localCavity(kpcPerUnit: number, strength: number): Float32Array {
  const s = sunScene(kpcPerUnit);
  const c = localIsm.cavity;
  return Float32Array.of(s[0], s[1], s[2], c.radiusPc / 1000 / kpcPerUnit,
    c.heightPc / 1000 / kpcPerUnit, 1 - strength * (1 - c.floor), 0, 0);
}
