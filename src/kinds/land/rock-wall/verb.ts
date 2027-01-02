import { failed, succeeded, type Result } from '../../../core/result';
import type { AnswerFault } from '../../../universe/address/faces';
import type { AddressedVerbAsk } from '../../../universe/address/verb';
import { proofLandformHistories, rockFaceFromHistory } from '../../../makers/land/terrain/rock-look/records';
import { bankedSoilAt, screeApronAt, screeStonesIn } from '../../../makers/land/terrain/rock-look/scree';
import { rockWallSurfaceSampleAt } from '../../../makers/land/terrain/rock-look/weathering';
import { rockWallFromFaces, wallPointsForPicture, wallSurfaceForPicture } from './adapter';

export type RockWallVerbAsk = AddressedVerbAsk;

export type RockWallVerbFault = AnswerFault | { readonly kind: 'usage'; readonly say: string };

const PROOF_SCALES_M = [0.01, 0.1, 1, 10, 100, 1000, 5000] as const;

function parseSpotArgs(args: readonly string[], fallbackAddress: string | null): Result<{
  address: string;
  direction: [number, number, number];
  cellM: number;
}, RockWallVerbFault> {
  const [addressArg, ...numbers] = args;
  const address = addressArg || fallbackAddress;
  if (!address || numbers.length !== 4 || numbers.some(raw => !raw.trim() || !Number.isFinite(Number(raw)))) {
    return failed({
      kind: 'usage',
      say: 'Give ADDRESS X Y Z CELL_M with a body address, three direction numbers, and a positive cell size in metres.',
    });
  }
  const [dx, dy, dz, cellM] = numbers.map(Number) as [number, number, number, number];
  if (!(cellM > 0) || !(Math.hypot(dx, dy, dz) > 0)) {
    return failed({
      kind: 'usage',
      say: 'Direction must be non-zero and CELL_M must be a positive length in metres.',
    });
  }
  return succeeded({ address, direction: [dx, dy, dz], cellM });
}

function runProofReport(seed: number, cellFilterM?: number): Result<unknown, RockWallVerbFault> {
  if (!Number.isFinite(seed) || (cellFilterM !== undefined && (!Number.isFinite(cellFilterM) || !(cellFilterM > 0)))) {
    return failed({ kind: 'usage', say: 'Proof accepts an optional finite seed and optional positive cell size in metres.' });
  }
  const scales = cellFilterM !== undefined ? [cellFilterM] : PROOF_SCALES_M;
  const cases = proofLandformHistories();
  const landforms = [];
  for (const item of cases) {
    const built = rockFaceFromHistory(seed, `10/1/2/3/0>4/5/6/0/1>A1`, item.history);
    if (!built.ok) return failed(built.error);
    const rec = built.value;
    const scaleLadder = scales.map(cellM => {
      let maxOverhangM = 0;
      let maxCleftM = 0;
      let maxErrorBoundM = 0;
      let meanStreak = 0;
      let meanLichen = 0;
      let meanOchre = 0;
      let coarseUnderFineHolds = true;
      const count = 8;
      for (let i = 0; i < count; i++) {
        const alongM = i * 9.5 + 3;
        const heightM = Math.min(rec.wallHeightM * 0.85, 2 + i * (rec.wallHeightM * 0.09));
        const sample = rockWallSurfaceSampleAt(rec, alongM, heightM, cellM);
        maxOverhangM = Math.max(maxOverhangM, sample.weathering.overhangM);
        maxCleftM = Math.max(maxCleftM, sample.cleftDepthM);
        maxErrorBoundM = Math.max(maxErrorBoundM, sample.errorBoundM);
        meanStreak += sample.weathering.waterStreakShare;
        meanLichen += sample.weathering.lichenShare;
        meanOchre += sample.weathering.ochreRoofShare;
        if (sample.coarseLoweredOutM > sample.outM + 1e-9) coarseUnderFineHolds = false;
      }
      return {
        cellM,
        maxOverhangM: Number(maxOverhangM.toFixed(3)),
        maxCleftM: Number(maxCleftM.toFixed(3)),
        maxErrorBoundM: Number(maxErrorBoundM.toFixed(3)),
        meanWaterStreakShare: Number((meanStreak / count).toFixed(3)),
        meanLichenShare: Number((meanLichen / count).toFixed(3)),
        meanOchreRoofShare: Number((meanOchre / count).toFixed(3)),
        coarseUnderFineHolds,
      };
    });
    const apron = screeApronAt(rec, 10, 4, scales[0]!);
    const stones = screeStonesIn(rec, 0, 24, 1, 16, Math.min(0.15, scales[0]!));
    const bank = stones.length > 0 ? bankedSoilAt(stones, stones[0]!.alongM, stones[0]!.awayM - stones[0]!.halfM[1], [0, 1], rec.scree.soilRiseShare) : null;
    landforms.push({
      id: item.id,
      label: item.label,
      profileId: rec.profileId,
      materialId: rec.materialId,
      wallHeightM: rec.wallHeightM,
      bedThicknessM: Number(rec.strata.bedThicknessM.toFixed(3)),
      dipDeg: Number((Math.atan(rec.strata.dipSlope) * 180 / Math.PI).toFixed(1)),
      foldAmpM: Number(rec.strata.foldAmpM.toFixed(2)),
      columnWidthM: Number(rec.columns.widthM.toFixed(3)),
      scarpThrowM: Number(rec.scarp.throwM.toFixed(2)),
      notchDepthM: Number(rec.weathering.notchDepthM.toFixed(3)),
      screeApronHeightM: Number(apron.heightM.toFixed(2)),
      screeReposeDeg: Number((Math.atan(rec.scree.reposeTan) * 180 / Math.PI).toFixed(1)),
      bankedStoneCount: stones.length,
      sampleBankRiseM: bank ? Number(bank.riseM.toFixed(4)) : 0,
      scaleLadder,
    });
  }
  return succeeded({ seed, units: { length: 'm', angle: 'deg', share: '0..1' }, landforms });
}

