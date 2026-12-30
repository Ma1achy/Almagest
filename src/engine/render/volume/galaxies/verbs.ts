import { failed, succeeded, type Result } from '../../../../core/result';
import type { RadianceDoctorAsk, RadianceDoctorLine, RadianceFault, RadianceVerbAsk } from '../scene/measure';
import { dustPhases, mapColumn } from '../../../../makers/cosmos/galaxy/physics/dust/density';
import { circularSpeedAtKpc } from '../../../../makers/cosmos/galaxy/laws/face';
import { nebulaeAt } from '../../../../makers/cosmos/galaxy/laws/nebulae';
import { isAccepted } from '../../../../makers/cosmos/galaxy/generator/index';
import { prepareGasMaps, rasterRows } from '../../../../makers/cosmos/galaxy/physics/dust/gas/grid/maps';
import { dustOptics } from '../../../../core/physics/light/spectrum/opacity';
import { nuOfUm } from '../../../../core/physics/light/spectrum/domain';
import { compileBandLut } from '../../../../makers/cosmos/galaxy/spectrum/transport';
import { visibleBands } from '../../matter/surface/answers';
import { makeDefaultObs } from '../../camera/defaults';

const SIDE = 128;

export async function galaxyVolumeAsk(ask: RadianceVerbAsk): Promise<Result<unknown, RadianceFault>> {
  const address = ask.args[0] ?? ask.address;
  const xKpc = Number(ask.args[1] ?? 0);
  const yKpc = Number(ask.args[2] ?? 0);
  const zKpc = Number(ask.args[3] ?? 0);
  if (!address) return failed({ kind: 'usage', say: 'Give a galaxy address.' });
  const taken = await ask.take('galaxy');
  if (!taken.ok) return taken;
  const opened = await taken.value.of({ address, moment: ask.moment });
  if (!opened.ok) return opened;

  const laws = opened.value;
  const ctx = laws.structure, accepted = isAccepted(ctx.params);
  const observed = { ...makeDefaultObs(), surveyPreset: 'custom_lambda' as const, distanceMpc: 1, redshiftZ: 0,
    bandWavelengthsUm: visibleBands.channels.map(samples => samples[0]![0]) as [number, number, number] };
  const { kExt } = compileBandLut(observed), grains = observed.bandWavelengthsUm.map(um => dustOptics(nuOfUm(um)));
  const k = laws.structure.units.kpcPerUnit;
  const rKpc = Math.hypot(xKpc, yKpc);
  const vCircKmS = circularSpeedAtKpc(laws, Math.max(rKpc, 0.05));
  const prepared = ctx.gas && prepareGasMaps(ctx.gas, ctx, SIDE, SIDE, true, accepted);
  const gasMaps = prepared && rasterRows(ctx.gas!, ctx, prepared.rows, prepared, SIDE, accepted);
  const columnTauV = gasMaps ? mapColumn(gasMaps, xKpc / k, yKpc / k) : 0;
  const phase = gasMaps ? dustPhases(gasMaps, [xKpc / k, yKpc / k, zKpc / k]) : null;
  const dustRhoPerKpc = phase
    ? (phase.rho[0]! + phase.rho[1]! + phase.rho[2]! + phase.rho[3]! + phase.clumped) / k
    : 0;
  const neb = nebulaeAt(laws, ask.moment, ['hii-region', 'supernova-remnant', 'wind-bubble', 'planetary-nebula']);

  return succeeded({
    address,
    positionKpc: [xKpc, yKpc, zKpc],
    kpcPerUnit: k,
    circularSpeedKmS: vCircKmS,
    haloMassMsun: laws.record.causes.haloMassMsun,
    stellarMassMsun: laws.record.causes.stellarMassMsun,
    faceOnColumnTauV: columnTauV,
    dustExtinctionPerKpc: dustRhoPerKpc,
    kExt,
    albedo: grains.map(({ albedo }) => albedo),
    phaseG: grains.map(({ g }) => g),
    nebulaCount: neb.ok ? neb.value.length : 0,
  });
}

export async function checkGalaxyVolume(ask: RadianceDoctorAsk, take?: RadianceVerbAsk['take']): Promise<RadianceDoctorLine> {
  const face = await take?.('galaxy');
  if (!face) return { of: 'galaxy-volumes', state: 'late', says: 'Galaxy face not in yet.' };
  if (!face.ok) return { of: 'galaxy-volumes', state: 'fails', says: `Galaxy face unavailable: ${face.error.kind}.` };
  if (!ask.address) return { of: 'galaxy-volumes', state: 'healthy', says: 'Galaxy volume march ready.' };
  const opened = await face.value.of({ address: ask.address, moment: ask.moment });
  if (!opened.ok) return { of: 'galaxy-volumes', state: 'late', says: `Waiting for galaxy laws at ${ask.address}.` };
  return {
    of: 'galaxy-volumes',
    state: 'healthy',
    says: `Galaxy volume ready at ${ask.address} (${opened.value.structure.units.kpcPerUnit.toFixed(2)} kpc a unit).`,
  };
}
