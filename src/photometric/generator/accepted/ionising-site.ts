/** Where a young association's ionised gas is and how much of the photons it takes, as in f69cebb74: by its light, not by the mass it formed. */
import type { AnalyticDiscGas } from '../../physics/gas/gas-field';
import { molecularSite } from './clouds';
import type { ObRootDonor } from './star-clusters';

// The donor's SSP age already includes its 1 Myr lower bound. Use
// its r-light as the population weight, with a declining ionising yield
// after the first O-star deaths. The reservoir sets the total rate.
export function ionisingSite(field: AnalyticDiscGas, donor: ObRootDonor) {
  const [x, y, z] = donor.positionHr;
  const ageMyr = 10 ** (donor.logAgeYr - 6);
  const phi = Math.atan2(y, x);
  const column = field.sigma('H2', Math.hypot(x, y) * field.kpcPerUnit, phi);
  const density = (3.5 + 1.8 * Math.sqrt(column)) / (1 + .15 * ageMyr);
  // In a porous, density-bounded complex the change in intercepted
  // flux tracks illuminated area. Allow a declining covering
  // fraction at high luminosity as winds open escape channels. The
  // effective area then grows as L^0.5. Use a longer survival time
  // for successive generations along the advancing front.
  const weight = Math.sqrt(donor.luminosity1e6LsunR) * Math.exp(-Math.max(0, ageMyr - 3) / 2.4);
  // Confined birth clouds intercept more of the ionising flux.
  // Use the natal compression, retaining the donor's drift and the
  // integrated photon budget when normalising over all associations.
  const birth = molecularSite(field, donor.id.candidateIndex, field.frame.params.seed >>> 0);
  // A drifting cluster illuminates less of the natal complex.
  // Model its projected covering with a 210 pc Gaussian and retain
  // a diffuse floor even after the association has left the cloud.
  const dx = x * field.kpcPerUnit - birth.r * Math.cos(birth.phi);
  const dy = y * field.kpcPerUnit - birth.r * Math.sin(birth.phi);
  const covering = Math.exp(-.5 * (dx * dx + dy * dy) / (.21 ** 2));
  const intercepted = .08 + (.68 + 10 * birth.ridge ** 2) * covering;
  return { x, y, z, ageMyr, weight: weight * intercepted, density, logZ: donor.logZSolar,
    id: donor.id.candidateIndex,
    tangent: phi + field.frame.winding * (Math.PI / 2 - Math.atan(field.frame.tanPitch)) };
}
