import { birthGas } from '../../../makers/cosmos/galaxy/physics/birth-gas';
import { dispersionHI, dispersionH2, verticalAt } from '../../../makers/cosmos/galaxy/physics/gas/flow/vertical';
import { bins } from '../../../makers/cosmos/galaxy/physics/gas/field';
import { crowdAt, starCountOf, starsPerPc3 } from '../../../makers/cosmos/galaxy/scene/crowd';
import { evalLocalGalaxyDensity3D } from '../../../makers/cosmos/galaxy/subsystems/stars/camera-starfield';
import { evalBarSweptGap, evalSpiralResponse } from '../../../makers/cosmos/galaxy/subsystems/galaxy-field';
import { entries, log, missing } from '../../field.ts';
import type { FieldSite } from '../site';
import { elementFields } from '../world/elements';

const record = entries('galaxy', 'halo', 'one galaxy', 'one record', 'Census → drawnParams');
const count = entries('galaxy', 'halo', 'one galaxy', 'one list', 'Galaxy structure → star field and shells');
const stars = entries('galaxy', 'disc', 'continuous model', 'one density', 'evalLocalGalaxyDensity3D → star field');
const history = entries('galaxy', 'disc', 'one radial profile per age', 'one history sum', 'Formation.at, layers → drawnParams');
const gas = entries('galaxy', 'disc', bins + ' rings and sectors', 'one table sample', 'AnalyticDiscGas → clouds and dust');
const gravity = entries('galaxy', 'disc', 'continuous model', 'one mass model', 'GalaxyPotential → disc and gas tables');
const phi = (s: FieldSite) => Math.atan2(s.point.discKpc![1], s.point.discKpc![0]);
const model = (s: FieldSite) => s.disc()!.gas?.model ?? s.disc()!.potential;
const density = (s: FieldSite) => evalLocalGalaxyDensity3D(s.disc()!, ...s.scene());
const ages = ['under 10 Myr', '10–100 Myr', '100 Myr–1 Gyr', 'over 1 Gyr'];

