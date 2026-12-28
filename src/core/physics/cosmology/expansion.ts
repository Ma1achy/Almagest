import { pow, whole } from '../../math/det';
import { KPC_METRES } from '../dynamics/units';
import { criticalSolarPerMpc3, lightSpeedKmS, today, type CosmicNumbers } from './numbers';

export function expansionOf(numbers: CosmicNumbers) {
  const { hubbleOver100: h, firstLightKelvin, neutrinoMassEv, effectiveNeutrinos } = numbers;
  const hubbleKmSPerMpc = 100 * h;
  const hubbleMpc = lightSpeedKmS / hubbleKmSPerMpc;
  // source: Julian year = 365.25 days, 1 Mpc in km equals 1 kpc in metres.
  const hubbleGyr = KPC_METRES / (31557600e9 * hubbleKmSPerMpc);
  // source: Astropy FlatLambdaCDM Planck18 Ogamma0, Om0 (excludes neutrinos), _nu_info. Planck table 2 includes their rest mass.
  const temperature = firstLightKelvin / today.firstLightKelvin;
  const density = whole(today.hubbleOver100 / h, 2);
  const photons = 5.402015137139353e-5 * density * whole(temperature, 4);
  const species = effectiveNeutrinos / 3;
  const mass = neutrinoMassEv / today.neutrinoMassEv;
  const rest = (today.matterShare - 0.30966) * mass * density * whole(temperature, 3) * effectiveNeutrinos / today.effectiveNeutrinos;
  const cold = numbers.matterShare - rest;
  const neutrino = photons * 0.22710731766 * species;
  const radiation = photons + 2 * neutrino;
  // source: Komatsu et al. 2011, ApJS 192, 18, eq. 26. u = 1 + z. The trace ρ − 3p goes from zero to the rest density.
  const transition = 0.3173 * 357.9121209673803 * mass / temperature;
  const kineticAt = (u: number) => pow(transition / u, 1.83);
  const energyAt = (kinetic: number) => neutrino * pow(1 + kinetic, 1 / 1.83);
  const vacuum = 1 - cold - radiation - energyAt(kineticAt(1));
  const critical = criticalSolarPerMpc3(h);
  const meanSolarPerMpc3 = critical * numbers.matterShare;

  function background(u: number) {
    const kinetic = kineticAt(u);
    const energy = energyAt(kinetic);
    const matter = cold * u * u * u;
    const hot = (radiation + energy) * u * u * u * u;
    const squared = vacuum + matter + hot;
    const trace = energy * u * u * u * u * kinetic / (1 + kinetic);
    const source = (matter + trace) / squared;
    const slope = -(3 * matter + 4 * hot - trace) / (2 * squared);
    return { expansion: Math.sqrt(squared), source, slope };
  }

  const expansion = (z: number) => background(1 + z).expansion;
  const criticalDensitySolarPerMpc3 = (z: number) => critical * whole(expansion(z), 2);
  const conformalHubblePerMpc = (z: number) => expansion(z) / (hubbleMpc * (1 + z));
  const conformalSlope = (z: number) => 1 + background(1 + z).slope;
  return { background, expansion, conformalHubblePerMpc, conformalSlope, hubbleKmSPerMpc, hubbleGyr, hubbleMpc,
    criticalDensitySolarPerMpc3, meanSolarPerMpc3, photons, cold, vacuum, relativisticNeutrinos: 3 * neutrino };
}
export type Expansion = ReturnType<typeof expansionOf>;