export async function rockWallVerb(ask: RockWallVerbAsk): Promise<Result<unknown, RockWallVerbFault>> {
  const [action, ...rest] = ask.args;
  if (!action) {
    return failed({
      kind: 'usage',
      say: 'Use `rock-wall at|why|scree ADDRESS X Y Z CELL_M` or `rock-wall proof [SEED] [CELL_M]`.',
    });
  }

  if (action === 'proof') {
    const seed = rest[0] !== undefined ? Number(rest[0]) : ask.seed;
    const cellM = rest[1] !== undefined ? Number(rest[1]) : undefined;
    return runProofReport(seed, cellM);
  }

  if (action !== 'at' && action !== 'why' && action !== 'scree') {
    return failed({
      kind: 'usage',
      say: `Unknown rock-wall action '${action}'. Use at, why, scree, or proof.`,
    });
  }

  const parsed = parseSpotArgs(rest, ask.address);
  if (!parsed.ok) return parsed;
  const { address, direction, cellM } = parsed.value;
  const opened = await rockWallFromFaces(ask.take, { address, moment: ask.moment }, { direction, cellM });
  if (!opened.ok) return opened;

  const { record, frame, apron } = opened.value;
  const sampleHeightM = Math.min(record.wallHeightM * 0.45, Math.max(2, record.wallHeightM * 0.25));
  const surface = wallSurfaceForPicture(record, 0, sampleHeightM, cellM, frame);
  const sample = surface.sample;

  if (action === 'why') {
    return succeeded({
      address,
      profileId: record.profileId,
      materialId: record.materialId,
      wallHeightM: Number(record.wallHeightM.toFixed(2)),
      wallLengthM: Number(record.wallLengthM.toFixed(2)),
      causes: record.causes,
    });
  }

  if (action === 'scree') {
    const points = wallPointsForPicture(record, -12, 12, 0.5, Math.min(30, record.scree.apronReachM), cellM, frame);
    return succeeded({
      address,
      materialId: record.materialId,
      reposeDeg: Number((Math.atan(record.scree.reposeTan) * 180 / Math.PI).toFixed(1)),
      apronHeightM: Number(apron.heightM.toFixed(2)),
      apronReachM: Number(record.scree.apronReachM.toFixed(2)),
      meanStoneSizeM: Number(apron.meanStoneSizeM.toFixed(3)),
      stoneCount: points.length,
      sampleStones: points.slice(0, 6).map(pt => ({
        radiusM: Number(pt.radiusM.toFixed(3)),
        sinkM: Number(pt.sinkM.toFixed(3)),
        bankRiseM: Number(pt.bank.riseM.toFixed(4)),
        bankFinesShare: Number(pt.bank.finesShare.toFixed(3)),
      })),
    });
  }

  const includeWhy = ask.flags.why !== undefined && ask.flags.why !== 'no' && ask.flags.why !== 'false';
  return succeeded({
    address,
    cellM,
    profileId: record.profileId,
    materialId: record.materialId,
    wallHeightM: Number(record.wallHeightM.toFixed(2)),
    wallLengthM: Number(record.wallLengthM.toFixed(2)),
    bedThicknessM: Number(record.strata.bedThicknessM.toFixed(3)),
    dipDeg: Number((Math.atan(record.strata.dipSlope) * 180 / Math.PI).toFixed(1)),
    foldAmpM: Number(record.strata.foldAmpM.toFixed(2)),
    columnWidthM: Number(record.columns.widthM.toFixed(3)),
    scarpThrowM: Number(record.scarp.throwM.toFixed(2)),
    notchDepthM: Number(record.weathering.notchDepthM.toFixed(3)),
    outM: Number(sample.outM.toFixed(3)),
    coarseLoweredOutM: Number(sample.coarseLoweredOutM.toFixed(3)),
    errorBoundM: Number(sample.errorBoundM.toFixed(3)),
    overhangM: Number(sample.weathering.overhangM.toFixed(3)),
    cleftDepthM: Number(sample.cleftDepthM.toFixed(3)),
    edgeM: Number(sample.solid.edgeM.toFixed(3)),
    wetShare: Number(sample.weathering.wetShare.toFixed(3)),
    waterStreakShare: Number(sample.weathering.waterStreakShare.toFixed(3)),
    lichenShare: Number(sample.weathering.lichenShare.toFixed(3)),
    ochreRoofShare: Number(sample.weathering.ochreRoofShare.toFixed(3)),
    snowShare: Number(sample.weathering.snowShare.toFixed(3)),
    shoreZone: sample.weathering.shoreZone,
    roughness: Number(surface.surface.roughness.toFixed(3)),
    ...(includeWhy ? { causes: record.causes } : {}),
  });
}