export const galaxyFields = [
  record('physics', 'stars', 'Stellar mass', 'solar masses', s => s.record()!.galaxy.stars, ['universe.halo'], log),
  record('physics', 'dustK', 'Dust temperature', 'K', s => s.record()!.dustTemperature),
  record('physics', 'light', 'Red light before dust', 'solar luminosities', s => s.record()!.galaxy.light.r, [], log),
  record('physics', 'age', 'Mean stellar age', 'Gyr', s => s.record()!.galaxy.age),
  record('chemistry', 'hiMass', 'Atomic gas mass', 'solar masses', s => s.record()!.galaxy.hi, [], log),
  record('chemistry', 'h2Mass', 'Molecular gas mass', 'solar masses', s => s.record()!.galaxy.h2, [], log),
  record('chemistry', 'dustMass', 'Dust mass', 'solar masses', s => s.record()!.galaxy.dust, [], log),
  record('chemistry', 'oxygen', 'Census oxygen', '12 + log₁₀(O/H)', s => s.record()!.galaxy.oxygen, ['galaxy.stars']),
  record('chemistry', 'gradient', 'Oxygen gradient', 'dex/kpc', s => s.record()!.galaxy.gradient),
  record('chemistry', 'metals', 'Mean stellar metals', 'dex', s => s.record()!.galaxy.metals),
  record('generation', 'rate', 'Star formation', 'solar masses/yr', s => s.record()!.galaxy.sfr, ['universe.accretion'], log),
  count('generation', 'starCount', 'Stars used to normalise crowding', 'expected count', s => {
    const d = s.disc();
    return d && starCountOf(d);
  }, ['galaxy.stars'], log),
  count('generation', 'clusters', 'Star forming regions', 'count', s => s.disc()?.hii?.clusters.length),
  count('generation', 'shells', 'Remnant and wind shells', 'count', s => s.disc()?.remnants?.shells.length),
  count('generation', 'collapse', 'Core collapses', 'per century', s => s.disc()?.remnants?.ccRate, ['galaxy.rate']),
  count('physics', 'photons', 'Ionising light', 'photons/s', s => s.disc()?.hii?.q, [], log),
  stars('generation', 'arms', 'Spiral arm ridge', 'weight',
    s => evalSpiralResponse(s.disc()!, Math.hypot(s.scene()[0], s.scene()[1]), phi(s)).ridge),
  stars('generation', 'bar', 'Disc left by the bar', 'weight', s => evalBarSweptGap(s.disc()!, s.scene()[0], s.scene()[1])),
  stars('generation', 'bulge', 'Bulge weight', 'weight', s => density(s).bulgeDens),
  stars('generation', 'birth', 'Local star formation weight', 'weight', s => density(s).sfFrac, ['galaxy.arms']),
  stars('physics', 'density', 'Star density', 'stars/pc³', s => starsPerPc3(s.disc()!, s.scene()),
    ['galaxy.starCount', 'galaxy.bulge', 'galaxy.bar', 'galaxy.arms'], log),
  stars('generation', 'crowd', 'Crowding used by systems', '¼ dex above 0.001 stars/pc³',
    s => crowdAt(s.disc()!, s.scene()), ['galaxy.density'], [0, 31]),
  ...ages.flatMap((age, i) => {
    const group = (s: FieldSite) => s.history()!.at(s.radiusKpc())[i]!;
    return [
      history('chemistry', 'ironOxygen' + i, 'Birth iron over oxygen, ' + age, 'mass ratio', s => {
        const stars = group(s), gas = s.disc()?.gas;
        if (!gas || !stars.light) return;
        const birth = birthGas(gas.tables.profiles, s.radiusKpc(), 10 ** (stars.logAge - 9));
        return birth && birth.elements.Fe / birth.elements.O;
      }, ['galaxy.light' + i, 'galaxy.oh', 'galaxy.yields', 'galaxy.winds'], null, true),
      history('physics', 'light' + i, 'Red light, ' + age, 'solar luminosities/kpc²', s => group(s).light, [], log),
      history('chemistry', 'metals' + i, 'Stellar metals, ' + age, 'dex', s => group(s).light ? group(s).metals : null),
    ];
  }),
  gravity('physics', 'speed', 'Circular speed', 'km/s', s => model(s)?.circularSpeed(s.radiusKpc())),
  gravity('physics', 'potential', 'Gravitational potential', 'km²/s²',
    s => model(s)?.potential(s.radiusKpc(), s.point.discKpc![2]), [], null, true),
  gravity('physics', 'dark', 'Enclosed dark mass', 'solar masses',
    s => model(s)?.halo.enclosedMass(Math.hypot(...s.point.discKpc!)), [], log),
  gas('physics', 'pressure', 'Midplane pressure', 'solar masses/pc³ × km²/s²', s => {
    const g = s.disc()!.gas;
    return g && verticalAt(g.tables.vertical, s.radiusKpc()).pMid;
  }, ['galaxy.hiMass', 'galaxy.h2Mass'], log),
  ...(['HI', 'H2'] as const).flatMap((k, i) => {
    const name = ['Atomic', 'Molecular'][i]!, mass = ['galaxy.hiMass', 'galaxy.h2Mass'][i]!;
    return [
      count('physics', 'mass' + k, name + ' gas mass in model', 'solar masses',
        s => s.disc()!.gas?.tables.profiles.masses[i ? 'mH2' : 'mHI'], [mass], log),
      gas('physics', 'height' + k, name + ' half width at half maximum', 'pc', s => {
        const g = s.disc()!.gas;
        return g && verticalAt(g.tables.vertical, s.radiusKpc())[k].hwhm;
      }, ['galaxy.pressure']),
      gas('chemistry', k, name + ' gas', 'solar masses/pc³', s => s.disc()!.gas?.rho(k, ...s.scene()), ['galaxy.mass' + k], log),
      gas('physics', 'column' + k, name + ' column', 'solar masses/pc²',
        s => s.disc()!.gas?.sigma(k, s.radiusKpc(), phi(s)), ['galaxy.mass' + k], log),
      gas('physics', 'turbulence' + k, name + ' velocity dispersion', 'km/s', s => {
        const g = s.disc()!.gas?.tables.profiles;
        return g && (i ? dispersionH2(s.radiusKpc() / g.r25, g) : dispersionHI(s.radiusKpc() / g.r25));
      }),
    ];
  }),
  gas('chemistry', 'dust', 'Dust density', 'solar masses/pc³', s => s.disc()!.gas?.dustRho(...s.scene()),
    ['galaxy.HI', 'galaxy.H2', 'galaxy.dustMass', 'galaxy.oh'], log),
  gas('physics', 'depth', 'Face-on optical depth', 'V band', s => s.disc()!.gas?.tauFaceOn(s.radiusKpc(), phi(s)),
    ['galaxy.columnHI', 'galaxy.columnH2', 'galaxy.oh'], log),
  ...elementFields,
  ...missing('galaxy', 'disc', 'physics', 'No local catalogue reading', {
    magnetic: 'Magnetic field', rays: 'Cosmic rays', temperature: 'Gas temperature by phase', gravity: 'Acceleration vector',
    velocity: 'Full flow velocity', ionised: 'Ionised gas volume density',
  }),
];
