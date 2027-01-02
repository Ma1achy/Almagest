import { TWELVE_BANDS, bandByName, type SpectralBand } from '../../../core/physics/light/spectrum/bands';
import { failed, succeeded, unhandled, type Result } from '../../../core/result';
import { lobeRadio } from '../../../makers/cosmos/holes/radio';
import { jetBandPower } from '../../../makers/cosmos/jets/march';
import type { JetSystemRecord } from '../../../makers/cosmos/jets/record';
import { loadYoungStarFlow, type StoredFlowFault } from '../../../makers/cosmos/jets/stored-flow';
import type { AnswerFault, Take } from '../../../universe/address/faces';
import type { Common } from '../../../universe/common';
import type { Moment } from '../../../universe/time/clock';
import { jetLightPicture, packStoredFlowGpu } from './picture';
import { pasts } from '../../../makers/cosmos/holes/past';
import { compareHeartEpochs, resolveJet } from './resolve';

export type JetVerbFault = AnswerFault | { readonly kind: 'usage'; readonly say: string };

export interface JetVerbAsk {
  readonly take: Take;
  readonly seed: number;
  readonly how: Common;
  readonly moment: Moment;
  readonly address: string | null;
  readonly args: readonly string[];
  readonly flags: Readonly<Record<string, string>>;
}

export interface JetDoctorAsk {
  readonly seed: number;
  readonly how: Common;
  readonly moment: Moment;
  readonly address: string | null;
}

export interface JetDoctorLine {
  readonly of: string;
  readonly state: 'healthy' | 'fails';
  readonly says: string;
  readonly next?: string;
}

function summarizeRecord(record: JetSystemRecord) {
  return {
    address: record.address,
    domain: record.domain,
    sourceKind: record.causes.sourceKind,
    unitName: record.unitName,
    reachUnit: record.reachUnit,
    powerW: record.causes.powerW,
    luminosityW: record.causes.luminosityW,
    speedKmS: record.causes.speedKmS,
    ageMyr: record.causes.ageMyr,
    redshiftZ: record.causes.redshiftZ,
    magneticMicroG: record.causes.magneticMicroG,
    breakHeadGHz: record.causes.breakHeadGHz,
    breakCoreGHz: record.causes.breakCoreGHz,
    ramPressurePa: record.causes.ramPressurePa,
    bendRadiusKpc: record.causes.bendRadiusKpc,
    fanaroffRileyIndex: record.causes.fanaroffRileyIndex,
    restarted: record.causes.restarted,
    tubeCount: record.tubes.length,
    shockCount: record.tubes.reduce((sum, t) => sum + t.shocks.length, 0),
    pointCount: record.points.length,
    hasStoredFlow: !!record.storedFlow,
    hasDustRing: !!record.dustRing,
    ...(record.dustRing ? {
      dustRingSublimationPc: record.dustRing.sublimationRadiusPc,
      dustRingOuterPc: record.dustRing.outerRadiusPc,
      dustRingCover: record.dustRing.torusCover,
    } : {}),
  };
}

function parseBands(raw: string | undefined): Result<readonly SpectralBand[], JetVerbFault> {
  if (!raw) {
    const names = ['visible', 'near-ir', 'mid-ir', 'radio', 'soft-xray'];
    return succeeded(names.map(id => TWELVE_BANDS.find(b => b.id === id)!));
  }
  const bands: SpectralBand[] = [];
  for (const token of raw.split(',').map(s => s.trim()).filter(Boolean)) {
    const found = bandByName(token);
    if (!found.ok) return failed({ kind: 'usage', say: `Unknown band '${token}'.` });
    bands.push(found.value);
  }
  return bands.length ? succeeded(bands) : failed({ kind: 'usage', say: 'Give at least one band name.' });
}

function storedFlowFaultText(error: StoredFlowFault): string {
  switch (error.kind) {
    case 'corrupt-flow-piece':
    case 'invalid-jet-parameter':
      return error.says;
    case 'pending':
    case 'http':
    case 'read':
    case 'program':
      return error.message;
    default:
      return unhandled(error);
  }
}

export async function jetsAsked(ask: JetVerbAsk): Promise<Result<unknown, JetVerbFault>> {
  const action = ask.args[0] ?? 'inspect';
  if (action === 'flow') {
    const loaded = await loadYoungStarFlow();
    if (!loaded.ok) return failed({ kind: 'outside-law', law: 'stored-flow', says: storedFlowFaultText(loaded.error) });
    const piece = loaded.value;
    const packed = packStoredFlowGpu(piece);
    let emptyFine = 0;
    for (let i = 0; i < piece.fineClearance.length; i++) if (piece.fineClearance[i]! > 0) emptyFine++;
    return succeeded({
      name: piece.header.name,
      spectrum: piece.header.spectrum,
      dims: piece.header.dims,
      levels: piece.header.levels,
      cellPc: piece.header.cellPc,
      decades: piece.header.decades,
      lines: piece.header.lines,
      filledBlocksPerLevel: piece.header.filled,
      pointCount: piece.header.points.length,
      fineSkipShare: emptyFine / Math.max(piece.fineClearance.length, 1),
      gpuRecordBytes: packed.recordFloats.byteLength,
      gpuClearanceBytes: packed.clearanceMapR8.byteLength,
    });
  }

  const place = ask.args[1] ?? ask.address;
  if (!place) return failed({ kind: 'usage', say: 'Choose a galaxy or star address.' });
  const universe = { seed: ask.seed, how: ask.how };
  const historyOf = pasts();

  if (action === 'history') {
    const youngGyr = ask.flags.young !== undefined ? Number(ask.flags.young) : 3.5;
    const oldGyr = ask.flags.old !== undefined ? Number(ask.flags.old) : 13.5;
    if (!(youngGyr > 0.2 && oldGyr > youngGyr && Number.isFinite(youngGyr + oldGyr))) {
      return failed({ kind: 'usage', say: 'Give --young and --old cosmic times in Gyr with old > young > 0.2.' });
    }
    const compared = await compareHeartEpochs(ask.take, universe, place, youngGyr, oldGyr, historyOf);
    if (!compared.ok) return compared;
    return succeeded({
      address: place,
      youngGyr,
      oldGyr,
      young: summarizeRecord(compared.value.young),
      old: summarizeRecord(compared.value.old),
      lobeGrowthRatio: compared.value.old.reachUnit / Math.max(compared.value.young.reachUnit, 1e-6),
      breakShiftRatio: compared.value.old.causes.breakCoreGHz / Math.max(compared.value.young.causes.breakCoreGHz, 1e-6),
    });
  }

  const resolved = await resolveJet(ask.take, universe, { address: place, moment: ask.moment }, historyOf);
  if (!resolved.ok) return resolved;
  const record = resolved.value;

  if (action === 'inspect') {
    const picture = jetLightPicture(record, record.reachUnit * record.unitMetres * 4, 1000);
    return succeeded({
      ...summarizeRecord(record),
      pictureVolumes: picture.volumes.length,
      pictureSurfaces: picture.surfaces.length,
      picturePoints: picture.points.length,
    });
  }

  if (action === 'why') {
    return succeeded({
      address: record.address,
      domain: record.domain,
      sourceKind: record.causes.sourceKind,
      why: record.causes.notes.join(' '),
      summary: summarizeRecord(record),
    });
  }

  if (action === 'radio') {
    if (record.domain !== 'galactic-heart') {
      return failed({ kind: 'nothing-there', address: place, what: 'synchrotron radio lobes (this is a young-star shock jet)' });
    }
    const headPc = record.reachUnit * 1000;
    const head = lobeRadio(headPc, record.causes.magneticMicroG, Math.max(0.2, record.causes.ageMyr * 0.15), record.causes.redshiftZ);
    const core = lobeRadio(-headPc, record.causes.magneticMicroG, Math.max(0.5, record.causes.ageMyr), record.causes.redshiftZ);
    if (!head.ok) return head;
    if (!core.ok) return core;
    return succeeded({
      address: record.address,
      sourceKind: record.causes.sourceKind,
      magneticMicroG: record.causes.magneticMicroG,
      ageMyr: record.causes.ageMyr,
      redshiftZ: record.causes.redshiftZ,
      head: head.value,
      core: core.value,
    });
  }

  if (action === 'bands') {
    const parsedBands = parseBands(ask.flags.band);
    if (!parsedBands.ok) return parsedBands;
    const lightFace = await ask.take('light');
    const lightReading = lightFace.ok ? await lightFace.value.of({ address: place, moment: ask.moment }) : null;
    const rows = parsedBands.value.map(band => {
      const own = jetBandPower(record, band);
      let faceWatts: number | null = null;
      if (lightReading && lightReading.ok) {
        const given = lightReading.value.gives(band);
        if (given.ok) faceWatts = given.value.totalWatts;
      }
      return {
        band: band.id,
        label: band.label,
        totalWatts: own.totalWatts,
        jetWatts: own.jetWatts,
        dustRingWatts: own.dustRingWatts,
        cavityWatts: own.cavityWatts,
        ...(faceWatts !== null ? { hostFaceWatts: faceWatts } : {}),
      };
    });
    return succeeded({ address: record.address, domain: record.domain, bands: rows });
  }

  return failed({ kind: 'usage', say: `Unknown jets action '${action}'. Use inspect, why, radio, bands, history or flow.` });
}

export async function jetDoctor(
  ask: JetDoctorAsk,
  take?: Take,
  formatFault: (fault: AnswerFault) => string = fault => fault.kind,
): Promise<JetDoctorLine | undefined> {
  if (!take) return undefined;
  const piece = await loadYoungStarFlow();
  if (!piece.ok) {
    return {
      of: 'Jets and outflows',
      state: 'fails',
      says: 'Stored young-star flow piece could not be read: ' + storedFlowFaultText(piece.error),
      next: 'jets flow',
    };
  }
  if (!ask.address) {
    return {
      of: 'Jets and outflows',
      state: 'healthy',
      says: `Stored young-star flow (${piece.value.header.dims.join('x')}, ${piece.value.header.levels} levels) is readable.`,
      next: 'jets flow',
    };
  }
  const resolved = await resolveJet(take, { seed: ask.seed, how: ask.how }, { address: ask.address, moment: ask.moment });
  if (!resolved.ok) {
    if (resolved.error.kind === 'nothing-there') return undefined;
    return { of: 'Jets and outflows', state: 'fails', says: formatFault(resolved.error), next: 'jets why ' + ask.address };
  }
  const r = resolved.value;
  const valid = r.reachUnit > 0
    && Number.isFinite(r.totalPowerW)
    && r.totalPowerW >= 0
    && r.tubes.every(t => t.nodes.length >= 2 && t.nodes.every(n => n.radius > 0 && Number.isFinite(n.radius)));
  return {
    of: 'Jets and outflows',
    state: valid ? 'healthy' : 'fails',
    says: valid
      ? `${r.causes.sourceKind} (${r.tubes.length} tubes, ${r.points.length} far points) is within physical bounds.`
      : 'Check jet power, reach and tube radii.',
    next: 'jets why ' + ask.address,
  };
}
